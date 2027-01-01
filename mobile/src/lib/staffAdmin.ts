import { API_URL, ApiError } from "@/lib/api";
import { SessionExpired } from "@/lib/staff";

/**
 * The same order, store and product actions staff have on the website,
 * called with the staff app's sign-in token.
 */

export type PurchaseOrder = {
  id: string;
  po_number: string;
  store: string;
  store_phone: string;
  total: string;
  currency: string;
  status: string;
  payment_status: "unpaid" | "paid";
  amount_received: string | null;
};

export type ProcessOrder = {
  id: string;
  status: string;
  listing_type: "product" | "service";
  product_title: string;
  quantity: number;
  unit_price: string;
  total: string;
  grand_total: string;
  currency: string;
  amount_paid: string | null;
  price_on_request: boolean;
  purchase_orders: PurchaseOrder[];
  customer_payment: { provider_label: string; account: string; paid_at: string | null } | null;
};

export type KnownStore = { id: string; name: string; phone: string; location: string; status: string };

export type AdminStore = {
  id: string;
  name: string;
  status: string;
  location_name: string;
  category: string;
  owner: { name: string; phone_number: string } | null;
  listing_types?: { total: number };
};

export type AdminProduct = {
  id: string;
  title: string;
  price: string;
  currency: string;
  is_active: boolean;
  image_url: string;
  category: string;
  store: string;
  store_id: string;
  listing_type: "product" | "service";
};

export const STORE_PAYMENT_METHODS = [
  ["mpesa", "M-Pesa"],
  ["tigo_pesa", "Mixx by Yas"],
  ["airtel_money", "Airtel Money"],
  ["halopesa", "HaloPesa"],
  ["cash", "Cash"],
  ["bank", "Bank"],
  ["other", "Other"],
] as const;

async function call<T>(token: string, path: string, method = "GET", body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : null,
    });
  } catch {
    throw new ApiError("network");
  }
  const data = await response.json().catch(() => null);
  if (response.status === 401) throw new SessionExpired();
  if (!response.ok) throw new ApiError(data?.error || `HTTP ${response.status}`);
  return data as T;
}

/** Active purchase from a store, if any. */
export function activePurchase(order: ProcessOrder) {
  return order.purchase_orders.find((po) => ["sent", "accepted", "ready"].includes(po.status)) ?? null;
}

export async function fetchProcessOrder(token: string, id: string) {
  const data = await call<{ orders: ProcessOrder[] }>(token, "/api/admin/orders/");
  return data.orders.find((o) => o.id === id) ?? null;
}

export const patchOrder = (token: string, id: string, body: Record<string, unknown>) =>
  call<{ order: ProcessOrder }>(token, `/api/admin/orders/${id}/`, "PATCH", body).then((d) => d.order);

export const buyFromStore = (token: string, id: string, body: Record<string, unknown>) =>
  call<{ order: ProcessOrder }>(token, `/api/admin/orders/${id}/purchase-orders/`, "POST", body).then(
    (d) => d.order,
  );

export const patchPurchase = (token: string, poId: string, body: Record<string, unknown>) =>
  call<{ order: ProcessOrder }>(token, `/api/admin/purchase-orders/${poId}/`, "PATCH", body).then(
    (d) => d.order,
  );

export const searchStores = (token: string, q: string) =>
  call<{ stores: KnownStore[] }>(token, `/api/admin/stores/search/?q=${encodeURIComponent(q)}`).then(
    (d) => d.stores,
  );

export const fetchStores = (token: string) =>
  call<{ stores: AdminStore[] }>(token, "/api/admin/stores/").then((d) => d.stores);

export const setStoreStatus = (token: string, id: string, status: "approved" | "suspended") =>
  call<{ store: AdminStore }>(token, `/api/admin/stores/${id}/`, "PATCH", { status }).then((d) => d.store);

export const fetchProducts = (token: string) =>
  call<{ products: AdminProduct[] }>(token, "/api/admin/products/").then((d) => d.products);

export const setProductActive = (token: string, id: string, is_active: boolean) =>
  call<{ product: AdminProduct }>(token, `/api/admin/products/${id}/`, "PATCH", { is_active }).then(
    (d) => d.product,
  );
