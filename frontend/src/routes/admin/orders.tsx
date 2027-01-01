import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Lightbulb,
  MapPin,
  Package,
  PackageCheck,
  Pencil,
  Phone,
  PhoneCall,
  Search,
  ShoppingCart,
  Store as StoreIcon,
  Trash2,
  Truck,
  Receipt,
  XCircle,
} from "lucide-react";
import { googleMapsLink } from "@/lib/googleMaps";
import Swal from "sweetalert2";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export const Route = createFileRoute("/admin/orders")({
  component: AdminOrdersPage,
});

type OrderStatus =
  | "new"
  | "contacted"
  | "confirmed"
  | "sourcing"
  | "picked_up"
  | "delivered"
  | "closed"
  | "cancelled";

type PurchaseOrderStatus = "sent" | "accepted" | "ready" | "picked_up" | "rejected" | "cancelled";

/** Price negotiation with the store: we offer, or ask for a quote; the store accepts or proposes. */
type PriceStatus = "offered" | "awaiting_quote" | "vendor_proposed" | "agreed";

type PurchaseOrder = {
  id: string;
  po_number: string;
  store: string;
  store_id: string;
  store_phone: string;
  product_title: string;
  quantity: number;
  unit_price: string;
  total: string;
  currency: string;
  status: PurchaseOrderStatus;
  payment_status: "unpaid" | "paid";
  paid_at: string | null;
  amount_received: string | null;
  payment_method?: string;
  payment_method_label?: string;
  payment_reference?: string;
  price_status: PriceStatus;
  vendor_quote: string | null;
  vendor_quote_note: string;
  vendor_note: string;
  admin_note: string;
  created_at: string | null;
};

type AdminOrder = {
  handled_by?: string;
  city?: string;
  id: string;
  product_title: string;
  product_image: string;
  listing_type: string;
  listed_store: string;
  listed_store_id: string;
  customer_name: string;
  customer_phone: string;
  delivery_address: string;
  delivery_latitude: string | null;
  delivery_longitude: string | null;
  delivery_distance_km: string | null;
  delivery_fee: string;
  grand_total: string;
  admin_note: string;
  quantity: number;
  unit_price: string;
  total: string;
  currency: string;
  status: OrderStatus;
  cost: string | null;
  margin: string | null;
  price_on_request: boolean;
  amount_paid: string | null;
  purchase_orders: PurchaseOrder[];
  created_at: string | null;
  /** The customer tapped "Nimeshalipia": they say they paid to this lipa number. */
  customer_payment: {
    provider: string;
    provider_label: string;
    account: string;
    reference: string;
    paid_at: string | null;
  } | null;
};

/** "Customer says paid" - staff check the provider statement before buying. */
function CustomerPaidNote({ order, compact }: { order: AdminOrder; compact?: boolean }) {
  const paid = order.customer_payment;
  if (!paid) return null;
  if (compact) {
    return (
      <span
        className="mt-1 inline-flex items-center gap-1 rounded-md bg-emerald-100 px-1.5 py-0.5 text-[10px] font-black text-emerald-700"
        title={`${paid.account}${paid.reference ? ` · ref ${paid.reference}` : ""}`}
      >
        ✓ Paid ahead · {paid.provider_label}
      </span>
    );
  }
  return (
    <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm">
      <p className="font-black text-emerald-800">✓ Customer says they paid ahead</p>
      <p className="mt-1 text-emerald-900">
        To <b>{paid.account}</b>
      </p>
      {paid.reference ? (
        <p className="mt-0.5 font-mono text-xs font-bold text-emerald-900">
          Transaction ID: {paid.reference}
        </p>
      ) : (
        <p className="mt-0.5 text-xs text-emerald-700">No transaction ID given.</p>
      )}
      <p className="mt-1.5 text-[11px] text-emerald-700">
        Check the {paid.provider_label} statement before buying from the store.
      </p>
    </div>
  );
}

type KnownStore = {
  id: string;
  name: string;
  phone: string;
  owner: string;
  location: string;
  listing_kind: string;
  status: string;
};

type SourcingOption = {
  listing_id: string;
  title: string;
  image_url: string;
  store: string;
  store_id: string;
  region: string;
  store_location?: string;
  store_phone?: string;
  store_owner?: string;
  price: string;
  currency: string;
  stock_quantity: number | null;
  in_stock: boolean;
  is_original: boolean;
  store_status: string;
};

const STATUS_LABEL: Record<OrderStatus, string> = {
  new: "New",
  contacted: "Contacted",
  confirmed: "Confirmed",
  sourcing: "At store",
  picked_up: "On the way",
  delivered: "Delivered · to close",
  closed: "Closed",
  cancelled: "Cancelled",
};

const STATUS_BADGE: Record<OrderStatus, string> = {
  new: "bg-amber-100 text-amber-700",
  contacted: "bg-blue-100 text-blue-700",
  confirmed: "bg-cyan-100 text-cyan-700",
  sourcing: "bg-purple-100 text-purple-700",
  picked_up: "bg-indigo-100 text-indigo-700",
  delivered: "bg-amber-100 text-amber-800",
  closed: "bg-emerald-100 text-emerald-700",
  cancelled: "bg-slate-200 text-slate-600",
};

const PO_LABEL: Record<PurchaseOrderStatus, string> = {
  sent: "Waiting for store",
  accepted: "Store accepted",
  ready: "Ready for pickup",
  picked_up: "Picked up",
  rejected: "Store rejected",
  cancelled: "Cancelled",
};

const PO_BADGE: Record<PurchaseOrderStatus, string> = {
  sent: "bg-amber-50 text-amber-700",
  accepted: "bg-blue-50 text-blue-700",
  ready: "bg-purple-50 text-purple-700",
  picked_up: "bg-emerald-50 text-emerald-700",
  rejected: "bg-red-50 text-red-600",
  cancelled: "bg-slate-100 text-slate-500",
};

const ACTIVE_PO: PurchaseOrderStatus[] = ["sent", "accepted", "ready"];

const FILTERS = [
  { key: "all", label: "All" },
  { key: "new", label: "New" },
  { key: "contacted", label: "Contacted" },
  { key: "confirmed", label: "Confirmed" },
  { key: "sourcing", label: "At store" },
  { key: "picked_up", label: "On the way" },
  { key: "delivered", label: "Delivered · to close" },
  { key: "closed", label: "Closed" },
  { key: "cancelled", label: "Cancelled" },
] as const;

function formatDate(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString([], { dateStyle: "medium" });
}

/** Where the price stands with the store, shown under the purchase order. */
function NegotiationBadge({ po }: { po: PurchaseOrder }) {
  if (po.price_status === "awaiting_quote")
    return (
      <p className="mt-1 text-[11px] font-bold text-amber-600">Waiting for the store's price</p>
    );
  if (po.price_status === "vendor_proposed" && po.vendor_quote)
    return (
      <div className="mt-1 rounded-md bg-amber-50 px-2 py-1 text-[11px]">
        <p className="font-bold text-amber-700">Store asks {money(po.currency, po.vendor_quote)}</p>
        {po.vendor_quote_note && (
          <p className="max-w-[180px] truncate italic text-amber-700/80">
            “{po.vendor_quote_note}”
          </p>
        )}
      </div>
    );
  if (po.price_status === "offered")
    return (
      <p className="mt-1 text-[11px] font-semibold text-slate-500">
        Our offer sent — store to accept
      </p>
    );
  return null;
}

/** For text placed inside SweetAlert `html` - customer input must never become markup. */
function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function money(currency: string, value: string | number) {
  return `${currency} ${Number(value).toLocaleString()}`;
}

function activePurchaseOrder(order: AdminOrder) {
  return order.purchase_orders.find((po) => ACTIVE_PO.includes(po.status)) || null;
}

function AdminOrdersPage() {
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["key"]>("all");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [sourcingOrder, setSourcingOrder] = useState<AdminOrder | null>(null);
  // The order open in the Process view (the list is hidden meanwhile).
  const [processingId, setProcessingId] = useState<string | null>(null);

  // Only admins may delete orders; staff just process them.
  const [isAdmin, setIsAdmin] = useState(false);
  useEffect(() => {
    fetch("/api/me/", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) =>
        setIsAdmin(data?.role === "admin" || Boolean(data?.is_staff || data?.is_superuser)),
      )
      .catch(() => {});
  }, []);

  const loadOrders = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const response = await fetch("/api/admin/orders/", { credentials: "include" });
      if (!response.ok) return;
      const data = await response.json();
      setOrders(data.orders || []);
    } catch {
      if (!silent) setOrders([]);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadOrders();
    // Keep the list live so new orders show up without reloading the page.
    const timer = window.setInterval(() => loadOrders(true), 15000);
    return () => window.clearInterval(timer);
  }, []);

  const replaceOrder = (updated: AdminOrder) =>
    setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));

  const send = async (orderId: string, url: string, method: string, body?: unknown) => {
    setBusyId(orderId);
    try {
      const response = await fetch(url, {
        method,
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : null,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        Swal.fire({ title: "Update failed", text: data.error || "Try again.", icon: "error" });
        return null;
      }
      if (data.order) replaceOrder(data.order);
      return data;
    } catch {
      Swal.fire({ title: "Network error", text: "Please try again.", icon: "error" });
      return null;
    } finally {
      setBusyId(null);
    }
  };

  const setStatus = (order: AdminOrder, status: OrderStatus) =>
    send(order.id, `/api/admin/orders/${order.id}/`, "PATCH", { status });

  const cancelOrder = async (order: AdminOrder) => {
    const po = activePurchaseOrder(order);
    const confirm = await Swal.fire({
      title: "Cancel this order?",
      text: po
        ? `${order.customer_name} · ${order.product_title}. The purchase order at ${po.store} will be cancelled too.`
        : `${order.customer_name} · ${order.product_title}`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Yes, cancel it",
      confirmButtonColor: "#dc2626",
      cancelButtonColor: "#64748b",
    });
    if (confirm.isConfirmed) setStatus(order, "cancelled");
  };

  const cancelPurchaseOrder = async (order: AdminOrder, po: PurchaseOrder) => {
    const confirm = await Swal.fire({
      title: "Cancel purchase order?",
      text: `${po.po_number} at ${po.store}. You can then buy from another store.`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Cancel PO",
      confirmButtonColor: "#dc2626",
      cancelButtonColor: "#64748b",
    });
    if (confirm.isConfirmed)
      send(order.id, `/api/admin/purchase-orders/${po.id}/`, "PATCH", { status: "cancelled" });
  };

  const editPrice = async (order: AdminOrder, po: PurchaseOrder) => {
    const result = await Swal.fire({
      title: "Change the price paid to the store",
      html: `${po.po_number} · ${po.quantity}x ${escapeHtml(po.product_title)} at <b>${escapeHtml(po.store)}</b><br/>Enter the price you agreed with the store.`,
      input: "number",
      inputLabel: `Price per unit we pay (${po.currency})`,
      inputValue: Number(po.unit_price) > 0 ? String(Number(po.unit_price)) : "",
      inputAttributes: { min: "1", step: "any" },
      showCancelButton: true,
      confirmButtonText: "Save price",
      confirmButtonColor: "#ea580c",
      cancelButtonColor: "#64748b",
      inputValidator: (value) =>
        !value || !(Number(value) > 0) ? "Enter a price greater than zero." : null,
    });
    if (result.isConfirmed)
      send(order.id, `/api/admin/purchase-orders/${po.id}/`, "PATCH", {
        unit_price: result.value,
      });
  };

  /** Agreed price before closing; on a closed order, corrects the amount actually paid. */
  const setCustomerPrice = async (order: AdminOrder) => {
    const isClosed = order.status === "closed";
    const current = isClosed ? Number(order.amount_paid ?? order.total) : Number(order.total);
    const result = await Swal.fire({
      title: isClosed ? "Correct the amount paid" : "What does the customer pay?",
      html:
        `${escapeHtml(order.customer_name)} · ${order.quantity}x ${escapeHtml(order.product_title)}<br/>` +
        (isClosed
          ? "Correct exactly what the customer paid. Revenue updates right away."
          : "Set the total agreed with the customer.") +
        (order.cost !== null
          ? `<br/>We pay the store <b>${money(order.currency, order.cost)}</b>.`
          : ""),
      input: "number",
      inputLabel: isClosed
        ? `Amount the customer paid (${order.currency})`
        : `Customer pays in total (${order.currency})`,
      inputValue: current > 0 ? String(current) : "",
      inputAttributes: { min: "1", step: "any" },
      showCancelButton: true,
      confirmButtonText: "Save price",
      confirmButtonColor: "#ea580c",
      cancelButtonColor: "#64748b",
      inputValidator: (value) =>
        !value || !(Number(value) > 0) ? "Enter a price greater than zero." : null,
    });
    if (result.isConfirmed)
      send(
        order.id,
        `/api/admin/orders/${order.id}/`,
        "PATCH",
        isClosed ? { amount_paid: result.value } : { customer_total: result.value },
      );
  };

  const markDelivered = async (order: AdminOrder) => {
    const confirm = await Swal.fire({
      title: "Mark as delivered?",
      html: `${escapeHtml(order.customer_name)} · ${order.quantity}x ${escapeHtml(order.product_title)}${order.amount_paid ? `<br/>The order will close automatically with the confirmed payment of <b>${money(order.currency, order.amount_paid)}</b>.` : "<br/>Next, close the order by recording exactly what the customer paid."}`,
      icon: "question",
      showCancelButton: true,
      confirmButtonText: "Delivered",
      confirmButtonColor: "#059669",
      cancelButtonColor: "#64748b",
    });
    if (confirm.isConfirmed) setStatus(order, "delivered");
  };

  /** Closing records exactly what the customer paid - the money Revenue counts. */
  const closeOrder = async (order: AdminOrder) => {
    const cost = order.cost !== null ? Number(order.cost) : null;
    const fee = Number(order.delivery_fee) || 0;
    const agreed = Number(order.total) > 0 ? Number(order.total) + fee : 0;
    const result = await Swal.fire({
      title: "Close order",
      html:
        `${escapeHtml(order.customer_name)} · ${order.quantity}x ${escapeHtml(order.product_title)}` +
        (agreed > 0
          ? `<br/>Agreed price: <b>${money(order.currency, agreed)}</b>` +
            (fee > 0 ? ` (incl. delivery ${money(order.currency, fee)})` : "") +
            "."
          : "") +
        (cost !== null ? `<br/>We paid the store <b>${money(order.currency, cost)}</b>.` : "") +
        (order.customer_payment
          ? `<br/>Customer paid ahead to <b>${escapeHtml(order.customer_payment.account)}</b>` +
            (order.customer_payment.reference
              ? ` (ref ${escapeHtml(order.customer_payment.reference)})`
              : "") +
            "."
          : "") +
        (order.listing_type === "service"
          ? "<br/><br/>Enter exactly what the customer paid for this job (not the starting price)."
          : "<br/><br/>Enter exactly what the customer paid."),
      input: "number",
      inputLabel: `Amount the customer paid (${order.currency})`,
      inputValue: agreed > 0 ? String(agreed) : "",
      inputAttributes: { min: "1", step: "any" },
      showCancelButton: true,
      confirmButtonText: "Close order",
      confirmButtonColor: "#059669",
      cancelButtonColor: "#64748b",
      inputValidator: (value) =>
        !value || !(Number(value) > 0) ? "Enter the amount the customer paid." : null,
    });
    if (!result.isConfirmed) return;
    const amount = Number(result.value);
    if (cost !== null && amount < cost) {
      const check = await Swal.fire({
        title: "This order makes a loss",
        html: `The customer paid <b>${money(order.currency, amount)}</b> but the store cost <b>${money(order.currency, cost)}</b> — a loss of <b>${money(order.currency, cost - amount)}</b>. Is the amount right?`,
        icon: "warning",
        showCancelButton: true,
        confirmButtonText: "Yes, it's right",
        cancelButtonText: "Let me fix it",
        confirmButtonColor: "#dc2626",
        cancelButtonColor: "#64748b",
      });
      if (!check.isConfirmed) return;
    }
    send(order.id, `/api/admin/orders/${order.id}/`, "PATCH", {
      status: "closed",
      amount_paid: String(amount),
    });
  };

  /** Picked up from the store and delivered to the customer: one step. */
  const markPickedUp = async (order: AdminOrder, po: PurchaseOrder) => {
    const booking = order.listing_type === "service";
    const confirm = await Swal.fire({
      title: booking ? "Job done?" : "Picked up & delivered?",
      html:
        `${escapeHtml(order.customer_name)} · ${order.quantity}x ${escapeHtml(order.product_title)}<br/>` +
        (booking
          ? `Provider: <b>${escapeHtml(po.store)}</b>`
          : `Collected from <b>${escapeHtml(po.store)}</b> and delivered to the customer.`) +
        (order.amount_paid
          ? `<br/>The order will close with the confirmed payment of <b>${money(order.currency, order.amount_paid)}</b>.`
          : ""),
      icon: "question",
      showCancelButton: true,
      confirmButtonText: booking ? "Job done" : "Delivered",
      confirmButtonColor: "#059669",
      cancelButtonColor: "#64748b",
    });
    if (confirm.isConfirmed)
      send(order.id, `/api/admin/purchase-orders/${po.id}/`, "PATCH", { status: "picked_up" });
  };

  const deleteOrder = async (order: AdminOrder) => {
    const pos = order.purchase_orders;
    const active = pos.filter((po) => ACTIVE_PO.includes(po.status));
    const paid = pos.filter((po) => po.payment_status === "paid");
    const details = [
      `<b>${escapeHtml(order.customer_name)}</b> · ${order.quantity}x ${escapeHtml(order.product_title)}`,
      "This permanently removes the order and cannot be undone.",
    ];
    if (pos.length > 0) {
      details.push(
        `Its ${pos.length} purchase order${pos.length > 1 ? "s" : ""} will be deleted too.`,
      );
    }
    if (active.length > 0) {
      details.push(
        `${active.map((po) => escapeHtml(po.store)).join(", ")} will be emailed that the order is cancelled.`,
      );
    }
    if (paid.length > 0) {
      details.push(
        `<span style="color:#dc2626;font-weight:700">A store already confirmed payment. Deleting removes that sale from the store's order history.</span>`,
      );
    }
    const confirm = await Swal.fire({
      title: "Delete this order?",
      html: details.join("<br/><br/>"),
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Delete",
      confirmButtonColor: "#dc2626",
      cancelButtonColor: "#64748b",
    });
    if (!confirm.isConfirmed) return;

    const data = await send(order.id, `/api/admin/orders/${order.id}/`, "DELETE");
    if (data) setOrders((prev) => prev.filter((o) => o.id !== order.id));
  };

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (filter !== "all" && o.status !== filter) return false;
      if (!term) return true;
      return (
        o.customer_name.toLowerCase().includes(term) ||
        o.customer_phone.toLowerCase().includes(term) ||
        o.product_title.toLowerCase().includes(term) ||
        o.purchase_orders.some(
          (po) =>
            po.store.toLowerCase().includes(term) || po.po_number.toLowerCase().includes(term),
        )
      );
    });
  }, [orders, search, filter]);

  const countOf = (key: (typeof FILTERS)[number]["key"]) =>
    key === "all" ? orders.length : orders.filter((o) => o.status === key).length;

  const stats = [
    {
      label: "Needs action",
      value: orders.filter((o) => ["new", "contacted", "confirmed"].includes(o.status)).length,
      icon: PhoneCall,
      iconStyle: "bg-amber-50 text-amber-600",
    },
    {
      label: "At stores",
      value: countOf("sourcing"),
      icon: StoreIcon,
      iconStyle: "bg-purple-50 text-purple-600",
    },
    {
      label: "On the way",
      value: countOf("picked_up"),
      icon: Truck,
      iconStyle: "bg-indigo-50 text-indigo-600",
    },
    {
      label: "Delivered · to close",
      value: countOf("delivered"),
      icon: Receipt,
      iconStyle: "bg-amber-50 text-amber-700",
    },
    {
      label: "Closed",
      value: countOf("closed"),
      icon: CheckCircle2,
      iconStyle: "bg-emerald-50 text-emerald-600",
    },
  ];

  /** What to do now, in plain words. */
  const nextStep = (order: AdminOrder) => {
    const step = currentStep(order);
    const booking = order.listing_type === "service";
    if (order.status === "cancelled") return "This order was cancelled.";
    switch (step) {
      case 0:
        return order.customer_payment
          ? `Check the ${order.customer_payment.provider_label} statement for ${order.customer_name}'s payment, then confirm the amount received.`
          : `Call ${order.customer_name} on ${order.customer_phone}, confirm the order and the amount they paid.`;
      case 1:
        return booking
          ? "Choose the provider who will do the job, at the price you agreed with them."
          : "Choose the store you are buying from, at the price you agreed with them.";
      case 2:
        return "Record how the store was paid for this older purchase.";
      case 3:
        return booking
          ? "Mark it done when the job is finished. The order then closes automatically."
          : "Collect the items from the store and deliver them to the customer. The order then closes automatically.";
      case 4:
        return booking
          ? "Mark it done when the job is finished. The order then closes automatically."
          : "Deliver to the customer. The order then closes automatically.";
      case 5:
        return "Record exactly what the customer paid to close the order.";
      default:
        return "Done. This order is complete.";
    }
  };

  /** The panel under the stepper: the form/buttons for the current step. */
  const renderStepPanel = (order: AdminOrder) => {
    const busy = busyId === order.id;
    const po = activePurchaseOrder(order);
    const step = currentStep(order);
    const booking = order.listing_type === "service";
    const footer = (
      <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-orange-100 pt-4 text-xs">
        {po && po.payment_status !== "paid" && (
          <>
            <button
              type="button"
              onClick={() => editPrice(order, po)}
              disabled={busy}
              className="font-bold text-primary hover:underline"
            >
              Change price paid to store
            </button>
            <span className="text-slate-300">·</span>
            <button
              type="button"
              onClick={() => cancelPurchaseOrder(order, po)}
              disabled={busy}
              className="font-bold text-amber-700 hover:underline"
            >
              Choose another store
            </button>
            <span className="text-slate-300">·</span>
          </>
        )}
        {!["delivered", "closed", "cancelled"].includes(order.status) && (
          <button
            type="button"
            onClick={() => cancelOrder(order)}
            disabled={busy}
            className="font-bold text-red-600 hover:underline"
          >
            Cancel order
          </button>
        )}
        {isAdmin && (
          <button
            type="button"
            onClick={() => deleteOrder(order)}
            disabled={busy}
            className="ml-auto inline-flex items-center gap-1 font-bold text-slate-400 hover:text-red-600"
          >
            <Trash2 className="size-3.5" /> Delete
          </button>
        )}
      </div>
    );

    if (order.status === "cancelled") return footer;

    const big = "h-11 px-5 text-sm font-bold";
    let body: React.ReactNode = null;
    if (step === 0) {
      body = (
        <ConfirmPaymentForm
          order={order}
          busy={busy}
          onCalled={() => setStatus(order, "contacted")}
          onConfirm={(amount) =>
            send(order.id, `/api/admin/orders/${order.id}/`, "PATCH", {
              status: "confirmed",
              amount_paid: amount,
            })
          }
        />
      );
    } else if (step === 1) {
      body = (
        <Button
          className={`${big} bg-gradient-to-r from-primary to-orange-600 text-white`}
          disabled={busy}
          onClick={() => setSourcingOrder(order)}
        >
          <StoreIcon className="size-4" /> {booking ? "Choose provider" : "Choose store & buy"}
        </Button>
      );
    } else if (step === 2 && po) {
      body = (
        <StorePaymentForm
          po={po}
          busy={busy}
          onSubmit={(payment) =>
            send(order.id, `/api/admin/purchase-orders/${po.id}/`, "PATCH", { payment })
          }
        />
      );
    } else if (step === 3 && po) {
      body = (
        <Button
          className={`${big} bg-emerald-600 text-white hover:bg-emerald-700`}
          disabled={busy}
          onClick={() => markPickedUp(order, po)}
        >
          <Truck className="size-4" />{" "}
          {booking ? "Job done" : `Picked up from ${po.store} & delivered`}
        </Button>
      );
    } else if (step === 4) {
      body = (
        <Button
          className={`${big} bg-emerald-600 text-white hover:bg-emerald-700`}
          disabled={busy}
          onClick={() => markDelivered(order)}
        >
          <Truck className="size-4" /> {booking ? "Job done" : "Delivered to customer"}
        </Button>
      );
    } else if (step === 5) {
      body = (
        <Button
          className={`${big} bg-emerald-600 text-white hover:bg-emerald-700`}
          disabled={busy}
          onClick={() => closeOrder(order)}
        >
          <Receipt className="size-4" /> Record payment & close
        </Button>
      );
    } else {
      body = (
        <p className="flex items-center gap-2 text-sm font-bold text-emerald-700">
          <CheckCircle2 className="size-5" /> Completed
          {order.amount_paid && ` · customer paid ${money(order.currency, order.amount_paid)}`}
        </p>
      );
    }
    return (
      <>
        {body}
        {footer}
      </>
    );
  };

  const processingOrder = orders.find((o) => o.id === processingId);

  if (processingOrder) {
    const order = processingOrder;
    const isBooking = order.listing_type === "service";
    return (
      <>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Button variant="outline" size="sm" onClick={() => setProcessingId(null)}>
              <ArrowLeft className="size-4" /> All orders
            </Button>
            <div>
              <h1 className="text-xl font-black text-slate-900 sm:text-2xl">
                Process {isBooking ? "booking" : "order"}
              </h1>
              <p className="text-xs text-slate-500">Placed {formatDate(order.created_at)}</p>
            </div>
          </div>
          <Badge className={`px-3 py-1 text-sm font-bold ${STATUS_BADGE[order.status]}`}>
            {STATUS_LABEL[order.status]}
          </Badge>
        </div>

        {/* Stepper: every step is done here by admin/staff */}
        <OrderStepper order={order} />
        <div className="mb-5 rounded-2xl border border-orange-200 bg-gradient-to-br from-orange-50 to-white p-4 sm:p-6">
          <p className="flex items-start gap-2 text-sm font-bold text-slate-900 sm:text-base">
            <Lightbulb className="mt-0.5 size-5 shrink-0 text-primary" /> {nextStep(order)}
          </p>
          <div className="mt-4">{renderStepPanel(order)}</div>
        </div>

        <div className="grid gap-4 xl:grid-cols-2">
          <DetailTable
            title={isBooking ? "Booking details" : "Order details"}
            rows={[
              [
                isBooking ? "Service" : "Product",
                <span className="flex items-center gap-3">
                  <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-lg bg-slate-100">
                    {order.product_image ? (
                      <img
                        src={order.product_image}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Package className="size-4 text-slate-300" />
                    )}
                  </span>
                  <span className="font-bold text-slate-900">{order.product_title}</span>
                </span>,
              ],
              ...(isBooking
                ? []
                : [["Quantity", String(order.quantity)] as [string, React.ReactNode]]),
              [
                "Unit price",
                order.price_on_request
                  ? "Price on request"
                  : money(order.currency, order.unit_price),
              ],
              ["Listed by", order.listed_store],
              ["Placed", formatDate(order.created_at)],
              [
                "Status",
                <Badge className={`font-bold ${STATUS_BADGE[order.status]}`}>
                  {STATUS_LABEL[order.status]}
                </Badge>,
              ],
              ...(order.handled_by
                ? [["Processed by", order.handled_by] as [string, React.ReactNode]]
                : []),
            ]}
          />

          <DetailTable
            title="Customer"
            rows={[
              ["Name", <span className="font-bold text-slate-900">{order.customer_name}</span>],
              [
                "Phone",
                <a
                  href={`tel:${order.customer_phone}`}
                  className="inline-flex items-center gap-1.5 font-bold text-primary hover:underline"
                >
                  <Phone className="size-3.5" /> {order.customer_phone}
                </a>,
              ],
              ["City", order.city || "—"],
              ["Directions", order.delivery_address || "—"],
              [
                "Location",
                order.delivery_latitude && order.delivery_longitude ? (
                  <a
                    href={googleMapsLink(order.delivery_latitude, order.delivery_longitude)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-bold text-sky-600 hover:underline"
                  >
                    <MapPin className="size-3.5" /> Open on map
                  </a>
                ) : (
                  "—"
                ),
              ],
              [
                "Distance",
                order.delivery_distance_km ? `${Number(order.delivery_distance_km)} km` : "—",
              ],
            ]}
          />

          <DetailTable
            title="Payment"
            rows={[
              [
                "Items",
                order.price_on_request ? "Price on request" : money(order.currency, order.total),
              ],
              ["Delivery fee", money(order.currency, order.delivery_fee)],
              [
                "Total to pay",
                <span className="font-black text-slate-900">
                  {money(order.currency, order.grand_total)}
                </span>,
              ],
              [
                "Paid to",
                order.customer_payment
                  ? `${order.customer_payment.provider_label} · ${order.customer_payment.account}`
                  : "Not paid ahead",
              ],
              [
                "Amount received",
                order.amount_paid ? (
                  <span className="font-black text-emerald-700">
                    {money(order.currency, order.amount_paid)} ✓
                  </span>
                ) : (
                  <span className="font-bold text-amber-600">Not confirmed yet</span>
                ),
              ],
              ["Paid to store", order.cost !== null ? money(order.currency, order.cost) : "—"],
              [
                "Margin",
                order.margin !== null ? (
                  <span
                    className={`font-black ${Number(order.margin) >= 0 ? "text-emerald-600" : "text-red-600"}`}
                  >
                    {money(order.currency, order.margin)}
                  </span>
                ) : (
                  "—"
                ),
              ],
            ]}
            footer={
              order.status !== "cancelled" && (
                <button
                  type="button"
                  onClick={() => setCustomerPrice(order)}
                  disabled={busyId === order.id}
                  className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline"
                >
                  <Pencil className="size-3" />
                  {order.status === "closed"
                    ? "Correct amount paid"
                    : order.price_on_request
                      ? "Set the customer's price"
                      : "Change the customer's price"}
                </button>
              )
            }
          />

          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <h2 className="border-b border-slate-200 bg-slate-50 px-4 py-3 text-xs font-black uppercase tracking-wider text-slate-500">
              {isBooking ? "Provider" : "Store"} purchases
            </h2>
            {order.purchase_orders.length === 0 ? (
              <p className="px-4 py-6 text-sm text-slate-500">
                Not {isBooking ? "booked" : "bought"} from a store yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-[11px] uppercase tracking-wider text-slate-400">
                      <th className="px-4 py-2.5">PO No.</th>
                      <th className="px-4 py-2.5">{isBooking ? "Provider" : "Store"}</th>
                      <th className="px-4 py-2.5 text-right">Amount</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5">Payment</th>
                    </tr>
                  </thead>
                  <tbody>
                    {order.purchase_orders.map((po, i) => {
                      const old = i > 0 || po.status === "rejected" || po.status === "cancelled";
                      return (
                        <tr
                          key={po.id}
                          className={`border-b border-slate-100 last:border-0 ${old ? "opacity-60" : ""}`}
                        >
                          <td className="px-4 py-3 font-mono text-xs font-bold text-slate-600">
                            {po.po_number}
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-bold text-slate-900">{po.store}</p>
                            {po.store_phone && (
                              <a
                                href={`tel:${po.store_phone}`}
                                className="text-xs font-bold text-primary hover:underline"
                              >
                                {po.store_phone}
                              </a>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right font-black text-slate-900">
                            {po.price_status === "awaiting_quote"
                              ? "Waiting"
                              : money(po.currency, po.total)}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold ${PO_BADGE[po.status]}`}
                            >
                              {PO_LABEL[po.status]}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            {po.payment_status === "paid" ? (
                              <span className="inline-flex rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                                Paid
                                {po.amount_received && ` ${money(po.currency, po.amount_received)}`}
                              </span>
                            ) : (
                              <span className="inline-flex rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-bold text-red-600">
                                Unpaid
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        <SourcingDialog
          order={sourcingOrder}
          onClose={() => setSourcingOrder(null)}
          onCreated={(updated) => {
            replaceOrder(updated);
            setSourcingOrder(null);
          }}
        />
      </>
    );
  }

  return (
    <>
      {/* Page Header */}
      <div className="mb-6">
        <h1 className="text-2xl font-black text-slate-900">Orders</h1>
        <p className="mt-1 text-sm text-slate-500">
          Customer orders come only to you. Confirm with the customer, buy the items from a store
          (the store only sees NasMo as the buyer), collect them and deliver.
        </p>
      </div>

      {/* Stats Grid */}
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 lg:gap-4">
        {stats.map((stat) => (
          <div
            key={stat.label}
            className="rounded-xl border border-slate-200 bg-white p-4 transition hover:shadow-lg sm:p-6"
          >
            <div
              className={`mb-4 flex size-11 items-center justify-center rounded-lg ${stat.iconStyle}`}
            >
              <stat.icon className="size-6" />
            </div>
            <div className="text-xl font-black text-slate-900 sm:text-2xl">
              {loading ? "..." : stat.value}
            </div>
            <div className="mt-1 text-xs text-slate-500 sm:text-sm">{stat.label}</div>
          </div>
        ))}
      </div>

      {/* Toolbar */}
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative w-full max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-5 text-slate-400" />
          <Input
            type="text"
            placeholder="Search customer, phone, product, store or PO..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-10"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <Button
              key={f.key}
              size="sm"
              variant={filter === f.key ? "default" : "outline"}
              onClick={() => setFilter(f.key)}
              className={filter === f.key ? "bg-gradient-to-r from-primary to-orange-600" : ""}
            >
              {f.label} ({countOf(f.key)})
            </Button>
          ))}
        </div>
      </div>

      {/* Orders Table */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
        {loading ? (
          <div className="py-16 text-center text-sm text-slate-500">Loading orders...</div>
        ) : filtered.length === 0 ? (
          <div className="py-16 text-center">
            <ClipboardList className="mx-auto size-10 text-slate-300" />
            <p className="mt-3 text-sm font-semibold text-slate-500">No orders found.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1100px] text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wider text-slate-400">
                  <th className="py-3 pr-3">S/N</th>
                  <th className="py-3 pr-3">Order</th>
                  <th className="py-3 pr-3">Customer</th>
                  <th className="py-3 pr-3">Customer pays</th>
                  <th className="py-3 pr-3">Store / Purchase</th>
                  <th className="py-3 pr-3">Margin</th>
                  <th className="py-3 pr-3">Status</th>
                  <th className="py-3 pr-3">Date</th>
                  <th className="py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((order, index) => {
                  const latestPo = order.purchase_orders[0];
                  const failedCount = order.purchase_orders.filter(
                    (po) => po.status === "rejected" || po.status === "cancelled",
                  ).length;
                  return (
                    <tr
                      key={order.id}
                      className="border-b border-slate-100 align-top last:border-0 hover:bg-slate-50/50"
                    >
                      <td className="py-3 pr-3 text-slate-400">{index + 1}</td>
                      <td className="py-3 pr-3">
                        <div className="flex items-center gap-3">
                          <div className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-slate-100">
                            {order.product_image ? (
                              <img
                                src={order.product_image}
                                alt={order.product_title}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <Package className="size-4 text-slate-300" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="max-w-[180px] truncate font-semibold text-slate-900">
                              {order.quantity}x {order.product_title}
                            </p>
                            <p className="max-w-[180px] truncate text-[11px] text-slate-400">
                              {order.listing_type === "service" && (
                                <span className="mr-1 rounded bg-purple-100 px-1.5 py-0.5 font-bold text-purple-700">
                                  Booking
                                </span>
                              )}
                              Listed by {order.listed_store}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 pr-3">
                        <p className="font-semibold text-slate-800">{order.customer_name}</p>
                        {isAdmin && order.handled_by && (
                          <p className="text-[11px] font-bold text-teal-700">
                            Processing: {order.handled_by}
                          </p>
                        )}
                        <a
                          href={`tel:${order.customer_phone}`}
                          className="mt-0.5 flex items-center gap-1 text-xs font-bold text-primary hover:underline"
                        >
                          <Phone className="size-3" /> {order.customer_phone}
                        </a>
                        <CustomerPaidNote order={order} compact />
                        {order.delivery_address && (
                          <p className="mt-0.5 flex max-w-[180px] items-center gap-1 truncate text-[11px] text-slate-500">
                            <MapPin className="size-3 shrink-0" /> {order.delivery_address}
                          </p>
                        )}
                        {order.delivery_latitude && order.delivery_longitude && (
                          <a
                            href={googleMapsLink(order.delivery_latitude, order.delivery_longitude)}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-0.5 flex items-center gap-1 text-[11px] font-bold text-sky-600 hover:underline"
                          >
                            <MapPin className="size-3 shrink-0" /> View on map
                            {order.delivery_distance_km && (
                              <span className="font-medium text-slate-400">
                                · {Number(order.delivery_distance_km)} km
                              </span>
                            )}
                          </a>
                        )}
                      </td>
                      <td className="whitespace-nowrap py-3 pr-3">
                        {order.status === "closed" && order.amount_paid ? (
                          <>
                            <span className="font-bold text-slate-900">
                              {money(order.currency, order.amount_paid)}
                            </span>
                            <p className="text-[10px] font-semibold text-emerald-600">
                              Paid · order closed
                            </p>
                            {Number(order.amount_paid) !== Number(order.total) && (
                              <p className="text-[10px] text-slate-400">
                                Agreed {money(order.currency, order.total)}
                              </p>
                            )}
                          </>
                        ) : order.price_on_request ? (
                          <span className="font-semibold text-amber-600">Price on request</span>
                        ) : (
                          <>
                            <span className="font-bold text-slate-900">
                              {money(order.currency, order.grand_total)}
                            </span>
                            {Number(order.delivery_fee) > 0 && (
                              <p className="text-[10px] text-slate-400">
                                incl. delivery {money(order.currency, order.delivery_fee)}
                              </p>
                            )}
                          </>
                        )}
                        {order.status === "delivered" && (
                          <p className="text-[10px] font-semibold text-amber-700">
                            Payment not recorded yet
                          </p>
                        )}
                        {order.status !== "cancelled" && (
                          <button
                            type="button"
                            onClick={() => setCustomerPrice(order)}
                            disabled={busyId === order.id}
                            className="mt-0.5 flex items-center gap-1 text-[11px] font-bold text-primary hover:underline"
                          >
                            <Pencil className="size-3" />
                            {order.status === "closed"
                              ? "Correct amount"
                              : order.price_on_request
                                ? "Set price"
                                : "Change"}
                          </button>
                        )}
                      </td>
                      <td className="py-3 pr-3">
                        {latestPo ? (
                          <div>
                            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                              Sent to
                            </p>
                            <p className="flex items-center gap-1.5 font-semibold text-slate-800">
                              <StoreIcon className="size-3.5 text-slate-400" />
                              <span className="max-w-[160px] truncate">{latestPo.store}</span>
                            </p>
                            {latestPo.store_id !== order.listed_store_id && (
                              <p className="text-[10px] font-semibold text-amber-600">
                                Not the store the customer chose
                              </p>
                            )}
                            {latestPo.store_phone && (
                              <a
                                href={`tel:${latestPo.store_phone}`}
                                className="flex items-center gap-1 text-[11px] font-bold text-primary hover:underline"
                              >
                                <Phone className="size-3" /> {latestPo.store_phone}
                              </a>
                            )}
                            <p className="font-mono text-[11px] text-slate-400">
                              {latestPo.po_number}
                              {latestPo.price_status !== "awaiting_quote" &&
                                ` · ${money(latestPo.currency, latestPo.total)}`}
                            </p>
                            {ACTIVE_PO.includes(latestPo.status) && (
                              <NegotiationBadge po={latestPo} />
                            )}
                            <span
                              className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${PO_BADGE[latestPo.status]}`}
                            >
                              {PO_LABEL[latestPo.status]}
                            </span>{" "}
                            {["accepted", "ready", "picked_up"].includes(latestPo.status) &&
                              (latestPo.payment_status === "paid" ? (
                                latestPo.amount_received &&
                                Number(latestPo.amount_received) !== Number(latestPo.total) ? (
                                  <span
                                    className="mt-1 inline-flex rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700"
                                    title={`Agreed ${money(latestPo.currency, latestPo.total)}`}
                                  >
                                    Received {money(latestPo.currency, latestPo.amount_received)} ≠
                                    agreed
                                  </span>
                                ) : (
                                  <span className="mt-1 inline-flex rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                                    Paid ✓
                                    {latestPo.amount_received &&
                                      ` ${money(latestPo.currency, latestPo.amount_received)}`}
                                  </span>
                                )
                              ) : (
                                <span
                                  className="mt-1 inline-flex rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-600"
                                  title="Record the payment to the store in Process"
                                >
                                  Store not paid yet
                                </span>
                              ))}
                            {latestPo.vendor_note && (
                              <p className="mt-0.5 max-w-[180px] truncate text-[11px] italic text-slate-500">
                                “{latestPo.vendor_note}”
                              </p>
                            )}
                            {failedCount > 0 &&
                              latestPo.status !== "rejected" &&
                              latestPo.status !== "cancelled" && (
                                <p className="mt-0.5 text-[10px] text-slate-400">
                                  {failedCount} earlier attempt{failedCount > 1 ? "s" : ""}
                                </p>
                              )}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">Not purchased yet</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap py-3 pr-3">
                        {order.margin !== null ? (
                          <span
                            className={`font-bold ${Number(order.margin) >= 0 ? "text-emerald-600" : "text-red-600"}`}
                          >
                            {money(order.currency, order.margin)}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-3 pr-3">
                        <Badge className={`font-medium ${STATUS_BADGE[order.status]}`}>
                          {STATUS_LABEL[order.status]}
                        </Badge>
                      </td>
                      <td className="whitespace-nowrap py-3 pr-3 text-xs text-slate-500">
                        {formatDate(order.created_at)}
                      </td>
                      <td className="py-3">
                        <div className="flex items-center justify-end gap-2">
                          <Button
                            size="sm"
                            className="bg-gradient-to-r from-primary to-orange-600 text-white"
                            onClick={() => {
                              setProcessingId(order.id);
                              window.scrollTo({ top: 0 });
                            }}
                          >
                            Process <ChevronRight className="size-4" />
                          </Button>
                          {isAdmin && (
                            <Button
                              variant="outline"
                              size="sm"
                              className="border-slate-200 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                              disabled={busyId === order.id}
                              onClick={() => deleteOrder(order)}
                              title="Delete order"
                            >
                              <Trash2 className="size-4" />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <SourcingDialog
        order={sourcingOrder}
        onClose={() => setSourcingOrder(null)}
        onCreated={(updated) => {
          replaceOrder(updated);
          setSourcingOrder(null);
        }}
      />
    </>
  );
}

function SourcingDialog({
  order,
  onClose,
  onCreated,
}: {
  order: AdminOrder | null;
  onClose: () => void;
  onCreated: (order: AdminOrder) => void;
}) {
  const [selected, setSelected] = useState<SourcingOption | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [unitPrice, setUnitPrice] = useState("");
  const [note, setNote] = useState("");
  const [askQuote, setAskQuote] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [storeQuery, setStoreQuery] = useState("");
  const [storeMatches, setStoreMatches] = useState<KnownStore[]>([]);
  const [storeSearching, setStoreSearching] = useState(false);
  const [unlistedPhone, setUnlistedPhone] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("");
  const isBooking = order?.listing_type === "service";

  useEffect(() => {
    if (!order) return;
    setStoreQuery("");
    setStoreMatches([]);
    setUnlistedPhone("");
    setPaymentMethod("");
    setSelected(null);
    setQuantity(order.quantity);
    setUnitPrice("");
    setNote("");
    setAskQuote(false);
  }, [order]);

  // Stores the admin types by name / phone / location ("I know this store").
  useEffect(() => {
    const term = storeQuery.trim();
    if (!order || !term) {
      setStoreMatches([]);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setStoreSearching(true);
      try {
        const response = await fetch(`/api/admin/stores/search/?q=${encodeURIComponent(term)}`, {
          credentials: "include",
          signal: controller.signal,
        });
        const data = await response.json().catch(() => ({}));
        setStoreMatches(response.ok ? data.stores || [] : []);
      } catch {
        // Aborted or offline - keep the last results.
      } finally {
        setStoreSearching(false);
      }
    }, 200);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [order, storeQuery]);

  /** Send the customer's product to a store the admin picked by name. */
  const chooseStore = (store: KnownStore) => {
    if (!order) return;
    choose({
      listing_id: "",
      title: order.product_title,
      image_url: order.product_image,
      store: store.name,
      store_id: store.id,
      region: "",
      store_location: store.location,
      store_phone: store.phone,
      store_owner: store.owner,
      price: order.price_on_request ? "0" : order.unit_price,
      currency: order.currency,
      stock_quantity: null,
      in_stock: true,
      is_original: store.id === order.listed_store_id,
      store_status: store.status,
    });
  };

  /** A store we know that is not on NasMo: just the name (and phone if typed). */
  const chooseUnlisted = () => {
    if (!order || !storeQuery.trim()) return;
    choose({
      listing_id: "",
      title: order.product_title,
      image_url: order.product_image,
      store: storeQuery.trim(),
      store_id: "",
      region: "",
      store_location: "",
      store_phone: "",
      store_owner: "",
      price: order.price_on_request ? "0" : order.unit_price,
      currency: order.currency,
      stock_quantity: null,
      in_stock: true,
      is_original: false,
      store_status: "unlisted",
    });
  };

  const choose = (option: SourcingOption) => {
    setSelected(option);
    const listed = Number(option.price);
    setUnitPrice(listed > 0 ? option.price : "");
    // Services without a listed price are usually quoted by the provider.
    setAskQuote(isBooking && !(listed > 0));
  };

  const cost = (Number(unitPrice) || 0) * quantity;
  const margin = order ? Number(order.total) - cost : 0;

  const submit = async () => {
    if (!order || !selected) return;
    let price = unitPrice;
    // A bare number in the note is almost certainly a price typed in the wrong box.
    const noteAsNumber = note.trim().replace(/,/g, "");
    if (
      !askQuote &&
      /^\d+(\.\d+)?$/.test(noteAsNumber) &&
      Number(noteAsNumber) !== Number(unitPrice)
    ) {
      const check = await Swal.fire({
        title: "Is this the negotiated price?",
        html: `Your internal note is <b>${Number(noteAsNumber).toLocaleString()}</b>, but the negotiated price is <b>${money(selected.currency, unitPrice || 0)}</b>.<br/>The store only sees the negotiated price.`,
        icon: "question",
        showDenyButton: true,
        showCancelButton: true,
        confirmButtonText: `Use ${Number(noteAsNumber).toLocaleString()} as the price`,
        denyButtonText: "Keep it as a note",
        confirmButtonColor: "#059669",
        denyButtonColor: "#64748b",
      });
      if (check.isDismissed) return;
      if (check.isConfirmed) {
        price = noteAsNumber;
        setUnitPrice(noteAsNumber);
      }
    }
    setSubmitting(true);
    try {
      const response = await fetch(`/api/admin/orders/${order.id}/purchase-orders/`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          // A store picked by name gets the customer's own product.
          ...(selected.listing_id
            ? { listing_id: selected.listing_id }
            : selected.store_id
              ? { store_id: selected.store_id }
              : { store_name: selected.store, store_phone: unlistedPhone.trim() }),
          quantity,
          admin_note: note,
          payment_method: paymentMethod,
          ...(askQuote ? { request_quote: true } : { unit_price: price }),
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        Swal.fire({ title: "Could not send", text: data.error || "Try again.", icon: "error" });
        return;
      }
      Swal.fire({
        title: isBooking ? "Provider booked" : "Purchase recorded",
        text: isBooking
          ? "Next: confirm the provider has started."
          : `Next: collect the items from ${selected.store}.`,
        icon: "success",
        timer: 2200,
        showConfirmButton: false,
      });
      onCreated(data.order);
    } catch {
      Swal.fire({ title: "Network error", text: "Please try again.", icon: "error" });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={!!order} onOpenChange={(open) => !open && !submitting && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {selected
              ? isBooking
                ? "Booking details"
                : "Purchase details"
              : isBooking
                ? "Choose the provider"
                : "Choose the store"}
          </DialogTitle>
          <DialogDescription>
            {order && (
              <>
                {order.quantity}x {order.product_title} · customer pays{" "}
                <b>
                  {order.price_on_request
                    ? "price not set yet"
                    : money(order.currency, order.total)}
                </b>
                . The store will only see NasMo as the buyer.
              </>
            )}
          </DialogDescription>
        </DialogHeader>

        {selected && order ? (
          <PurchaseDetails
            order={order}
            selected={selected}
            quantity={quantity}
            setQuantity={setQuantity}
            unitPrice={unitPrice}
            setUnitPrice={setUnitPrice}
            note={note}
            setNote={setNote}
            askQuote={askQuote}
            setAskQuote={setAskQuote}
            cost={cost}
            margin={margin}
            submitting={submitting}
            paymentMethod={paymentMethod}
            setPaymentMethod={setPaymentMethod}
            onBack={() => setSelected(null)}
            onSubmit={submit}
          />
        ) : (
          <>
            {/* Step 1: find the store by name, phone or location. */}
            <div className="relative">
              <StoreIcon className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-primary" />
              <Input
                autoFocus
                placeholder={`Type the ${isBooking ? "provider" : "store"} name, phone or location...`}
                value={storeQuery}
                onChange={(e) => setStoreQuery(e.target.value)}
                className="h-11 pl-9"
              />
            </div>

            {storeQuery.trim() && !storeSearching && (
              <div className="rounded-xl border border-dashed border-primary/50 bg-orange-50/40 p-3">
                <p className="text-sm font-bold text-slate-800">
                  Not on NasMo? Buy from "{storeQuery.trim()}" by name
                </p>
                <div className="mt-2 flex gap-2">
                  <Input
                    placeholder="Store phone (optional)"
                    value={unlistedPhone}
                    onChange={(e) => setUnlistedPhone(e.target.value)}
                    className="h-10"
                  />
                  <Button type="button" onClick={chooseUnlisted} className="h-10 shrink-0">
                    Use this store
                  </Button>
                </div>
              </div>
            )}

            <div className="max-h-[340px] space-y-2 overflow-y-auto pr-1">
              {!storeQuery.trim() ? (
                <p className="py-8 text-center text-sm text-slate-500">
                  Start typing to find the {isBooking ? "provider" : "store"}.
                </p>
              ) : storeSearching && storeMatches.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-500">Searching...</p>
              ) : storeMatches.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-500">
                  No {isBooking ? "provider" : "store"} matches "{storeQuery.trim()}".
                </p>
              ) : (
                storeMatches.map((store) => (
                  <button
                    key={store.id}
                    type="button"
                    onClick={() => chooseStore(store)}
                    className="group flex w-full items-center gap-3 rounded-xl border border-slate-200 p-3 text-left transition hover:border-primary hover:bg-orange-50/50"
                  >
                    <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-primary to-orange-600 text-white">
                      <StoreIcon className="size-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-base font-black text-slate-900">
                        {store.name}
                      </span>
                      <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm">
                        {store.phone && (
                          <span className="inline-flex items-center gap-1 font-bold text-primary">
                            <Phone className="size-3.5" /> {store.phone}
                          </span>
                        )}
                        {store.location && (
                          <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                            <MapPin className="size-3" /> {store.location}
                          </span>
                        )}
                      </span>
                      {store.owner && (
                        <span className="block text-xs text-slate-400">{store.owner}</span>
                      )}
                    </span>
                    <span className="flex flex-col items-end gap-1">
                      {order && store.id === order.listed_store_id && (
                        <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-blue-700">
                          Customer's choice
                        </span>
                      )}
                      {store.status === "pending" && (
                        <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-700">
                          Not approved
                        </span>
                      )}
                    </span>
                    <ChevronRight className="size-5 shrink-0 text-slate-300 transition group-hover:text-primary" />
                  </button>
                ))
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function PurchaseDetails({
  order,
  selected,
  quantity,
  setQuantity,
  unitPrice,
  setUnitPrice,
  note,
  setNote,
  askQuote,
  setAskQuote,
  cost,
  margin,
  submitting,
  paymentMethod,
  setPaymentMethod,
  onBack,
  onSubmit,
}: {
  paymentMethod: string;
  setPaymentMethod: (value: string) => void;
  order: AdminOrder;
  selected: SourcingOption;
  quantity: number;
  setQuantity: (value: number) => void;
  unitPrice: string;
  setUnitPrice: (value: string) => void;
  note: string;
  setNote: (value: string) => void;
  askQuote: boolean;
  setAskQuote: (value: boolean) => void;
  cost: number;
  margin: number;
  submitting: boolean;
  onBack: () => void;
  onSubmit: () => void;
}) {
  const isBooking = order.listing_type === "service";
  const listed = Number(selected.price);
  return (
    <div className="space-y-4">
      {/* Chosen store product */}
      <div className="flex items-center gap-3 rounded-xl border border-primary/30 bg-orange-50/60 p-3">
        <div className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white">
          {selected.image_url ? (
            <img src={selected.image_url} alt="" className="h-full w-full object-cover" />
          ) : (
            <Package className="size-5 text-slate-300" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-base font-black text-slate-900">
            <StoreIcon className="size-4 shrink-0 text-primary" />
            <span className="truncate">{selected.store}</span>
          </p>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
            {selected.store_phone && (
              <a
                href={`tel:${selected.store_phone}`}
                className="inline-flex items-center gap-1 font-bold text-primary hover:underline"
              >
                <Phone className="size-3" /> {selected.store_phone}
              </a>
            )}
            {selected.store_owner && <span className="text-slate-500">{selected.store_owner}</span>}
            {(selected.store_location || selected.region) && (
              <span className="inline-flex items-center gap-1 text-slate-500">
                <MapPin className="size-3" /> {selected.store_location || selected.region}
              </span>
            )}
          </div>
          <p className="mt-0.5 truncate text-xs text-slate-500">{selected.title}</p>
        </div>
        <p className="whitespace-nowrap text-sm font-black text-slate-900">
          {listed > 0 ? money(selected.currency, selected.price) : "Price on request"}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label className="text-xs font-bold text-slate-600">
          Quantity
          <Input
            type="number"
            min={1}
            max={999}
            value={quantity}
            onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))}
            className="mt-1"
            autoFocus
          />
        </label>
        {
          <label className="text-xs font-bold text-slate-600">
            Price per unit we pay ({selected.currency})
            <Input
              type="number"
              min={0}
              value={unitPrice}
              onChange={(e) => setUnitPrice(e.target.value)}
              className="mt-1 border-emerald-300 font-bold focus-visible:ring-emerald-500"
            />
            <span className="mt-1 block font-normal text-slate-400">
              {listed > 0
                ? `Store's listed price: ${money(selected.currency, selected.price)}. `
                : "The store has no listed price. "}
              Enter the price you agreed with the store.
            </span>
          </label>
        }
      </div>
      <div>
        <p className="text-xs font-bold text-slate-600">
          How did you pay the {isBooking ? "provider" : "store"}?
        </p>
        <div className="mt-1.5 flex flex-wrap gap-2">
          {STORE_PAYMENT_METHODS.map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setPaymentMethod(value)}
              className={`rounded-full border px-3 py-1.5 text-xs font-bold transition ${paymentMethod === value ? "border-primary bg-primary text-white" : "border-slate-200 bg-white text-slate-700 hover:border-primary"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <label className="block text-xs font-bold text-slate-600">
        Internal note (only you see this)
        <Input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="e.g. agreed by phone with the owner"
          className="mt-1"
        />
      </label>

      {!askQuote && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-4 py-3 text-sm">
          <span className="text-slate-600">
            Paid to store <b className="text-slate-900">{money(selected.currency, cost)}</b>
          </span>
          {order.price_on_request ? (
            <span className="text-amber-600">Set the customer's price to see your margin</span>
          ) : (
            <span className={margin >= 0 ? "text-emerald-700" : "text-red-600"}>
              Margin <b>{money(order.currency, margin)}</b>
            </span>
          )}
        </div>
      )}

      <div className="flex gap-3">
        <Button variant="outline" onClick={onBack} disabled={submitting} className="h-11">
          <ArrowLeft className="size-4" /> Back
        </Button>
        <Button
          onClick={onSubmit}
          disabled={submitting || !paymentMethod || (!askQuote && !(Number(unitPrice) > 0))}
          className="h-11 flex-1 bg-gradient-to-r from-primary to-orange-600 font-bold text-white"
        >
          <ShoppingCart className="size-4" />
          {submitting ? "Saving..." : `${isBooking ? "Book & pay" : "Buy & pay"} ${selected.store}`}
        </Button>
      </div>
    </div>
  );
}

const STEPS = [
  "Confirm payment",
  "Store",
  "Pay store",
  "Pick up & deliver",
  "Deliver",
  "Closed",
] as const;
/** Pay store happens inside the Store step, and pick-up + delivery are one step. */
const SHOWN_STEPS = [0, 1, 3, 5];

/** Index of the step to do now (6 = all done). */
function currentStep(order: AdminOrder) {
  const po = activePurchaseOrder(order);
  switch (order.status) {
    case "new":
    case "contacted":
      return 0;
    case "confirmed":
      return 1;
    case "sourcing":
      if (!po) return 1;
      return po.payment_status === "paid" ? 3 : 2;
    case "picked_up":
      return 4;
    case "delivered":
      return 5;
    case "closed":
      return 6;
    default:
      return 0;
  }
}

/** Confirm → Store → Payment → Pick up → Deliver → Close. */
function OrderStepper({ order }: { order: AdminOrder }) {
  const rawStep = currentStep(order);
  const cancelled = order.status === "cancelled";
  const booking = order.listing_type === "service";
  const allLabels = booking
    ? ["Confirm payment", "Provider", "Pay provider", "Job done", "Job done", "Closed"]
    : [...STEPS];
  const labels = SHOWN_STEPS.map((i) => allLabels[i] as string);
  // Position in the shown steps; an older unpaid purchase stays on "Store".
  const step =
    rawStep >= 6
      ? labels.length
      : rawStep === 4
        ? SHOWN_STEPS.indexOf(3)
        : SHOWN_STEPS.findIndex((i) => i >= rawStep);
  return (
    <div className="mb-4 overflow-x-auto rounded-2xl border border-slate-200 bg-white px-4 py-5 sm:px-6">
      <ol className="flex min-w-[560px] items-start">
        {labels.map((label, i) => {
          const done = !cancelled && i < step;
          const active = !cancelled && i === step;
          return (
            <li key={label} className="flex flex-1 items-start last:flex-none">
              <div className="flex w-20 flex-col items-center text-center">
                <span
                  className={`grid size-10 place-items-center rounded-full border-2 text-sm font-black transition ${
                    done
                      ? "border-emerald-500 bg-emerald-500 text-white"
                      : active
                        ? "border-primary bg-primary text-white shadow-lg shadow-primary/30 ring-4 ring-primary/15"
                        : cancelled
                          ? "border-slate-200 bg-slate-100 text-slate-300"
                          : "border-slate-200 bg-white text-slate-400"
                  }`}
                >
                  {done ? <CheckCircle2 className="size-5" /> : i + 1}
                </span>
                <span
                  className={`mt-2 text-xs font-bold ${
                    active ? "text-primary" : done ? "text-emerald-700" : "text-slate-400"
                  }`}
                >
                  {label}
                </span>
              </div>
              {i < labels.length - 1 && (
                <span
                  className={`mt-5 h-1 flex-1 rounded-full ${done ? "bg-emerald-500" : "bg-slate-200"}`}
                />
              )}
            </li>
          );
        })}
      </ol>
      {cancelled && (
        <p className="mt-4 text-center text-sm font-bold text-red-600">This order was cancelled.</p>
      )}
    </div>
  );
}

/** A formal two-column table of label / value rows. */
function DetailTable({
  title,
  rows,
  footer,
}: {
  title: string;
  rows: [string, React.ReactNode][];
  footer?: React.ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <h2 className="border-b border-slate-200 bg-slate-50 px-4 py-3 text-xs font-black uppercase tracking-wider text-slate-500">
        {title}
      </h2>
      <table className="w-full text-sm">
        <tbody>
          {rows.map(([label, value]) => (
            <tr key={label} className="border-b border-slate-100 last:border-0">
              <th className="w-40 px-4 py-2.5 text-left align-top text-xs font-bold uppercase tracking-wide text-slate-400">
                {label}
              </th>
              <td className="px-4 py-2.5 text-slate-700">{value}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {footer && <div className="border-t border-slate-100 px-4 py-3">{footer}</div>}
    </section>
  );
}

/** Step 1: check the customer's payment and record the amount received. */
function ConfirmPaymentForm({
  order,
  busy,
  onCalled,
  onConfirm,
}: {
  order: AdminOrder;
  busy: boolean;
  onCalled: () => void;
  onConfirm: (amount: string) => void;
}) {
  const expected = Number(order.grand_total) > 0 ? String(Number(order.grand_total)) : "";
  const [amount, setAmount] = useState(expected);
  const paid = order.customer_payment;
  const differs = amount !== "" && expected !== "" && Number(amount) !== Number(expected);
  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-sm">
          <tbody>
            <tr className="border-b border-slate-100">
              <th className="w-44 bg-slate-50 px-4 py-2.5 text-left text-xs font-bold uppercase tracking-wide text-slate-500">
                Customer
              </th>
              <td className="px-4 py-2.5 font-bold text-slate-900">
                {order.customer_name} ·{" "}
                <a href={`tel:${order.customer_phone}`} className="text-primary hover:underline">
                  {order.customer_phone}
                </a>
              </td>
            </tr>
            <tr className="border-b border-slate-100">
              <th className="bg-slate-50 px-4 py-2.5 text-left text-xs font-bold uppercase tracking-wide text-slate-500">
                Paid to
              </th>
              <td className="px-4 py-2.5 text-slate-800">
                {paid ? (
                  <>
                    <span className="font-bold">{paid.provider_label}</span> · {paid.account}
                  </>
                ) : (
                  <span className="font-bold text-amber-600">
                    Customer did not pay ahead - call to confirm
                  </span>
                )}
              </td>
            </tr>
            <tr className="border-b border-slate-100">
              <th className="bg-slate-50 px-4 py-2.5 text-left text-xs font-bold uppercase tracking-wide text-slate-500">
                Paid at
              </th>
              <td className="px-4 py-2.5 text-slate-800">
                {paid?.paid_at ? formatDate(paid.paid_at) : "—"}
              </td>
            </tr>
            <tr>
              <th className="bg-slate-50 px-4 py-2.5 text-left text-xs font-bold uppercase tracking-wide text-slate-500">
                Expected
              </th>
              <td className="px-4 py-2.5 font-black text-slate-900">
                {expected ? money(order.currency, expected) : "Price on request"}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-[220px] flex-1">
          <span className="text-xs font-bold uppercase tracking-wide text-slate-500">
            Amount received ({order.currency})
          </span>
          <Input
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))}
            placeholder="e.g. 25000"
            className="mt-1.5 h-11 text-base font-black"
          />
        </label>
        {order.status === "new" && (
          <Button
            variant="outline"
            className="h-11 px-5 text-sm font-bold"
            disabled={busy}
            onClick={onCalled}
          >
            <PhoneCall className="size-4" /> Called, waiting
          </Button>
        )}
        <Button
          className="h-11 bg-gradient-to-r from-primary to-orange-600 px-5 text-sm font-bold text-white"
          disabled={busy || !(Number(amount) > 0)}
          onClick={() => onConfirm(amount)}
        >
          <CheckCircle2 className="size-4" /> Confirm payment
        </Button>
      </div>
      {differs && (
        <p className="text-xs font-bold text-amber-600">
          The amount is different from the expected {money(order.currency, expected)}. Check before
          confirming.
        </p>
      )}
    </div>
  );
}

const STORE_PAYMENT_METHODS = [
  ["mpesa", "M-Pesa"],
  ["tigo_pesa", "Mixx by Yas (Tigo Pesa)"],
  ["airtel_money", "Airtel Money"],
  ["halopesa", "HaloPesa"],
  ["cash", "Cash"],
  ["bank", "Bank transfer"],
  ["other", "Other"],
] as const;

/** Record paying the store: amount, how, and the receipt/transaction number. */
function StorePaymentForm({
  po,
  busy,
  onSubmit,
}: {
  po: PurchaseOrder;
  busy: boolean;
  onSubmit: (payment: { amount: string; method: string; reference: string }) => void;
}) {
  const [amount, setAmount] = useState(po.total);
  const [method, setMethod] = useState("mpesa");
  const [reference, setReference] = useState("");
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl bg-white px-4 py-3 text-sm ring-1 ring-orange-100">
        <span className="flex items-center gap-1.5 font-black text-navy">
          <StoreIcon className="size-4 text-primary" /> {po.store}
        </span>
        {po.store_phone && (
          <a href={`tel:${po.store_phone}`} className="font-bold text-primary hover:underline">
            {po.store_phone}
          </a>
        )}
        <span className="text-slate-500">
          {po.quantity}x · agreed {money(po.currency, po.total)}
        </span>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-xs font-bold text-slate-600">
          Amount paid ({po.currency})
          <Input
            type="number"
            min={0}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="mt-1 bg-white font-bold"
          />
        </label>
        <label className="text-xs font-bold text-slate-600">
          Paid with
          <select
            value={method}
            onChange={(e) => setMethod(e.target.value)}
            className="mt-1 h-10 w-full rounded-md border border-input bg-white px-3 text-sm font-semibold"
          >
            {STORE_PAYMENT_METHODS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-bold text-slate-600">
          Transaction / receipt no. (optional)
          <Input
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            placeholder="e.g. QJ12AB34CD"
            className="mt-1 bg-white"
          />
        </label>
      </div>
      <Button
        className="h-11 bg-gradient-to-r from-primary to-orange-600 px-5 text-sm font-bold text-white"
        disabled={busy || !(Number(amount) > 0)}
        onClick={() => onSubmit({ amount, method, reference })}
      >
        <CheckCircle2 className="size-4" /> Store paid — record payment
      </Button>
    </div>
  );
}
