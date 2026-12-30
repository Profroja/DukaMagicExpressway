import { Link } from "@tanstack/react-router";
import { BellRing, ChevronRight, Package, Phone } from "lucide-react";
import { useEffect, useRef, useState } from "react";

/** Orders still waiting for NasMo staff to process them. */
const WAITING = ["new", "contacted", "confirmed", "sourcing", "picked_up"] as const;
const LABELS: Record<string, { label: string; style: string }> = {
  new: { label: "New", style: "bg-red-100 text-red-700" },
  contacted: { label: "Contacted", style: "bg-amber-100 text-amber-700" },
  confirmed: { label: "Confirmed", style: "bg-blue-100 text-blue-700" },
  sourcing: { label: "Buying from store", style: "bg-purple-100 text-purple-700" },
  picked_up: { label: "On the way", style: "bg-emerald-100 text-emerald-700" },
};
const REFRESH_MS = 15000;

type Incoming = {
  id: string;
  product_title: string;
  product_image: string;
  quantity: number;
  customer_name: string;
  customer_phone: string;
  city: string;
  grand_total: string;
  currency: string;
  status: string;
  created_at: string | null;
};

function beep() {
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.25, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.6);
  } catch {
    // Browser blocked sound until the page is clicked.
  }
}

function ago(iso: string | null) {
  if (!iso) return "";
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  return hours < 24 ? `${hours} h ago` : new Date(iso).toLocaleDateString();
}

/** Always-on list of incoming orders; refreshes itself and beeps on new ones. */
export function IncomingOrders() {
  const [orders, setOrders] = useState<Incoming[] | null>(null);
  const seen = useRef<Set<string> | null>(null);

  useEffect(() => {
    let stopped = false;
    const load = () =>
      fetch("/api/admin/orders/", { credentials: "include" })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (stopped || !data) return;
          const waiting: Incoming[] = (data.orders || []).filter((o: Incoming) =>
            (WAITING as readonly string[]).includes(o.status),
          );
          const newIds = waiting.filter((o) => o.status === "new").map((o) => o.id);
          if (seen.current && newIds.some((id) => !seen.current?.has(id))) beep();
          seen.current = new Set(newIds);
          setOrders(waiting);
        })
        .catch(() => {});
    load();
    const timer = window.setInterval(load, REFRESH_MS);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, []);

  const newCount = orders?.filter((o) => o.status === "new").length ?? 0;

  return (
    <div className="mb-6 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-black text-slate-900">
          <span className="relative grid size-9 place-items-center rounded-xl bg-orange-50 text-primary">
            <BellRing className="size-5" />
            {newCount > 0 && (
              <span className="absolute -right-1 -top-1 grid size-5 place-items-center rounded-full bg-red-600 text-[10px] font-black text-white">
                {newCount}
              </span>
            )}
          </span>
          Incoming orders
          <span className="text-xs font-semibold text-slate-400">· updates every 15s</span>
        </h2>
        <Link
          to="/admin/orders"
          className="inline-flex items-center gap-1 rounded-full bg-primary px-4 py-2 text-xs font-black text-white hover:opacity-90"
        >
          Process orders <ChevronRight className="size-4" />
        </Link>
      </div>

      {orders === null ? (
        <p className="py-8 text-center text-sm text-slate-500">Loading orders...</p>
      ) : orders.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-500">
          No orders waiting. New ones appear here automatically.
        </p>
      ) : (
        <div className="max-h-[420px] divide-y divide-slate-100 overflow-y-auto">
          {orders.map((o) => {
            const badge = LABELS[o.status] ?? {
              label: o.status,
              style: "bg-slate-100 text-slate-600",
            };
            return (
              <Link
                key={o.id}
                to="/admin/orders"
                className={`flex items-center gap-3 py-3 transition hover:bg-orange-50/40 ${o.status === "new" ? "bg-red-50/40" : ""}`}
              >
                <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-lg bg-slate-100">
                  {o.product_image ? (
                    <img src={o.product_image} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <Package className="size-5 text-slate-300" />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-black text-slate-900">
                    {o.quantity}x {o.product_title}
                  </span>
                  <span className="flex flex-wrap items-center gap-x-3 text-xs text-slate-500">
                    <span className="font-semibold text-slate-700">{o.customer_name}</span>
                    <span className="inline-flex items-center gap-1">
                      <Phone className="size-3" /> {o.customer_phone}
                    </span>
                    {o.city && <span>{o.city}</span>}
                    <span>{ago(o.created_at)}</span>
                  </span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1">
                  <span className="text-sm font-black text-slate-900">
                    {o.currency} {Number(o.grand_total).toLocaleString()}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-black ${badge.style}`}
                  >
                    {badge.label}
                  </span>
                </span>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
