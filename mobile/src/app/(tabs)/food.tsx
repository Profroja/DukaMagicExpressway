import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";

import { AppHeader } from "@/components/AppHeader";
import { CravingRow, DishCard, RestaurantCard, matchesCraving, type Craving } from "@/components/FoodCards";
import { EmptyState, ErrorState } from "@/components/ui";
import { Colors, Radius } from "@/constants/theme";
import { fetchFood, type Dish, type FoodSection, type Restaurant } from "@/lib/api";
import { useLanguage } from "@/lib/i18n";

export default function FoodScreen() {
  const { t } = useLanguage();
  const { width } = useWindowDimensions();
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [dishes, setDishes] = useState<Dish[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [craving, setCraving] = useState<Craving | undefined>();
  const [section, setSection] = useState<FoodSection | "all">("all");
  const [query, setQuery] = useState("");

  const load = useCallback(
    () =>
      fetchFood()
        .then((data) => {
          setRestaurants(data.restaurants);
          setDishes(data.dishes);
          setFailed(false);
        })
        .catch(() => setFailed(true))
        .finally(() => {
          setLoading(false);
          setRefreshing(false);
        }),
    [],
  );

  useEffect(() => {
    load();
  }, [load]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return dishes.filter(
      (d) =>
        (section === "all" || d.section === section) &&
        matchesCraving(d, craving) &&
        (!q || `${d.title} ${d.store ?? ""} ${d.description ?? ""}`.toLowerCase().includes(q)),
    );
  }, [dishes, section, craving, query]);

  const tabs: { key: FoodSection | "all"; label: string }[] = [
    { key: "all", label: t("foodAll") },
    { key: "food", label: t("foodSectionFood") },
    { key: "drinks", label: t("foodSectionDrinks") },
    { key: "snacks", label: t("foodSectionSnacks") },
  ];
  const cardWidth = (width - 32 - 12) / 2;

  return (
    <View style={{ flex: 1, backgroundColor: Colors.background }}>
      <AppHeader title={t("foodTitle")} subtitle={t("foodSubtitle")} />
      {loading ? (
        <ActivityIndicator color={Colors.primary} style={{ marginTop: 60 }} />
      ) : failed && dishes.length === 0 ? (
        <ErrorState onRetry={load} />
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingBottom: 32 }}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              colors={[Colors.primary]}
              onRefresh={() => {
                setRefreshing(true);
                load();
              }}
            />
          }
        >
          {/* Hero */}
          <View style={styles.hero}>
            <Image source={require("../../../assets/images/food/hero.jpg")} style={StyleSheet.absoluteFill} contentFit="cover" />
            <View style={styles.heroShade} />
            <View style={styles.heroBadge}>
              <Ionicons name="restaurant" size={11} color="#FFFFFF" />
              <Text style={styles.heroBadgeText}>{t("foodHeroBadge")}</Text>
            </View>
            <Text style={styles.heroTitle}>{t("foodHeroTitle")}</Text>
            <Text style={styles.heroAccent}>{t("foodHeroAccent")}</Text>
            <View style={styles.search}>
              <Ionicons name="search" size={18} color={Colors.textFaint} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder={t("foodSearch")}
                placeholderTextColor={Colors.textFaint}
                style={styles.searchInput}
                returnKeyType="search"
              />
            </View>
          </View>

          <Text style={styles.heading}>{t("foodCravings")}</Text>
          <CravingRow active={craving?.key} onSelect={setCraving} />

          {!craving && <Text style={styles.heading}>{t("foodRestaurants")}</Text>}
          {craving ? null : restaurants.length === 0 ? (
            <EmptyState icon="restaurant-outline" title={t("foodEmpty")} />
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingHorizontal: 16 }}>
              {restaurants.map((r) => (
                <RestaurantCard key={r.id} restaurant={r} width={Math.min(width * 0.82, 340)} />
              ))}
            </ScrollView>
          )}

          {dishes.length > 0 && (
            <>
              <Text style={styles.heading}>{t("foodPopular")}</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
                {tabs.map((tab) => {
                  const on = section === tab.key;
                  return (
                    <Pressable key={tab.key} onPress={() => setSection(tab.key)} style={[styles.chip, on && styles.chipOn]}>
                      <Text style={[styles.chipText, on && { color: "#FFFFFF" }]}>{tab.label}</Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
              {shown.length === 0 ? (
                <EmptyState icon="fast-food-outline" title={t("foodNoMatch")} />
              ) : (
                <View style={styles.grid}>
                  {shown.map((d) => (
                    <DishCard key={d.id} dish={d} width={cardWidth} />
                  ))}
                </View>
              )}
            </>
          )}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    margin: 16,
    borderRadius: Radius.xl,
    overflow: "hidden",
    padding: 20,
    paddingTop: 22,
    minHeight: 220,
    justifyContent: "flex-end",
    backgroundColor: Colors.navy,
  },
  heroShade: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(11,23,48,0.62)" },
  heroBadge: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: Colors.primary,
    borderRadius: Radius.full,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginBottom: 10,
  },
  heroBadgeText: { color: "#FFFFFF", fontSize: 10.5, fontWeight: "800" },
  heroTitle: { color: "#FFFFFF", fontSize: 24, fontWeight: "900", lineHeight: 29 },
  heroAccent: { color: Colors.primary, fontSize: 22, fontWeight: "900", marginTop: 2 },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#FFFFFF",
    borderRadius: Radius.full,
    paddingHorizontal: 14,
    height: 46,
    marginTop: 16,
  },
  searchInput: { flex: 1, fontSize: 14, fontWeight: "600", color: Colors.text },
  heading: { fontSize: 18, fontWeight: "900", color: Colors.navy, marginTop: 22, marginBottom: 12, marginHorizontal: 16 },
  chip: { backgroundColor: "#EEF2F6", borderRadius: Radius.full, paddingHorizontal: 16, paddingVertical: 8 },
  chipOn: { backgroundColor: Colors.primary },
  chipText: { fontSize: 12, fontWeight: "800", color: Colors.navy },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12, paddingHorizontal: 16, marginTop: 14 },
});
