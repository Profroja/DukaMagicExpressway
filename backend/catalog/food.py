"""Public Food & Drinks section: restaurants and their menus.

A restaurant is any store with food or drink listings customers can order
now; its menu is those listings. Ordering and payment use the normal order
flow, so a dish is ordered exactly like any other product.
"""
from django.db.models import Q
from django.http import JsonResponse

from .models import ListingType
from .views import _public_listing_to_dict, purchasable_listings

# Listing categories that belong in the food section, and the menu section
# each one is shown under.
FOOD_SECTIONS = {
    "food & drinks": "food",
    "meat, fish & poultry": "food",
    "bakery & snacks": "snacks",
    "beverages": "drinks",
}


def _food_listings():
    names = list(FOOD_SECTIONS)
    query = Q()
    for name in names:
        query |= Q(category__name__iexact=name) | Q(category__parent__name__iexact=name)
    return (
        purchasable_listings()
        .filter(query, listing_type=ListingType.PRODUCT)
        .select_related("store", "store__region", "category", "category__parent")
        .prefetch_related("images")
    )


def _section_for(item):
    for pc in (item.category, item.category.parent if item.category else None):
        if pc is not None and pc.name.lower() in FOOD_SECTIONS:
            return FOOD_SECTIONS[pc.name.lower()]
    return "food"


def _dish(item):
    return {**_public_listing_to_dict(item, "product"), "section": _section_for(item), "store_id": str(item.store_id)}


def _restaurant(store, dishes):
    images = [d["image_url"] for d in dishes if d.get("image_url")]
    prices = [float(d["price"]) for d in dishes]
    return {
        "id": str(store.pk),
        "name": store.name,
        "description": store.description,
        "logo_url": store.logo_url,
        "banner_url": store.banner_url or (images[0] if images else ""),
        "location": store.location_name or (store.region.name if store.region_id else ""),
        "rating": float(store.rating_avg or 0),
        "rating_count": store.rating_count,
        "item_count": len(dishes),
        "min_price": min(prices) if prices else None,
        "has_drinks": any(d["section"] == "drinks" for d in dishes),
        "images": images[:4],
    }


def public_food_view(request):
    """GET /api/food/ - every restaurant with its menu, newest dishes first."""
    if request.method != "GET":
        return JsonResponse({"error": "Method not allowed"}, status=405)
    by_store = {}
    stores = {}
    for item in _food_listings().order_by("-created_at")[:500]:
        by_store.setdefault(item.store_id, []).append(_dish(item))
        stores[item.store_id] = item.store
    restaurants = [_restaurant(stores[sid], dishes) for sid, dishes in by_store.items()]
    restaurants.sort(key=lambda r: (-r["rating"], -r["item_count"], r["name"].lower()))
    dishes = [d for ds in by_store.values() for d in ds]
    return JsonResponse({"restaurants": restaurants, "dishes": dishes[:120]})


def public_restaurant_view(request, store_id):
    """GET /api/food/<store_id>/ - one restaurant and its full menu."""
    if request.method != "GET":
        return JsonResponse({"error": "Method not allowed"}, status=405)
    dishes = [_dish(item) for item in _food_listings().filter(store_id=store_id).order_by("title")]
    if not dishes:
        return JsonResponse({"error": "Restaurant not found"}, status=404)
    store = _food_listings().filter(store_id=store_id).first().store
    return JsonResponse({"restaurant": _restaurant(store, dishes), "menu": dishes})
