import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, FlatList, Pressable, RefreshControl, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { EmptyState, ErrorState } from "@/components/ui";
import { Colors, Radius } from "@/constants/theme";
import { mediaUrl } from "@/lib/api";
import { formatMoney } from "@/lib/catalog";
import { useLanguage } from "@/lib/i18n";
import { useStaff } from "@/lib/staff";
import { fetchProducts, setProductActive, type AdminProduct } from "@/lib/staffAdmin";

type Filter = "all" | "active" | "hidden";

/** Staff: every product and service; show or hide them on the shop. */
export default function StaffProductsScreen() {
  const { language } = useLanguage();
  const sw = language === "sw";
  const insets = useSafeAreaInsets();
  const { session } = useStaff();
  const { storeId, storeName } = useLocalSearchParams<{ storeId?: string; storeName?: string }>();
  const [products, setProducts] = useState<AdminProduct[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = () => {
    if (!session) return Promise.resolve();
    return fetchProducts(session.token)
      .then((list) => {
        setProducts(list);
        setFailed(false);
      })
      .catch(() => setFailed(true))
      .finally(() => setRefreshing(false));
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);

  const toggle = (item: AdminProduct, value: boolean) => {
    if (!session) return;
    setBusyId(item.id);
    setProductActive(session.token, item.id, value)
      .then((updated) => setProducts((list) => list?.map((p) => (p.id === updated.id ? updated : p)) ?? null))
      .catch((e: unknown) => Alert.alert(sw ? "Imeshindwa" : "Update failed", e instanceof Error ? e.message : ""))
      .finally(() => setBusyId(null));
  };

  const term = query.trim().toLowerCase();
  const shown = (products ?? []).filter(
    (p) =>
      (!storeId || p.store_id === storeId) &&
      (filter === "all" || (filter === "active" ? p.is_active : !p.is_active)) &&
      (!term || p.title.toLowerCase().includes(term) || p.store.toLowerCase().includes(term) || p.category.toLowerCase().includes(term)),
  );

  const labels: Record<Filter, string> = sw
    ? { all: "Zote", active: "Zinaonekana", hidden: "Zimefichwa" }
    : { all: "All", active: "Visible", hidden: "Hidden" };

  return (
    <View style={{ flex: 1, backgroundColor: Colors.background }}>
      <Stack.Screen options={{ title: storeName || (sw ? "Bidhaa" : "Products") }} />
      <View style={styles.searchWrap}>
        <Ionicons name="search" size={18} color={Colors.textFaint} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={sw ? "Tafuta bidhaa, duka au kundi..." : "Search product, store or category..."}
          placeholderTextColor={Colors.textFaint}
          style={styles.search}
        />
      </View>
      <View style={styles.filters}>
        {(["all", "active", "hidden"] as const).map((key) => (
          <Pressable key={key} onPress={() => setFilter(key)} style={[styles.filter, filter === key && styles.filterOn]}>
            <Text style={[styles.filterText, filter === key && { color: "#FFFFFF" }]}>{labels[key]}</Text>
          </Pressable>
        ))}
      </View>
      {products === null ? (
        failed ? <ErrorState onRetry={load} /> : <ActivityIndicator color={Colors.primary} style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={shown}
          keyExtractor={(p) => p.id}
          contentContainerStyle={{ padding: 16, paddingTop: 4, paddingBottom: insets.bottom + 24, gap: 10 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={Colors.primary} colors={[Colors.primary]} />}
          ListEmptyComponent={<EmptyState icon="cube-outline" title={sw ? "Hakuna bidhaa" : "No products"} />}
          renderItem={({ item }) => {
            const uri = mediaUrl(item.image_url);
            return (
              <View style={[styles.card, !item.is_active && { opacity: 0.6 }]}>
                <View style={styles.thumb}>
                  {uri ? (
                    <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
                  ) : (
                    <Ionicons name="cube-outline" size={22} color={Colors.textFaint} />
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.name} numberOfLines={2}>
                    {item.title}
                  </Text>
                  <Text style={styles.meta} numberOfLines={1}>
                    {item.store} · {item.category}
                  </Text>
                  <Text style={styles.price}>{formatMoney(item.currency, item.price)}</Text>
                </View>
                <View style={{ alignItems: "center", gap: 2 }}>
                  <Switch
                    value={item.is_active}
                    disabled={busyId === item.id}
                    onValueChange={(v) => toggle(item, v)}
                    trackColor={{ true: Colors.primary, false: "#CBD5E1" }}
                    thumbColor="#FFFFFF"
                  />
                  <Text style={styles.switchText}>{item.is_active ? labels.active : labels.hidden}</Text>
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
  filters: { flexDirection: "row", gap: 8, paddingHorizontal: 16, paddingBottom: 10 },
  filter: { paddingHorizontal: 14, height: 34, justifyContent: "center", borderRadius: 999, borderWidth: 1, borderColor: "#E2E8F0", backgroundColor: "#FFFFFF" },
  filterOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  filterText: { fontSize: 12.5, fontWeight: "800", color: Colors.navy },
  card: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: "#FFFFFF", borderRadius: Radius.lg, padding: 12, borderWidth: 1, borderColor: "#EEF2F6" },
  thumb: { width: 60, height: 60, borderRadius: 10, backgroundColor: "#F1F5F9", overflow: "hidden", alignItems: "center", justifyContent: "center" },
  name: { fontSize: 14, fontWeight: "900", color: Colors.navy },
  meta: { fontSize: 11.5, color: Colors.textMuted, marginTop: 2 },
  price: { fontSize: 13, fontWeight: "900", color: Colors.primary, marginTop: 3 },
  switchText: { fontSize: 10, fontWeight: "800", color: Colors.textMuted },
});
