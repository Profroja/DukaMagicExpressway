import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { Button } from "@/components/ui";
import { Colors, Radius } from "@/constants/theme";
import { formatMoney } from "@/lib/catalog";
import { useLanguage } from "@/lib/i18n";
import {
  STORE_PAYMENT_METHODS,
  activePurchase,
  buyFromStore,
  fetchProcessOrder,
  patchOrder,
  patchPurchase,
  searchStores,
  type KnownStore,
  type ProcessOrder,
} from "@/lib/staffAdmin";

const EN = {
  process: "Process order",
  steps: ["Confirm payment", "Store", "Pick up & deliver", "Closed"],
  amountReceived: "Amount received",
  expected: "Expected",
  paidTo: "Paid to",
  notPaidAhead: "Did not pay ahead - call to confirm",
  confirmPayment: "Confirm payment",
  calledWaiting: "Called, waiting",
  findStore: "Type the store name, phone or area...",
  useName: "Not on NasMo? Use this name",
  storePhone: "Store phone (optional)",
  quantity: "Quantity",
  pricePerUnit: "Price per unit we paid",
  howPaid: "How did you pay the store?",
  buyPay: "Buy & pay",
  change: "Change store",
  pickedDelivered: "Picked up & delivered",
  jobDone: "Job done",
  closedText: "Completed · closed, no more changes",
  cancelledText: "This order was cancelled.",
  cancel: "Cancel order",
  cancelAsk: "Cancel this order?",
  deliverAsk: "Picked up from the store and delivered to the customer? The order will close.",
  yes: "Yes",
  no: "No",
  failed: "Update failed",
  oldPurchase: "This older purchase is not paid yet. Record the store payment on the website.",
};
const SW: typeof EN = {
  process: "Shughulikia oda",
  steps: ["Thibitisha malipo", "Duka", "Chukua na peleka", "Imefungwa"],
  amountReceived: "Kiasi kilichopokelewa",
  expected: "Kinachotarajiwa",
  paidTo: "Amelipa kwa",
  notPaidAhead: "Hajalipa mapema - mpigie kuthibitisha",
  confirmPayment: "Thibitisha malipo",
  calledWaiting: "Nimepiga, nasubiri",
  findStore: "Andika jina la duka, simu au eneo...",
  useName: "Haliko NasMo? Tumia jina hili",
  storePhone: "Simu ya duka (hiari)",
  quantity: "Idadi",
  pricePerUnit: "Bei kwa kimoja tuliyolipa",
  howPaid: "Umelipaje duka?",
  buyPay: "Nunua na lipa",
  change: "Badilisha duka",
  pickedDelivered: "Imechukuliwa na kufikishwa",
  jobDone: "Kazi imekamilika",
  closedText: "Imekamilika · imefungwa, haibadilishwi tena",
  cancelledText: "Oda hii imeghairiwa.",
  cancel: "Ghairi oda",
  cancelAsk: "Ghairi oda hii?",
  deliverAsk: "Imechukuliwa dukani na kumfikia mteja? Oda itafungwa.",
  yes: "Ndiyo",
  no: "Hapana",
  failed: "Imeshindwa",
  oldPurchase: "Ununuzi huu wa zamani haujalipwa. Rekodi malipo ya duka kwenye tovuti.",
};

function stepOf(order: ProcessOrder) {
  const po = activePurchase(order);
  switch (order.status) {
    case "new":
    case "contacted":
      return 0;
    case "confirmed":
      return 1;
    case "sourcing":
      return po && po.payment_status === "paid" ? 2 : 1;
    case "picked_up":
    case "delivered":
      return 2;
    case "closed":
      return 3;
    default:
      return -1;
  }
}

/** The web's order steps, in the app: confirm payment, buy from a store, deliver. */
export function StaffProcess({ token, orderId, onChanged }: { token: string; orderId: string; onChanged?: () => void }) {
  const { language } = useLanguage();
  const L = language === "sw" ? SW : EN;
  const [order, setOrder] = useState<ProcessOrder | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    fetchProcessOrder(token, orderId)
      .then(setOrder)
      .catch(() => setLoadError(true));
  }, [token, orderId]);

  const run = async (action: () => Promise<ProcessOrder>) => {
    setBusy(true);
    try {
      setOrder(await action());
      onChanged?.();
    } catch (e) {
      Alert.alert(L.failed, e instanceof Error ? e.message : "");
    } finally {
      setBusy(false);
    }
  };

  if (!order) {
    return loadError ? null : <ActivityIndicator color={Colors.primary} style={{ marginVertical: 20 }} />;
  }

  const step = stepOf(order);
  const po = activePurchase(order);
  const booking = order.listing_type === "service";
  const canCancel = !["delivered", "closed", "cancelled"].includes(order.status);

  const cancel = () =>
    Alert.alert(L.cancelAsk, order.product_title, [
      { text: L.no, style: "cancel" },
      {
        text: L.yes,
        style: "destructive",
        onPress: () => run(() => patchOrder(token, order.id, { status: "cancelled" })),
      },
    ]);

  return (
    <View style={styles.card}>
      <Text style={styles.title}>{L.process}</Text>
      <View style={styles.steps}>
        {L.steps.map((label, i) => {
          const done = step > i || step === 3;
          const active = step === i && step !== 3;
          return (
            <View key={label} style={styles.step}>
              <View style={[styles.dot, done && styles.dotDone, active && styles.dotActive]}>
                {done ? (
                  <Ionicons name="checkmark" size={14} color="#FFFFFF" />
                ) : (
                  <Text style={[styles.dotText, active && { color: "#FFFFFF" }]}>{i + 1}</Text>
                )}
              </View>
              <Text style={[styles.stepText, active && { color: Colors.primary }]} numberOfLines={2}>
                {label}
              </Text>
            </View>
          );
        })}
      </View>

      {order.status === "cancelled" ? (
        <Text style={styles.note}>{L.cancelledText}</Text>
      ) : step === 0 ? (
        <ConfirmPayment order={order} L={L} busy={busy} onCalled={() => run(() => patchOrder(token, order.id, { status: "contacted" }))} onConfirm={(amount) => run(() => patchOrder(token, order.id, { status: "confirmed", amount_paid: amount }))} />
      ) : step === 1 && po && po.payment_status !== "paid" ? (
        <Text style={styles.note}>{L.oldPurchase}</Text>
      ) : step === 1 ? (
        <BuyFromStore token={token} order={order} L={L} busy={busy} onBuy={(body) => run(() => buyFromStore(token, order.id, body))} />
      ) : step === 2 && po ? (
        <Button
          title={booking ? L.jobDone : `${L.pickedDelivered} · ${po.store}`}
          icon="bicycle"
          loading={busy}
          onPress={() =>
            Alert.alert(booking ? L.jobDone : L.pickedDelivered, L.deliverAsk, [
              { text: L.no, style: "cancel" },
              { text: L.yes, onPress: () => run(() => patchPurchase(token, po.id, { status: "picked_up" })) },
            ])
          }
        />
      ) : step === 2 ? (
        <Button
          title={booking ? L.jobDone : L.pickedDelivered}
          icon="bicycle"
          loading={busy}
          onPress={() => run(() => patchOrder(token, order.id, { status: "delivered" }))}
        />
      ) : (
        <Text style={[styles.note, { color: Colors.success }]}>
          <Ionicons name="checkmark-circle" size={14} color={Colors.success} /> {L.closedText}
          {order.amount_paid ? ` · ${formatMoney(order.currency, order.amount_paid)}` : ""}
        </Text>
      )}

      {canCancel && (
        <Pressable onPress={cancel} disabled={busy} style={styles.cancel} accessibilityRole="button">
          <Ionicons name="close-circle-outline" size={16} color={Colors.danger} />
          <Text style={styles.cancelText}>{L.cancel}</Text>
        </Pressable>
      )}
    </View>
  );
}

function ConfirmPayment({
  order,
  L,
  busy,
  onCalled,
  onConfirm,
}: {
  order: ProcessOrder;
  L: typeof EN;
  busy: boolean;
  onCalled: () => void;
  onConfirm: (amount: string) => void;
}) {
  const expected = Number(order.grand_total) > 0 ? String(Number(order.grand_total)) : "";
  const [amount, setAmount] = useState(expected);
  const paid = order.customer_payment;
  return (
    <View style={{ gap: 10 }}>
      <View style={styles.table}>
        <TableRow label={L.paidTo} value={paid ? `${paid.provider_label} · ${paid.account}` : L.notPaidAhead} />
        <TableRow label={L.expected} value={expected ? formatMoney(order.currency, expected) : "—"} last />
      </View>
      <Text style={styles.label}>
        {L.amountReceived} ({order.currency})
      </Text>
      <TextInput
        value={amount}
        onChangeText={(v) => setAmount(v.replace(/[^\d.]/g, ""))}
        keyboardType="decimal-pad"
        style={styles.input}
        placeholderTextColor={Colors.textFaint}
      />
      <View style={styles.buttons}>
        <Button
          title={L.confirmPayment}
          icon="checkmark-circle"
          loading={busy}
          disabled={!(Number(amount) > 0)}
          onPress={() => onConfirm(amount)}
          style={{ flex: 1 }}
        />
        {order.status === "new" && (
          <Button title={L.calledWaiting} variant="outline" disabled={busy} onPress={onCalled} style={{ flex: 1 }} />
        )}
      </View>
    </View>
  );
}

function BuyFromStore({
  token,
  order,
  L,
  busy,
  onBuy,
}: {
  token: string;
  order: ProcessOrder;
  L: typeof EN;
  busy: boolean;
  onBuy: (body: Record<string, unknown>) => void;
}) {
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<KnownStore[]>([]);
  const [store, setStore] = useState<{ id: string; name: string } | null>(null);
  const [phone, setPhone] = useState("");
  const [quantity, setQuantity] = useState(String(order.quantity));
  const [price, setPrice] = useState(order.price_on_request ? "" : String(Number(order.unit_price)));
  const [method, setMethod] = useState("");

  useEffect(() => {
    const term = query.trim();
    if (store || term.length < 2) return;
    const timer = setTimeout(() => {
      searchStores(token, term)
        .then(setMatches)
        .catch(() => setMatches([]));
    }, 300);
    return () => clearTimeout(timer);
  }, [token, query, store]);

  if (!store) {
    return (
      <View style={{ gap: 8 }}>
        <TextInput
          value={query}
          onChangeText={(v) => {
            setQuery(v);
            if (v.trim().length < 2) setMatches([]);
          }}
          placeholder={L.findStore}
          placeholderTextColor={Colors.textFaint}
          style={styles.input}
        />
        {matches.map((s) => (
          <Pressable key={s.id} onPress={() => setStore({ id: s.id, name: s.name })} style={styles.storeRow}>
            <Ionicons name="storefront" size={18} color={Colors.primary} />
            <View style={{ flex: 1 }}>
              <Text style={styles.storeName}>{s.name}</Text>
              <Text style={styles.storeMeta} numberOfLines={1}>
                {[s.phone, s.location].filter(Boolean).join(" · ")}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={Colors.textFaint} />
          </Pressable>
        ))}
        {query.trim().length >= 2 && (
          <View style={styles.unlisted}>
            <Text style={styles.storeMeta}>{L.useName}</Text>
            <TextInput
              value={phone}
              onChangeText={setPhone}
              placeholder={L.storePhone}
              placeholderTextColor={Colors.textFaint}
              keyboardType="phone-pad"
              style={styles.input}
            />
            <Button title={`"${query.trim()}"`} variant="outline" icon="storefront-outline" onPress={() => setStore({ id: "", name: query.trim() })} />
          </View>
        )}
      </View>
    );
  }

  const cost = (Number(price) || 0) * (Number(quantity) || 0);
  return (
    <View style={{ gap: 10 }}>
      <View style={styles.storeRow}>
        <Ionicons name="storefront" size={18} color={Colors.primary} />
        <Text style={[styles.storeName, { flex: 1 }]}>{store.name}</Text>
        <Pressable onPress={() => setStore(null)} hitSlop={8}>
          <Text style={styles.link}>{L.change}</Text>
        </Pressable>
      </View>
      <View style={styles.buttons}>
        <View style={{ flex: 1 }}>
          <Text style={styles.label}>{L.quantity}</Text>
          <TextInput value={quantity} onChangeText={(v) => setQuantity(v.replace(/\D/g, ""))} keyboardType="number-pad" style={styles.input} />
        </View>
        <View style={{ flex: 2 }}>
          <Text style={styles.label}>
            {L.pricePerUnit} ({order.currency})
          </Text>
          <TextInput value={price} onChangeText={(v) => setPrice(v.replace(/[^\d.]/g, ""))} keyboardType="decimal-pad" style={styles.input} />
        </View>
      </View>
      <Text style={styles.label}>{L.howPaid}</Text>
      <View style={styles.chips}>
        {STORE_PAYMENT_METHODS.map(([value, label]) => (
          <Pressable key={value} onPress={() => setMethod(value)} style={[styles.chip, method === value && styles.chipOn]}>
            <Text style={[styles.chipText, method === value && { color: "#FFFFFF" }]}>{label}</Text>
          </Pressable>
        ))}
      </View>
      <Button
        title={`${L.buyPay} · ${formatMoney(order.currency, cost)}`}
        icon="cart"
        loading={busy}
        disabled={!method || !(Number(price) > 0) || !(Number(quantity) > 0)}
        onPress={() =>
          onBuy({
            ...(store.id ? { store_id: store.id } : { store_name: store.name, store_phone: phone.trim() }),
            quantity: Number(quantity),
            unit_price: price,
            payment_method: method,
          })
        }
      />
    </View>
  );
}

function TableRow({ label, value, last }: { label: string; value: string; last?: boolean }) {
  return (
    <View style={[styles.tr, !last && styles.trBorder]}>
      <Text style={styles.th}>{label}</Text>
      <Text style={styles.td}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: "#FFFFFF", borderRadius: Radius.lg, padding: 16, borderWidth: 1, borderColor: "#EEF2F6", gap: 14 },
  title: { fontSize: 11, fontWeight: "900", color: Colors.textMuted, textTransform: "uppercase", letterSpacing: 0.5 },
  steps: { flexDirection: "row", justifyContent: "space-between" },
  step: { flex: 1, alignItems: "center", gap: 4 },
  dot: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: "#E2E8F0", alignItems: "center", justifyContent: "center", backgroundColor: "#FFFFFF" },
  dotDone: { backgroundColor: Colors.success, borderColor: Colors.success },
  dotActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  dotText: { fontSize: 12, fontWeight: "900", color: Colors.textMuted },
  stepText: { fontSize: 10.5, fontWeight: "800", color: Colors.textMuted, textAlign: "center" },
  note: { fontSize: 13, fontWeight: "700", color: Colors.navy, lineHeight: 19 },
  table: { borderWidth: 1, borderColor: "#E2E8F0", borderRadius: 10, overflow: "hidden" },
  tr: { flexDirection: "row" },
  trBorder: { borderBottomWidth: 1, borderBottomColor: "#F1F5F9" },
  th: { width: 110, padding: 10, backgroundColor: "#F8FAFC", fontSize: 11, fontWeight: "900", color: Colors.textMuted, textTransform: "uppercase" },
  td: { flex: 1, padding: 10, fontSize: 13, fontWeight: "700", color: Colors.navy },
  label: { fontSize: 12, fontWeight: "800", color: Colors.textMuted },
  input: { height: 46, borderWidth: 1, borderColor: "#E2E8F0", borderRadius: 10, paddingHorizontal: 12, fontSize: 15, fontWeight: "700", color: Colors.navy, backgroundColor: "#FFFFFF" },
  buttons: { flexDirection: "row", gap: 10 },
  storeRow: { flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: "#E2E8F0" },
  storeName: { fontSize: 14, fontWeight: "900", color: Colors.navy },
  storeMeta: { fontSize: 12, color: Colors.textMuted },
  unlisted: { gap: 8, padding: 12, borderRadius: 10, borderWidth: 1, borderStyle: "dashed", borderColor: Colors.primary },
  link: { fontSize: 13, fontWeight: "800", color: Colors.primary },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: "#E2E8F0", backgroundColor: "#FFFFFF" },
  chipOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipText: { fontSize: 12.5, fontWeight: "800", color: Colors.navy },
  cancel: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start" },
  cancelText: { fontSize: 13, fontWeight: "800", color: Colors.danger },
});
