import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { Stack, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";

import { DishCard, useSectionLabel } from "@/components/FoodCards";
import { EmptyState, ErrorState } from "@/components/ui";
import { Colors, Radius } from "@/constants/theme";
import { fetchRestaurant, mediaUrl, type Dish, type FoodSection, type Restaurant } from "@/lib/api";
import { useLanguage } from "@/lib/i18n";

const ORDER: FoodSection[] = ["food", "snacks", "drinks"];

export default function RestaurantScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useLanguage();
  const label = useSectionLabel();
  const { width } = useWindowDimensions();
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [menu, setMenu] = useState<Dish[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");

  const load = useCallback(
    () =>
      fetchRestaurant(String(id))
        .then((data) => {
          setRestaurant(data.restaurant);
          setMenu(data.menu);
          setFailed(false);
        })
        .catch(() => setFailed(true))
        .finally(() => setLoading(false)),
    [id],
  );

  useEffect(() => {
    load();
  }, [load]);

  const sections = useMemo(() => {
    const q = query.trim().toLowerCase();
    const items = menu.filter((d) => !q || `${d.title} ${d.description ?? ""}`.toLowerCase().includes(q));
    return ORDER.map((key) => ({ key, items: items.filter((d) => d.section === key) })).filter((s) => s.items.length);
  }, [menu, query]);

  const cardWidth = (width - 32 - 12) / 2;
  const banner = mediaUrl(restaurant?.banner_url);

  return (
    <View style={{ flex: 1, backgroundColor: Colors.background }}>
      <Stack.Screen options={{ title: restaurant?.name ?? t("foodMenu") }} />
      {loading ? (
        <ActivityIndicator color={Colors.primary} style={{ marginTop: 60 }} />
      ) : failed || !restaurant ? (
        failed ? <ErrorState onRetry={() => { setLoading(true); load(); }} /> : <EmptyState icon="restaurant-outline" title={t("foodNotFound")} />
      ) : (
        <ScrollView contentContainerStyle={{ paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
          <View style={styles.banner}>
            {banner && <Image source={{ uri: banner }} style={StyleSheet.absoluteFill} contentFit="cover" />}
            <View style={styles.shade} />
            <Text style={styles.name}>{restaurant.name}</Text>
            <View style={styles.metaRow}>
              {restaurant.rating > 0 && (
                <View style={styles.meta}>
                  <Ionicons name="star" size={13} color={Colors.amber} />
                  <Text style={styles.metaText}>{restaurant.rating.toFixed(1)}</Text>
                </View>
              )}
              {!!restaurant.location && (
                <View style={styles.meta}>
                  <Ionicons name="location" size={13} color="#FFFFFF" />
                  <Text style={styles.metaText}>{restaurant.location}</Text>
                </View>
              )}
              <Text style={styles.metaText}>
                {restaurant.item_count} {t("foodItems")}
              </Text>
            </View>
            {!!restaurant.description && (
              <Text style={styles.desc} numberOfLines={3}>
                {restaurant.description}
              </Text>
            )}
          </View>

          <View style={styles.search}>
            <Ionicons name="search" size={18} color={Colors.textFaint} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={t("foodSearch")}
              placeholderTextColor={Colors.textFaint}
              style={styles.searchInput}
            />
          </View>

          {sections.length === 0 && <EmptyState icon="fast-food-outline" title={t("foodNoMatch")} />}
          {sections.map((s) => (
            <View key={s.key}>
              <Text style={styles.heading}>
                {label(s.key)} ({s.items.length})
              </Text>
              <View style={styles.grid}>
                {s.items.map((d) => (
                  <DishCard key={d.id} dish={d} width={cardWidth} />
                ))}
              </View>
            </View>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    margin: 16,
    minHeight: 210,
    borderRadius: Radius.xl,
    overflow: "hidden",
    padding: 18,
    justifyContent: "flex-end",
    backgroundColor: Colors.navy,
  },
  shade: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(11,23,48,0.55)" },
  name: { color: "#FFFFFF", fontSize: 24, fontWeight: "900" },
  metaRow: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 6, alignItems: "center" },
  meta: { flexDirection: "row", alignItems: "center", gap: 4 },
  metaText: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" },
  desc: { color: "rgba(255,255,255,0.85)", fontSize: 12, marginTop: 8, lineHeight: 17 },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#FFFFFF",
    borderRadius: Radius.full,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 14,
    height: 44,
    marginHorizontal: 16,
  },
  searchInput: { flex: 1, fontSize: 14, color: Colors.text },
  heading: { fontSize: 17, fontWeight: "900", color: Colors.navy, marginTop: 20, marginBottom: 12, marginHorizontal: 16 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12, paddingHorizontal: 16 },
});
