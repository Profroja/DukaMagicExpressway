import Ionicons from "@expo/vector-icons/Ionicons";
import { router, Stack } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, FlatList, Linking, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { EmptyState, ErrorState } from "@/components/ui";
import { Colors, Radius } from "@/constants/theme";
import { useLanguage } from "@/lib/i18n";
import { useStaff } from "@/lib/staff";
import { fetchStores, setStoreStatus, type AdminStore } from "@/lib/staffAdmin";

const STATUS_STYLE: Record<string, { bg: string; fg: string }> = {
  approved: { bg: "#DCFCE7", fg: "#15803D" },
  pending: { bg: "#FEF3C7", fg: "#B45309" },
  suspended: { bg: "#FEE2E2", fg: "#B91C1C" },
  rejected: { bg: "#F1F5F9", fg: "#475569" },
};

/** Staff: every store, with approve / suspend, like on the website. */
export default function StaffStoresScreen() {
  const { language } = useLanguage();
  const sw = language === "sw";
  const insets = useSafeAreaInsets();
  const { session } = useStaff();
  const [stores, setStores] = useState<AdminStore[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = () => {
    if (!session) return Promise.resolve();
    return fetchStores(session.token)
      .then((list) => {
        setStores(list);
        setFailed(false);
      })
      .catch(() => setFailed(true))
      .finally(() => setRefreshing(false));
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);

  const changeStatus = (store: AdminStore, status: "approved" | "suspended") => {
    if (!session) return;
    const title = status === "approved" ? (sw ? "Idhinisha duka?" : "Approve store?") : sw ? "Simamisha duka?" : "Suspend store?";
    Alert.alert(title, store.name, [
      { text: sw ? "Hapana" : "No", style: "cancel" },
      {
        text: sw ? "Ndiyo" : "Yes",
        style: status === "suspended" ? "destructive" : "default",
        onPress: () => {
          setBusyId(store.id);
          setStoreStatus(session.token, store.id, status)
            .then((updated) => setStores((list) => list?.map((s) => (s.id === updated.id ? updated : s)) ?? null))
            .catch((e: unknown) => Alert.alert(sw ? "Imeshindwa" : "Update failed", e instanceof Error ? e.message : ""))
            .finally(() => setBusyId(null));
        },
      },
    ]);
  };

  const term = query.trim().toLowerCase();
  const shown = (stores ?? []).filter(
    (s) =>
      !term ||
      s.name.toLowerCase().includes(term) ||
      s.location_name.toLowerCase().includes(term) ||
      (s.owner?.phone_number ?? "").includes(term),
  );

  return (
    <View style={{ flex: 1, backgroundColor: Colors.background }}>
      <Stack.Screen options={{ title: sw ? "Maduka" : "Stores" }} />
      <View style={styles.searchWrap}>
        <Ionicons name="search" size={18} color={Colors.textFaint} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={sw ? "Tafuta duka, eneo au simu..." : "Search store, area or phone..."}
          placeholderTextColor={Colors.textFaint}
          style={styles.search}
        />
      </View>
      {stores === null ? (
        failed ? <ErrorState onRetry={load} /> : <ActivityIndicator color={Colors.primary} style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={shown}
          keyExtractor={(s) => s.id}
          contentContainerStyle={{ padding: 16, paddingTop: 4, paddingBottom: insets.bottom + 24, gap: 10 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={Colors.primary} colors={[Colors.primary]} />}
          ListEmptyComponent={<EmptyState icon="storefront-outline" title={sw ? "Hakuna maduka" : "No stores"} />}
          renderItem={({ item }) => {
            const badge = STATUS_STYLE[item.status] ?? STATUS_STYLE.rejected;
            return (
              <View style={styles.card}>
                <View style={styles.rowTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.name}>{item.name}</Text>
                    <Text style={styles.meta} numberOfLines={1}>
                      {[item.category, item.location_name].filter(Boolean).join(" · ")}
                    </Text>
                  </View>
                  <View style={[styles.badge, { backgroundColor: badge.bg }]}>
                    <Text style={[styles.badgeText, { color: badge.fg }]}>{item.status}</Text>
                  </View>
                </View>
                {item.owner && (
                  <Pressable onPress={() => Linking.openURL(`tel:${item.owner?.phone_number}`)}>
                    <Text style={styles.owner}>
                      <Ionicons name="call" size={12} color={Colors.primary} /> {item.owner.name} · {item.owner.phone_number}
                    </Text>
                  </Pressable>
                )}
                <View style={styles.actions}>
                  <Pressable
                    style={styles.action}
                    onPress={() => router.push({ pathname: "/staff/products", params: { storeId: item.id, storeName: item.name } })}
                  >
                    <Ionicons name="cube-outline" size={15} color={Colors.navy} />
                    <Text style={styles.actionText}>
                      {sw ? "Bidhaa" : "Products"}
                      {item.listing_types ? ` (${item.listing_types.total})` : ""}
                    </Text>
                  </Pressable>
                  {item.status !== "approved" && (
                    <Pressable style={[styles.action, styles.approve]} disabled={busyId === item.id} onPress={() => changeStatus(item, "approved")}>
                      <Ionicons name="checkmark-circle" size={15} color="#FFFFFF" />
                      <Text style={[styles.actionText, { color: "#FFFFFF" }]}>{sw ? "Idhinisha" : "Approve"}</Text>
                    </Pressable>
                  )}
                  {item.status === "approved" && (
                    <Pressable style={[styles.action, styles.suspend]} disabled={busyId === item.id} onPress={() => changeStatus(item, "suspended")}>
                      <Ionicons name="pause-circle-outline" size={15} color={Colors.danger} />
                      <Text style={[styles.actionText, { color: Colors.danger }]}>{sw ? "Simamisha" : "Suspend"}</Text>
                    </Pressable>
                  )}
                </View>
              </View>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  searchWrap: { flexDirection: "row", alignItems: "center", gap: 8, margin: 16, marginBottom: 10, paddingHorizontal: 12, height: 46, borderRadius: 12, borderWidth: 1, borderColor: "#E2E8F0", backgroundColor: "#FFFFFF" },
  search: { flex: 1, fontSize: 14, fontWeight: "600", color: Colors.navy },
  card: { backgroundColor: "#FFFFFF", borderRadius: Radius.lg, padding: 14, borderWidth: 1, borderColor: "#EEF2F6", gap: 8 },
  rowTop: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  name: { fontSize: 15, fontWeight: "900", color: Colors.navy },
  meta: { fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  owner: { fontSize: 12.5, fontWeight: "700", color: Colors.primary },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  badgeText: { fontSize: 11, fontWeight: "900", textTransform: "capitalize" },
  actions: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  action: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 12, height: 36, borderRadius: 10, borderWidth: 1, borderColor: "#E2E8F0" },
  actionText: { fontSize: 12.5, fontWeight: "800", color: Colors.navy },
  approve: { backgroundColor: Colors.success, borderColor: Colors.success },
  suspend: { borderColor: "#FECACA" },
});
