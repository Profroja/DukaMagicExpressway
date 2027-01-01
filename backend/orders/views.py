import json
import re
import uuid
from decimal import Decimal, InvalidOperation

from django.db import transaction
from django.db.models import Q, Sum
from django.db.models.functions import Coalesce
from django.http import JsonResponse
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt

from catalog.models import Listing, ListingType
from catalog.views import BLOCKED_STORE_STATUSES, purchasable_listings
from stores.models import Store, StoreStatus
from subscriptions.models import SubscriptionInvoice, SubscriptionStatus
from subscriptions.views import _current_month, store_plan_payload, unpaid_store_ids_for_month
from auths.views import _handles_orders, _is_admin
from .models import (
    ACTIVE_PURCHASE_ORDER_STATUSES,
    PaymentAccount,
    PriceStatus,
    PurchaseOrderPaymentStatus,
    PurchaseOrderStatus,
    QuickOrder,
    StorePaymentMethod,
    QuickOrderStatus,
    StorePurchaseOrder,
)
from . import delivery, notifications
from .cities import nearest_city
from .payments import account_label, customer_payment_payload
from .notifications import PLATFORM_BUYER_NAME


def _json_body(request):
    try:
        return json.loads(request.body or "{}"), None
    except json.JSONDecodeError:
        return None, JsonResponse({"error": "Invalid JSON body"}, status=400)


def _primary_image_url(listing):
    images = list(listing.images.all())
    primary = next((img for img in images if img.is_primary), None) or (
        images[0] if images else None
    )
    return primary.image_url if primary else ""


# ---------------------------------------------------------------------------
# Customer (public) endpoints
# ---------------------------------------------------------------------------

@csrf_exempt
def quick_order_view(request):
    """Receive a fast guest order: name + phone + listing + quantity.

    The order goes to the platform admins only - the store is not notified.
    """
    if request.method != "POST":
        return JsonResponse({"error": "Method not allowed"}, status=405)

    data, error = _json_body(request)
    if error:
        return error

    name = (data.get("name") or "").strip()
    phone = (data.get("phone") or "").strip()
    address = (data.get("address") or "").strip()
    listing_id = (data.get("listing_id") or "").strip()

    if not name:
        return JsonResponse({"error": "Please enter your name."}, status=400)
    if len(name) > 120:
        return JsonResponse({"error": "Name is too long."}, status=400)
    if len(address) > 255:
        return JsonResponse({"error": "Address is too long."}, status=400)

    digits = re.sub(r"\D", "", phone)
    if len(digits) < 9 or len(digits) > 15:
        return JsonResponse(
            {"error": "Please enter a valid mobile number."}, status=400
        )

    try:
        quantity = int(data.get("quantity") or 1)
    except (TypeError, ValueError):
        quantity = 0
    if quantity < 1 or quantity > 999:
        return JsonResponse({"error": "Enter a valid quantity."}, status=400)

    try:
        uuid.UUID(listing_id)
    except ValueError:
        return JsonResponse({"error": "Product not found."}, status=404)
    listing = purchasable_listings().filter(pk=listing_id).select_related("store").first()
    if listing is None:
        return JsonResponse({"error": "Product not found."}, status=404)

    unit_price = listing.price
    try:
        total = Decimal(str(unit_price)) * quantity
    except (InvalidOperation, TypeError):
        return JsonResponse({"error": "Could not calculate order total."}, status=400)

    # The customer's location; goods pay a delivery fee from our main store.
    raw_lat, raw_lng = data.get("latitude"), data.get("longitude")
    coords = delivery.parse_coordinates(raw_lat, raw_lng)
    if coords is None and (raw_lat not in (None, "") or raw_lng not in (None, "")):
        return JsonResponse({"error": "Your location is not valid. Please share it again."}, status=400)
    delivery_fee, distance_km = Decimal("0.00"), None
    if listing.listing_type != ListingType.SERVICE and delivery.is_configured():
        if coords is None:
            return JsonResponse(
                {"error": "Share your delivery location so we can calculate the delivery fee."},
                status=400,
            )
        result = delivery.quote(*coords)
        if not result["deliverable"]:
            return JsonResponse(
                {"error": f"Sorry, we deliver up to {float(result['max_km']):g} km from our store. "
                          f"Your location is {float(result['distance_km']):g} km away."},
                status=400,
            )
        delivery_fee, distance_km = result["fee"], result["distance_km"]
    elif coords is not None and delivery.is_configured():
        distance_km = delivery.quote(*coords)["distance_km"]

    # "Nimeshalipia": the customer says they paid to one of our lipa numbers.
    paid_to, payment_reference = None, ""
    payment = data.get("payment")
    if isinstance(payment, dict) and payment.get("paid"):
        account_id = str(payment.get("account_id") or "").strip()
        try:
            paid_to = PaymentAccount.objects.filter(pk=uuid.UUID(account_id), is_active=True).first()
        except ValueError:
            paid_to = None
        if paid_to is None:
            return JsonResponse({"error": "Choose the number you paid to."}, status=400)
        payment_reference = str(payment.get("reference") or "").strip()[:100]

    order = QuickOrder.objects.create(
        listing=listing,
        store=listing.store,
        customer_name=name,
        customer_phone=phone,
        delivery_address=address,
        city=nearest_city(*coords) if coords else "",
        delivery_latitude=coords[0] if coords else None,
        delivery_longitude=coords[1] if coords else None,
        delivery_distance_km=distance_km,
        delivery_fee=delivery_fee,
        quantity=quantity,
        unit_price=unit_price,
        total_amount=total,
        currency=listing.currency,
        customer_paid=paid_to is not None,
        customer_payment_provider=paid_to.provider if paid_to else "",
        customer_payment_account=account_label(paid_to) if paid_to else "",
        customer_payment_reference=payment_reference,
        customer_paid_at=timezone.now() if paid_to else None,
        created_by=request.user if request.user.is_authenticated else None,
        updated_by=request.user if request.user.is_authenticated else None,
    )
    notifications.notify_admins_new_customer_order(order)

    return JsonResponse(
        {
            "ok": True,
            "order_id": str(order.pk),
            "total": str(order.total_amount),
            "delivery_fee": str(order.delivery_fee),
            "distance_km": str(distance_km) if distance_km is not None else None,
            "grand_total": str(order.total_amount + order.delivery_fee),
            "currency": order.currency,
        },
        status=201,
    )


@csrf_exempt
def quick_order_status_view(request, order_id):
    """Public order tracking: GET status; POST {"status": "cancelled"} to cancel."""
    order = QuickOrder.objects.filter(pk=order_id).first()
    if order is None:
        return JsonResponse({"error": "Order not found."}, status=404)

    # Closing is internal bookkeeping; to the customer it is simply delivered.
    public_status = (
        QuickOrderStatus.DELIVERED if order.status == QuickOrderStatus.CLOSED else order.status
    )

    if request.method == "GET":
        return JsonResponse(
            {
                "order_id": str(order.pk),
                "status": public_status,
                "total": str(order.total_amount),
                "delivery_fee": str(order.delivery_fee),
                "grand_total": str(order.total_amount + order.delivery_fee),
                "currency": order.currency,
            }
        )

    if request.method == "POST":
        data, error = _json_body(request)
        if error:
            return error
        # Customers can only cancel before we have started buying from a store.
        if data.get("status") == "cancelled" and order.status in (
            QuickOrderStatus.NEW,
            QuickOrderStatus.CONTACTED,
        ):
            order.status = QuickOrderStatus.CANCELLED
            order.save(update_fields=["status", "updated_at"])
            notifications.notify_admins_customer_cancelled(order)
            public_status = order.status
        return JsonResponse({"order_id": str(order.pk), "status": public_status})

    return JsonResponse({"error": "Method not allowed"}, status=405)


# ---------------------------------------------------------------------------
# Vendor endpoints - purchase orders only, never customer details
# ---------------------------------------------------------------------------

def _vendor_po_to_dict(po):
    """What a vendor is allowed to see about a purchase order."""
    return {
        "id": str(po.pk),
        "po_number": po.po_number,
        "buyer": PLATFORM_BUYER_NAME,
        "product_title": po.listing_title_snapshot,
        "product_image": _primary_image_url(po.listing),
        "listing_type": po.listing.listing_type,
        "quantity": po.quantity,
        "unit_price": str(po.unit_price),
        "total": str(po.total_amount),
        "currency": po.currency,
        "status": po.status,
        # Another store's listed price is never shown; when we send a store a product it
        # hasn't listed, the "listed" price is simply our offer.
        "listing_price": str(po.listing.price if po.listing.store_id == po.store_id else po.unit_price),
        "price_status": po.price_status,
        "vendor_quote": str(po.vendor_quote) if po.vendor_quote is not None else None,
        "vendor_quote_note": po.vendor_quote_note,
        "quoted_at": po.quoted_at.isoformat() if po.quoted_at else None,
        "payment_status": po.payment_status,
        "paid_at": po.paid_at.isoformat() if po.paid_at else None,
        "amount_received": str(po.amount_received) if po.amount_received is not None else None,
        "vendor_note": po.vendor_note,
        "created_at": po.created_at.isoformat() if po.created_at else None,
        "accepted_at": po.accepted_at.isoformat() if po.accepted_at else None,
        "ready_at": po.ready_at.isoformat() if po.ready_at else None,
        "picked_up_at": po.picked_up_at.isoformat() if po.picked_up_at else None,
    }


def _vendor_store(request):
    if not request.user.is_authenticated:
        return None, JsonResponse({"authenticated": False}, status=401)
    store = Store.objects.select_related("category").filter(owner=request.user).first()
    if store is None:
        return None, JsonResponse({"error": "No store linked to this account."}, status=400)
    return store, None


def vendor_dashboard_view(request):
    """Real summary and recent purchase-order data for the logged-in vendor."""
    store, error = _vendor_store(request)
    if error:
        return error
    if request.method != "GET":
        return JsonResponse({"error": "Method not allowed"}, status=405)

    purchase_orders = StorePurchaseOrder.objects.filter(store=store)
    # Sales = purchase orders the store has confirmed it was paid for.
    completed_sales = purchase_orders.filter(
        payment_status=PurchaseOrderPaymentStatus.PAID
    ).exclude(
        status__in=[PurchaseOrderStatus.REJECTED, PurchaseOrderStatus.CANCELLED]
    ).aggregate(
        total=Sum(Coalesce("amount_received", "total_amount"))
    )["total"] or Decimal("0")
    recent = (
        purchase_orders.select_related("listing")
        .prefetch_related("listing__images")
        .order_by("-created_at")[:5]
    )
    plan = store_plan_payload(store)
    subscription_status = f"{plan['plan_label']} plan"

    current_month = _current_month()
    current_invoice = (
        SubscriptionInvoice.objects.filter(store=store, period_month=current_month).first()
    )
    history_invoices = (
        SubscriptionInvoice.objects.filter(store=store).order_by("-period_month")[:6]
    )
    subscription = {
        **plan,
        "month": current_month.isoformat(),
        "amount": str(current_invoice.amount) if current_invoice else "",
        "status": current_invoice.status if current_invoice else "not_billed",
        "invoice_id": str(current_invoice.pk) if current_invoice else "",
        "paid_at": current_invoice.paid_at.isoformat() if current_invoice and current_invoice.paid_at else None,
        "history": [
            {
                "month": inv.period_month.isoformat(),
                "amount": str(inv.amount),
                "status": inv.status,
                "paid_at": inv.paid_at.isoformat() if inv.paid_at else None,
            }
            for inv in history_invoices
        ],
    }

    return JsonResponse({
        "store": {
            "name": store.name,
            "category": store.category.name if store.category_id else "",
        },
        "vendor_name": request.user.first_name or request.user.email,
        "summary": {
            "total_sales": str(completed_sales),
            "orders": purchase_orders.count(),
            "pending_orders": purchase_orders.filter(status=PurchaseOrderStatus.SENT).count(),
            "listings": store.listings.count(),
            "platform_subscription": subscription_status,
        },
        "subscription": subscription,
        "recent_orders": [_vendor_po_to_dict(po) for po in recent],
    })


# Status changes a vendor may make, keyed by the current status.
VENDOR_TRANSITIONS = {
    PurchaseOrderStatus.SENT: {PurchaseOrderStatus.ACCEPTED, PurchaseOrderStatus.REJECTED},
    PurchaseOrderStatus.ACCEPTED: {PurchaseOrderStatus.READY, PurchaseOrderStatus.REJECTED},
}


@csrf_exempt
def vendor_orders_view(request):
    """Vendors only post products; NasMo staff handle every order."""
    store, error = _vendor_store(request)
    if error:
        return error
    if request.method == "GET":
        return JsonResponse({"orders": []})
    return JsonResponse({"error": "Orders are handled by NasMo."}, status=403)

    if request.method == "GET":
        purchase_orders = (
            StorePurchaseOrder.objects.filter(store=store)
            .select_related("listing")
            .prefetch_related("listing__images")
            .order_by("-created_at")
        )
        return JsonResponse({"orders": [_vendor_po_to_dict(po) for po in purchase_orders]})

    if request.method in ("PATCH", "POST", "PUT"):
        data, error = _json_body(request)
        if error:
            return error

        order_id = (data.get("order_id") or "").strip()
        new_status = (data.get("status") or "").strip()
        payment_status = (data.get("payment_status") or "").strip()
        note = (data.get("note") or "").strip()
        quote_raw = data.get("quote")

        try:
            uuid.UUID(order_id)
        except ValueError:
            return JsonResponse({"error": "Order not found."}, status=404)

        with transaction.atomic():
            po = (
                StorePurchaseOrder.objects.select_for_update(of=("self",))
                .filter(pk=order_id, store=store)
                .first()
            )
            if po is None:
                return JsonResponse({"error": "Order not found."}, status=404)

            # The store proposes its own total price (e.g. a service quote, or a
            # counter-offer). NasMo then accepts it or counter-offers.
            if quote_raw not in (None, ""):
                if po.status != PurchaseOrderStatus.SENT:
                    return JsonResponse(
                        {"error": "You can only propose a price before accepting the order."},
                        status=400,
                    )
                try:
                    quote = Decimal(str(quote_raw).replace(",", ""))
                except InvalidOperation:
                    return JsonResponse({"error": "Enter your price."}, status=400)
                if quote <= 0 or quote > Decimal("9999999999"):
                    return JsonResponse({"error": "Enter a valid price."}, status=400)
                po.vendor_quote = quote
                po.vendor_quote_note = note[:1000]
                po.quoted_at = timezone.now()
                po.price_status = PriceStatus.VENDOR_PROPOSED
                po.updated_by = request.user
                po.save(update_fields=[
                    "vendor_quote", "vendor_quote_note", "quoted_at", "price_status",
                    "updated_by", "updated_at",
                ])
                notifications.notify_admins_vendor_quote(po)
                po = (
                    StorePurchaseOrder.objects.select_related("listing")
                    .prefetch_related("listing__images")
                    .get(pk=po.pk)
                )
                return JsonResponse({"order": _vendor_po_to_dict(po)})

            # The store confirms it has received NasMo's payment.
            if payment_status:
                if payment_status != PurchaseOrderPaymentStatus.PAID:
                    return JsonResponse({"error": "Invalid payment status."}, status=400)
                if po.status not in (PurchaseOrderStatus.ACCEPTED, PurchaseOrderStatus.READY):
                    return JsonResponse(
                        {"error": "Accept the order before marking it as paid."}, status=400
                    )
                if po.payment_status == PurchaseOrderPaymentStatus.PAID:
                    return JsonResponse({"error": "This order is already marked as paid."}, status=400)
                try:
                    amount_received = Decimal(str(data.get("amount_received") or "").replace(",", ""))
                except InvalidOperation:
                    return JsonResponse({"error": "Enter the amount you received."}, status=400)
                if amount_received <= 0 or amount_received > Decimal("9999999999"):
                    return JsonResponse({"error": "Enter a valid amount received."}, status=400)
                po.payment_status = PurchaseOrderPaymentStatus.PAID
                po.paid_at = timezone.now()
                po.amount_received = amount_received
                po.updated_by = request.user
                po.save(update_fields=[
                    "payment_status", "paid_at", "amount_received", "updated_by", "updated_at",
                ])
                notifications.notify_admins_vendor_update(po, "paid")
                po = (
                    StorePurchaseOrder.objects.select_related("listing")
                    .prefetch_related("listing__images")
                    .get(pk=po.pk)
                )
                return JsonResponse({"order": _vendor_po_to_dict(po)})

            if (
                new_status == PurchaseOrderStatus.REJECTED
                and po.payment_status == PurchaseOrderPaymentStatus.PAID
            ):
                return JsonResponse(
                    {"error": "This order is already paid. Contact NasMo to cancel it."},
                    status=400,
                )

            allowed = VENDOR_TRANSITIONS.get(po.status, set())
            if new_status not in allowed:
                return JsonResponse(
                    {"error": f"Cannot change this order from '{po.status}' to '{new_status}'."},
                    status=400,
                )
            if new_status == PurchaseOrderStatus.ACCEPTED and po.price_status in (
                PriceStatus.AWAITING_QUOTE,
                PriceStatus.VENDOR_PROPOSED,
            ):
                return JsonResponse(
                    {"error": "The price is not agreed yet. Send your price or wait for NasMo's reply."},
                    status=400,
                )

            now = timezone.now()
            po.status = new_status
            po.updated_by = request.user
            update_fields = ["status", "updated_by", "updated_at"]
            if note:
                po.vendor_note = note[:1000]
                update_fields.append("vendor_note")
            if new_status == PurchaseOrderStatus.ACCEPTED:
                # Accepting the order means accepting the offered price.
                po.accepted_at = now
                po.price_status = PriceStatus.AGREED
                update_fields += ["accepted_at", "price_status"]
            elif new_status == PurchaseOrderStatus.READY:
                po.ready_at = now
                update_fields.append("ready_at")
            po.save(update_fields=update_fields)
            notifications.notify_admins_vendor_update(po, new_status)

            if new_status == PurchaseOrderStatus.REJECTED:
                _reopen_customer_order_if_unsourced(po.customer_order, request.user)

        po = (
            StorePurchaseOrder.objects.select_related("listing")
            .prefetch_related("listing__images")
            .get(pk=po.pk)
        )
        return JsonResponse({"order": _vendor_po_to_dict(po)})

    return JsonResponse({"error": "Method not allowed"}, status=405)


# ---------------------------------------------------------------------------
# Admin endpoints - customer orders and sourcing from stores
# ---------------------------------------------------------------------------

def _reopen_customer_order_if_unsourced(order, user):
    """When a store rejects/cancels and no other store is working on it,
    put the customer order back in the admin's queue as 'confirmed'."""
    if order.status != QuickOrderStatus.SOURCING:
        return
    still_active = order.purchase_orders.filter(
        status__in=ACTIVE_PURCHASE_ORDER_STATUSES
    ).exists()
    if not still_active:
        order.status = QuickOrderStatus.CONFIRMED
        order.updated_by = user
        order.save(update_fields=["status", "updated_by", "updated_at"])


def _admin_po_to_dict(po):
    payload = _vendor_po_to_dict(po)
    payload["store"] = po.supplier_name
    payload["store_id"] = str(po.store_id) if po.store_id else ""
    payload["store_phone"] = po.supplier_phone
    payload["listing_id"] = str(po.listing_id)
    payload["admin_note"] = po.admin_note
    payload["payment_method"] = po.payment_method
    payload["payment_method_label"] = po.get_payment_method_display() if po.payment_method else ""
    payload["payment_reference"] = po.payment_reference
    return payload


def _admin_order_to_dict(order):
    purchase_orders = sorted(
        order.purchase_orders.all(), key=lambda po: po.created_at, reverse=True
    )
    # Only purchase orders with a price on the table count as cost; one still
    # waiting for the store's quote has no price yet.
    priced = [
        po
        for po in purchase_orders
        if (po.status in ACTIVE_PURCHASE_ORDER_STATUSES or po.status == PurchaseOrderStatus.PICKED_UP)
        and po.price_status != PriceStatus.AWAITING_QUOTE
    ]
    cost = sum((po.total_amount for po in priced), Decimal("0"))
    has_cost = bool(priced)
    received = (
        order.amount_paid if order.amount_paid is not None else order.total_amount + order.delivery_fee
    )
    return {
        "id": str(order.pk),
        "product_title": order.listing.title,
        "product_image": _primary_image_url(order.listing),
        "listing_id": str(order.listing_id),
        "listing_type": order.listing.listing_type,
        "listed_store": order.store.name if order.store_id else "",
        "listed_store_id": str(order.store_id) if order.store_id else "",
        "customer_name": order.customer_name,
        "customer_phone": order.customer_phone,
        "delivery_address": order.delivery_address,
        "city": order.city,
        "delivery_latitude": str(order.delivery_latitude) if order.delivery_latitude is not None else None,
        "delivery_longitude": str(order.delivery_longitude) if order.delivery_longitude is not None else None,
        "delivery_distance_km": (
            str(order.delivery_distance_km) if order.delivery_distance_km is not None else None
        ),
        "delivery_fee": str(order.delivery_fee),
        "grand_total": str(order.total_amount + order.delivery_fee),
        "admin_note": order.admin_note,
        "quantity": order.quantity,
        "unit_price": str(order.unit_price),
        "total": str(order.total_amount),
        "price_on_request": order.total_amount == 0,
        "currency": order.currency,
        "status": order.status,
        "amount_paid": str(order.amount_paid) if order.amount_paid is not None else None,
        "cost": str(cost) if has_cost else None,
        # Once closed, margin uses what the customer actually paid.
        "margin": str(received - cost) if has_cost else None,
        "purchase_orders": [_admin_po_to_dict(po) for po in purchase_orders],
        "created_at": order.created_at.isoformat() if order.created_at else None,
        "updated_at": order.updated_at.isoformat() if order.updated_at else None,
        "delivered_at": order.delivered_at.isoformat() if order.delivered_at else None,
        "closed_at": order.closed_at.isoformat() if order.closed_at else None,
        "customer_payment": customer_payment_payload(order),
        "handled_by": (
            (order.handled_by.get_full_name() or order.handled_by.phone_number) if order.handled_by_id else ""
        ),
    }


def _can_see(user, order):
    """Admins see every order. Staff see new orders of their city (or with no
    city) that nobody has taken yet, and the orders they process themselves."""
    if _is_admin(user):
        return True
    if order.handled_by_id:
        return order.handled_by_id == user.pk
    city = (getattr(user, "city", "") or "").strip().lower()
    return not city or not order.city or order.city.lower() == city


def _visible_orders(user, queryset):
    if _is_admin(user):
        return queryset
    mine = Q(handled_by=user)
    open_ = Q(handled_by__isnull=True)
    city = (getattr(user, "city", "") or "").strip()
    if city:
        open_ &= Q(city__iexact=city) | Q(city="")
    return queryset.filter(mine | open_)


def _claim(order, user, update_fields=None):
    """The first staff member to work on an order becomes its handler."""
    if order.handled_by_id is None and not _is_admin(user):
        order.handled_by = user
        if update_fields is not None:
            update_fields.append("handled_by")


def _admin_order_queryset():
    return QuickOrder.objects.select_related("store", "listing", "handled_by").prefetch_related(
        "listing__images",
        "purchase_orders__store__owner",
        "purchase_orders__listing__images",
    )


@csrf_exempt
def admin_orders_view(request):
    """Admin: list every customer order with its store purchase orders."""
    if not _handles_orders(request.user):
        return JsonResponse({"error": "Forbidden"}, status=403)
    if request.method != "GET":
        return JsonResponse({"error": "Method not allowed"}, status=405)

    orders = _visible_orders(request.user, _admin_order_queryset()).order_by("-created_at")
    items = [_admin_order_to_dict(order) for order in orders]
    counts = {"total": len(items)}
    for choice in QuickOrderStatus:
        counts[choice.value] = sum(1 for o in items if o["status"] == choice.value)
    return JsonResponse({"success": True, "orders": items, "counts": counts})


# Customer-order statuses the admin can set directly. Sourcing and picked_up
# are driven by purchase orders.
ADMIN_SETTABLE_STATUSES = {
    QuickOrderStatus.NEW,
    QuickOrderStatus.CONTACTED,
    QuickOrderStatus.CONFIRMED,
    QuickOrderStatus.DELIVERED,
    QuickOrderStatus.CLOSED,
    QuickOrderStatus.CANCELLED,
}


@csrf_exempt
def admin_order_detail_view(request, order_id):
    """Admin: PATCH status / address / note, DELETE to permanently remove."""
    if not _handles_orders(request.user):
        return JsonResponse({"error": "Forbidden"}, status=403)

    if request.method == "DELETE":
        if not _is_admin(request.user):
            return JsonResponse({"error": "Only admins can delete orders."}, status=403)
        # Permanently removes the customer order and every purchase made for it.
        with transaction.atomic():
            order = QuickOrder.objects.select_for_update().filter(pk=order_id).first()
            if order is None or not _can_see(request.user, order):
                return JsonResponse({"error": "Order not found."}, status=404)
            purchase_orders = list(order.purchase_orders.all())
            order.purchase_orders.all().delete()
            order.delete()
        return JsonResponse({"success": True, "deleted_purchase_orders": len(purchase_orders)})

    if request.method == "PATCH":
        data, error = _json_body(request)
        if error:
            return error

        with transaction.atomic():
            order = QuickOrder.objects.select_for_update().filter(pk=order_id).first()
            if order is None or not _can_see(request.user, order):
                return JsonResponse({"error": "Order not found."}, status=404)
            if order.status == QuickOrderStatus.CLOSED:
                return JsonResponse({"error": "This order is closed and can no longer be changed."}, status=400)

            update_fields = ["updated_by", "updated_at"]

            if "delivery_address" in data:
                order.delivery_address = (data.get("delivery_address") or "").strip()[:255]
                update_fields.append("delivery_address")
            if "admin_note" in data:
                order.admin_note = (data.get("admin_note") or "").strip()
                update_fields.append("admin_note")

            # The price agreed with the customer (services are often priced
            # only after the job size is known). Fixed once the order is closed.
            if "customer_total" in data:
                if order.status in (QuickOrderStatus.CLOSED, QuickOrderStatus.CANCELLED):
                    return JsonResponse({"error": "This order is already closed."}, status=400)
                try:
                    customer_total = Decimal(str(data.get("customer_total")).replace(",", ""))
                except InvalidOperation:
                    return JsonResponse({"error": "Enter a valid price."}, status=400)
                if customer_total < 0 or customer_total > Decimal("9999999999"):
                    return JsonResponse({"error": "Enter a valid price."}, status=400)
                order.total_amount = customer_total
                order.unit_price = (customer_total / order.quantity).quantize(Decimal("0.01"))
                update_fields += ["total_amount", "unit_price"]

            # Exactly what the customer paid: required to close the order, and
            # correctable on a closed order so revenue stays true.
            amount_paid = None
            if "amount_paid" in data:
                try:
                    amount_paid = Decimal(str(data.get("amount_paid")).replace(",", ""))
                except InvalidOperation:
                    return JsonResponse({"error": "Enter the amount the customer paid."}, status=400)
                if amount_paid <= 0 or amount_paid > Decimal("9999999999"):
                    return JsonResponse({"error": "Enter the amount the customer paid."}, status=400)

            new_status = (data.get("status") or "").strip()
            # Step 1: staff confirm the customer's payment (checked on the lipa
            # statement) and record the amount received. The order then closes
            # by itself once it is delivered.
            if (
                amount_paid is not None
                and new_status == QuickOrderStatus.CONFIRMED
                and order.status in (QuickOrderStatus.NEW, QuickOrderStatus.CONTACTED)
            ):
                order.amount_paid = amount_paid
                update_fields.append("amount_paid")
            elif amount_paid is not None and not new_status:
                if order.status != QuickOrderStatus.CLOSED:
                    return JsonResponse(
                        {"error": "Record the payment by closing the order."}, status=400
                    )
                order.amount_paid = amount_paid
                update_fields.append("amount_paid")

            if new_status:
                if new_status not in ADMIN_SETTABLE_STATUSES:
                    return JsonResponse({"error": "Invalid status."}, status=400)
                if order.status in (QuickOrderStatus.CLOSED, QuickOrderStatus.CANCELLED):
                    return JsonResponse({"error": "This order is already closed."}, status=400)
                if order.status == QuickOrderStatus.DELIVERED and new_status != QuickOrderStatus.CLOSED:
                    return JsonResponse(
                        {"error": "A delivered order can only be closed with the amount the customer paid."},
                        status=400,
                    )
                if new_status == QuickOrderStatus.DELIVERED and order.status != QuickOrderStatus.PICKED_UP:
                    return JsonResponse(
                        {"error": "Mark the store purchase order as picked up before delivering."},
                        status=400,
                    )
                if new_status == QuickOrderStatus.CLOSED:
                    if order.status != QuickOrderStatus.DELIVERED:
                        return JsonResponse(
                            {"error": "Only delivered orders can be closed."}, status=400
                        )
                    if amount_paid is None:
                        return JsonResponse(
                            {"error": "Enter exactly what the customer paid to close the order."},
                            status=400,
                        )
                    order.amount_paid = amount_paid
                    order.closed_at = timezone.now()
                    order.closed_by = request.user
                    update_fields += ["amount_paid", "closed_at", "closed_by"]
                if new_status == QuickOrderStatus.CANCELLED:
                    active_pos = list(
                        order.purchase_orders.select_related("store__owner").filter(
                            status__in=ACTIVE_PURCHASE_ORDER_STATUSES
                        )
                    )
                    for po in active_pos:
                        po.status = PurchaseOrderStatus.CANCELLED
                        po.updated_by = request.user
                        po.save(update_fields=["status", "updated_by", "updated_at"])
                elif new_status in (
                    QuickOrderStatus.NEW,
                    QuickOrderStatus.CONTACTED,
                    QuickOrderStatus.CONFIRMED,
                ) and order.purchase_orders.filter(
                    status__in=ACTIVE_PURCHASE_ORDER_STATUSES
                ).exists():
                    return JsonResponse(
                        {"error": "A store is already working on this order. Cancel its purchase order first."},
                        status=400,
                    )
                order.status = new_status
                update_fields.append("status")
                if new_status == QuickOrderStatus.DELIVERED:
                    order.delivered_at = timezone.now()
                    update_fields.append("delivered_at")
                    # Payment was confirmed at the start: close automatically.
                    if order.amount_paid is not None:
                        order.status = QuickOrderStatus.CLOSED
                        order.closed_at = timezone.now()
                        order.closed_by = request.user
                        update_fields += ["closed_at", "closed_by"]

            order.updated_by = request.user
            _claim(order, request.user, update_fields)
            order.save(update_fields=update_fields)

        order = _admin_order_queryset().get(pk=order.pk)
        return JsonResponse({"success": True, "order": _admin_order_to_dict(order)})

    return JsonResponse({"error": "Method not allowed"}, status=405)


def _search_terms(text):
    return [w for w in re.findall(r"[\w']+", (text or "").lower()) if len(w) >= 3]


@csrf_exempt
def admin_order_sourcing_view(request, order_id):
    """Admin: stores/listings that can fulfil this customer order.

    GET ?q=... optionally narrows by product title or store name. Results are
    ranked: the exact listing the customer ordered, then title-word matches,
    then same-category listings; cheaper first within a rank.
    """
    if not _handles_orders(request.user):
        return JsonResponse({"error": "Forbidden"}, status=403)
    if request.method != "GET":
        return JsonResponse({"error": "Method not allowed"}, status=405)

    order = QuickOrder.objects.select_related("listing").filter(pk=order_id).first()
    if order is None or not _can_see(request.user, order):
        return JsonResponse({"error": "Order not found."}, status=404)

    # Same rule as the public catalog, so the customer's own choice is always
    # buyable unless its store was blocked after the order was placed.
    base = (
        purchasable_listings()
        .select_related("store", "store__region", "store__owner", "category")
        .prefetch_related("images")
    )

    q = (request.GET.get("q") or "").strip()
    if q:
        candidates = base.filter(Q(title__icontains=q) | Q(store__name__icontains=q))
    else:
        terms = _search_terms(order.listing.title)
        match = Q(pk=order.listing_id) | Q(category_id=order.listing.category_id)
        for term in terms:
            match |= Q(title__icontains=term)
        candidates = base.filter(match)

    terms = _search_terms(q or order.listing.title)
    results = []
    for item in candidates[:200]:
        title = item.title.lower()
        score = 0
        if item.pk == order.listing_id:
            score += 100
        score += 10 * sum(1 for t in terms if t in title)
        if item.category_id == order.listing.category_id:
            score += 5
        in_stock = item.stock_quantity is None or item.stock_quantity >= order.quantity
        results.append({
            "listing_id": str(item.pk),
            "title": item.title,
            "image_url": _primary_image_url(item),
            "store": item.store.name,
            "store_id": str(item.store_id),
            "region": item.store.region.name if item.store.region_id else "",
            "store_location": item.store.location_name,
            "store_phone": item.store.owner.phone_number if item.store.owner_id else "",
            "store_owner": (item.store.owner.get_full_name() or "") if item.store.owner_id else "",
            "price": str(item.price),
            "currency": item.currency,
            "stock_quantity": item.stock_quantity,
            "in_stock": in_stock,
            "is_original": item.pk == order.listing_id,
            "store_status": item.store.status,
            "_score": score,
        })

    results.sort(key=lambda r: (-r["_score"], not r["in_stock"], Decimal(r["price"])))
    for r in results:
        r.pop("_score")

    # Tell the admin why the customer's choice is missing, instead of silently
    # offering other stores.
    original_unavailable = None
    if not q and not any(r["is_original"] for r in results):
        original = Listing.objects.select_related("store").get(pk=order.listing_id)
        if not original.is_active:
            reason = "The store marked this listing as unavailable."
        elif original.store.status in BLOCKED_STORE_STATUSES:
            reason = f"The store is {original.store.get_status_display().lower()}."
        else:
            reason = "The store has not paid this month's subscription."
        original_unavailable = {"store": original.store.name, "reason": reason}

    return JsonResponse({
        "success": True,
        "options": results[:50],
        "original_unavailable": original_unavailable,
    })


def _new_po_number():
    return f"PO-{timezone.now():%Y%m%d}-{uuid.uuid4().hex[:6].upper()}"


@csrf_exempt
def admin_create_purchase_order_view(request, order_id):
    """Admin: buy the goods for a customer order from a chosen store.

    POST {"listing_id", "quantity"?, "unit_price"?, "admin_note"?}
    or {"store_id", ...}: send the customer's product to a store the admin knows,
    even if that store hasn't listed it (the order's own product is used).
    """
    if not _handles_orders(request.user):
        return JsonResponse({"error": "Forbidden"}, status=403)
    if request.method != "POST":
        return JsonResponse({"error": "Method not allowed"}, status=405)

    data, error = _json_body(request)
    if error:
        return error

    with transaction.atomic():
        order = QuickOrder.objects.select_for_update().filter(pk=order_id).first()
        if order is None or not _can_see(request.user, order):
            return JsonResponse({"error": "Order not found."}, status=404)
        if order.status in (
            QuickOrderStatus.CANCELLED,
            QuickOrderStatus.CLOSED,
            QuickOrderStatus.DELIVERED,
            QuickOrderStatus.PICKED_UP,
        ):
            return JsonResponse({"error": "This order can no longer be sourced."}, status=400)
        if order.purchase_orders.filter(status__in=ACTIVE_PURCHASE_ORDER_STATUSES).exists():
            return JsonResponse(
                {"error": "A store is already working on this order. Cancel that purchase order first."},
                status=400,
            )

        listing_id = (data.get("listing_id") or "").strip()
        store_id = (data.get("store_id") or "").strip()
        store_name = (data.get("store_name") or "").strip()[:255]
        store_phone = (data.get("store_phone") or "").strip()[:30]
        if not listing_id and not store_id and store_name:
            # A store we know but that is not on NasMo: just its name.
            store = None
            listing = order.listing
            default_price = order.unit_price
        elif listing_id:
            try:
                uuid.UUID(listing_id)
            except ValueError:
                return JsonResponse({"error": "Choose a store product."}, status=400)
            listing = purchasable_listings().filter(pk=listing_id).select_related("store").first()
            if listing is None:
                return JsonResponse({"error": "That store product is not available."}, status=404)
            store = listing.store
            default_price = listing.price
        else:
            try:
                uuid.UUID(store_id)
            except ValueError:
                return JsonResponse({"error": "Choose a store."}, status=400)
            store = Store.objects.filter(pk=store_id).first()
            if store is None:
                return JsonResponse({"error": "Store not found."}, status=404)
            if store.status in BLOCKED_STORE_STATUSES:
                return JsonResponse(
                    {"error": f"{store.name} is {store.get_status_display().lower()}."}, status=400
                )
            listing = order.listing
            default_price = order.unit_price

        try:
            quantity = int(data.get("quantity") or order.quantity)
        except (TypeError, ValueError):
            quantity = 0
        if quantity < 1 or quantity > 999:
            return JsonResponse({"error": "Enter a valid quantity."}, status=400)

        # Admins/staff buy directly at the price they agreed with the store;
        # the store does not need to accept anything in the system.
        raw_price = data.get("unit_price")
        try:
            unit_price = (
                Decimal(str(raw_price).replace(",", "")) if raw_price not in (None, "") else default_price
            )
        except (InvalidOperation, TypeError):
            return JsonResponse({"error": "Enter a valid unit price."}, status=400)
        if unit_price <= 0:
            return JsonResponse({"error": "Enter the price you are paying the store."}, status=400)

        method = (data.get("payment_method") or "").strip()
        if method and method not in StorePaymentMethod.values:
            return JsonResponse({"error": "Choose how the store was paid."}, status=400)

        po = StorePurchaseOrder.objects.create(
            po_number=_new_po_number(),
            customer_order=order,
            store=store,
            store_name="" if store else store_name,
            store_phone="" if store else store_phone,
            listing=listing,
            listing_title_snapshot=listing.title,
            quantity=quantity,
            unit_price=unit_price,
            total_amount=unit_price * quantity,
            price_status=PriceStatus.AGREED,
            status=PurchaseOrderStatus.ACCEPTED,
            accepted_at=timezone.now(),
            currency=listing.currency,
            admin_note=(data.get("admin_note") or "").strip(),
            created_by=request.user,
            updated_by=request.user,
        )
        # Bought and paid in one step: record how the store was paid.
        if method:
            po.payment_status = PurchaseOrderPaymentStatus.PAID
            po.amount_received = po.total_amount
            po.payment_method = method
            po.paid_at = timezone.now()
            po.paid_by = request.user
            po.save(update_fields=[
                "payment_status", "amount_received", "payment_method", "paid_at", "paid_by", "updated_at",
            ])

        order.status = QuickOrderStatus.SOURCING
        order.updated_by = request.user
        fields = ["status", "updated_by", "updated_at"]
        _claim(order, request.user, fields)
        order.save(update_fields=fields)

    order = _admin_order_queryset().get(pk=order.pk)
    return JsonResponse(
        {"success": True, "purchase_order_id": str(po.pk), "order": _admin_order_to_dict(order)},
        status=201,
    )


@csrf_exempt
def admin_purchase_order_detail_view(request, po_id):
    """Admin/staff: PATCH a purchase they are making from a store.

    {"payment": {"amount", "method", "reference"?}} records paying the store,
    {"status": "picked_up" | "cancelled"} moves it on,
    {"unit_price": "45000"} corrects the agreed price (before payment),
    {"accept_quote": true} agrees to a price a store proposed (older orders).
    """
    if not _handles_orders(request.user):
        return JsonResponse({"error": "Forbidden"}, status=403)
    if request.method != "PATCH":
        return JsonResponse({"error": "Method not allowed"}, status=405)

    data, error = _json_body(request)
    if error:
        return error
    new_status = (data.get("status") or "").strip()

    with transaction.atomic():
        po = (
            StorePurchaseOrder.objects.select_for_update(of=("self",))
            .select_related("customer_order", "store__owner")
            .filter(pk=po_id)
            .first()
        )
        if po is None or not _can_see(request.user, po.customer_order):
            return JsonResponse({"error": "Purchase order not found."}, status=404)
        if po.customer_order.status == QuickOrderStatus.CLOSED:
            return JsonResponse({"error": "This order is closed and can no longer be changed."}, status=400)
        if po.status not in ACTIVE_PURCHASE_ORDER_STATUSES:
            return JsonResponse({"error": "This purchase order is already closed."}, status=400)

        order = po.customer_order
        price_change = not new_status and ("unit_price" in data or data.get("accept_quote") is True)
        if price_change and po.payment_status == PurchaseOrderPaymentStatus.PAID:
            return JsonResponse(
                {"error": "The store is already paid; the price can no longer change."},
                status=400,
            )

        payment = data.get("payment")
        if isinstance(payment, dict) and not new_status:
            if po.payment_status == PurchaseOrderPaymentStatus.PAID:
                return JsonResponse({"error": "This purchase is already paid."}, status=400)
            try:
                amount = Decimal(str(payment.get("amount")).replace(",", ""))
            except (InvalidOperation, TypeError):
                return JsonResponse({"error": "Enter the amount paid to the store."}, status=400)
            if amount <= 0 or amount > Decimal("9999999999"):
                return JsonResponse({"error": "Enter the amount paid to the store."}, status=400)
            method = (payment.get("method") or "").strip()
            if method not in StorePaymentMethod.values:
                return JsonResponse({"error": "Choose how the store was paid."}, status=400)
            po.payment_status = PurchaseOrderPaymentStatus.PAID
            po.amount_received = amount
            po.payment_method = method
            po.payment_reference = (payment.get("reference") or "").strip()[:100]
            po.paid_at = timezone.now()
            po.paid_by = request.user
            if po.status == PurchaseOrderStatus.SENT:
                # Older purchases still waiting on the store: paying settles it.
                po.status = PurchaseOrderStatus.ACCEPTED
                po.accepted_at = po.accepted_at or timezone.now()
                po.price_status = PriceStatus.AGREED
            po.updated_by = request.user
            po.save()
            order = _admin_order_queryset().get(pk=order.pk)
            return JsonResponse({"success": True, "order": _admin_order_to_dict(order)})

        if data.get("accept_quote") is True and not new_status:
            if po.price_status != PriceStatus.VENDOR_PROPOSED or po.vendor_quote is None:
                return JsonResponse({"error": "There is no store quote to accept."}, status=400)
            # The store already committed to this price by quoting it, so the
            # order is accepted on its behalf.
            po.total_amount = po.vendor_quote
            po.unit_price = (po.vendor_quote / po.quantity).quantize(Decimal("0.01"))
            po.price_status = PriceStatus.AGREED
            po.status = PurchaseOrderStatus.ACCEPTED
            po.accepted_at = timezone.now()
            po.updated_by = request.user
            po.save(update_fields=[
                "total_amount", "unit_price", "price_status", "status", "accepted_at",
                "updated_by", "updated_at",
            ])
        elif "unit_price" in data and not new_status:
            try:
                unit_price = Decimal(str(data.get("unit_price")).replace(",", ""))
            except InvalidOperation:
                return JsonResponse({"error": "Enter a valid unit price."}, status=400)
            if unit_price <= 0:
                return JsonResponse({"error": "Enter a valid unit price."}, status=400)
            po.unit_price = unit_price
            po.total_amount = unit_price * po.quantity
            # Admins/staff agree the price with the store themselves.
            po.price_status = PriceStatus.AGREED
            po.updated_by = request.user
            po.save(update_fields=["unit_price", "total_amount", "price_status", "updated_by", "updated_at"])
        elif new_status == PurchaseOrderStatus.PICKED_UP:
            if po.payment_status != PurchaseOrderPaymentStatus.PAID:
                return JsonResponse(
                    {"error": "Record the payment to the store before picking up."},
                    status=400,
                )
            po.status = PurchaseOrderStatus.PICKED_UP
            po.picked_up_at = timezone.now()
            po.updated_by = request.user
            po.save(update_fields=["status", "picked_up_at", "updated_by", "updated_at"])
            if order.status != QuickOrderStatus.CANCELLED:
                # Our rider collects from the store and takes it straight to the
                # customer: pick-up and delivery are one step.
                now = timezone.now()
                order.status = QuickOrderStatus.DELIVERED
                order.delivered_at = now
                fields = ["status", "delivered_at", "updated_by", "updated_at"]
                if order.amount_paid is not None:
                    order.status = QuickOrderStatus.CLOSED
                    order.closed_at = now
                    order.closed_by = request.user
                    fields += ["closed_at", "closed_by"]
                order.updated_by = request.user
                order.save(update_fields=fields)
        elif new_status == PurchaseOrderStatus.CANCELLED:
            po.status = PurchaseOrderStatus.CANCELLED
            po.updated_by = request.user
            po.save(update_fields=["status", "updated_by", "updated_at"])
            _reopen_customer_order_if_unsourced(order, request.user)
        else:
            return JsonResponse({"error": "Invalid status."}, status=400)

    order = _admin_order_queryset().get(pk=order.pk)
    return JsonResponse({"success": True, "order": _admin_order_to_dict(order)})
