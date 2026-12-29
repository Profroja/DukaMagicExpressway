import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { router } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { Colors, Radius, Shadow } from "@/constants/theme";
import { mediaUrl, type Dish, type FoodSection, type Restaurant } from "@/lib/api";
import { useLanguage } from "@/lib/i18n";
import { useStore } from "@/lib/store";

/** Craving tiles: a photo, a label in both languages, and words matched in dish names. */
export type Craving = { key: string; image: number; en: string; sw: string; words: string[] };

export const CRAVINGS: Craving[] = [
  { key: "burgers", image: require("../../assets/images/food/burgers.jpg"), en: "Burgers", sw: "Baga", words: ["burger", "baga"] },
  { key: "pizza", image: require("../../assets/images/food/pizza.jpg"), en: "Pizza", sw: "Piza", words: ["pizza", "piza"] },
  { key: "chicken", image: require("../../assets/images/food/chicken.jpg"), en: "Chicken", sw: "Kuku", words: ["chicken", "kuku"] },
  { key: "grill", image: require("../../assets/images/food/grill.jpg"), en: "Nyama Choma", sw: "Nyama Choma", words: ["nyama", "choma", "grill", "mishkaki", "mbavu", "ribs"] },
  { key: "curries", image: require("../../assets/images/food/curries.jpg"), en: "Rice & Stews", sw: "Wali na Mchuzi", words: ["pilau", "wali", "rice", "mchuzi", "stew", "maharage", "chapati"] },
  { key: "seafood", image: require("../../assets/images/food/seafood.jpg"), en: "Seafood", sw: "Samaki", words: ["fish", "samaki", "kamba", "prawn"] },
  { key: "chips", image: require("../../assets/images/food/chips.jpg"), en: "Chips", sw: "Chipsi", words: ["chips", "chipsi", "fries"] },
  { key: "pasta", image: require("../../assets/images/food/pasta.jpg"), en: "Pasta", sw: "Pasta", words: ["pasta", "spaghetti"] },
  { key: "salads", image: require("../../assets/images/food/salads.jpg"), en: "Healthy", sw: "Saladi", words: ["salad", "bowl", "sandwich"] },
  { key: "desserts", image: require("../../assets/images/food/desserts.jpg"), en: "Desserts", sw: "Vitamu", words: ["cake", "donut", "pancake", "keki"] },
  { key: "juices", image: require("../../assets/images/food/juices.jpg"), en: "Juices", sw: "Juisi", words: ["juice", "juisi", "smoothie", "lemonade", "milkshake"] },
  { key: "coffee", image: require("../../assets/images/food/coffee.jpg"), en: "Coffee & Tea", sw: "Kahawa na Chai", words: ["coffee", "cappuccino", "latte", "chai", "tea"] },
];

export function matchesCraving(dish: Dish, craving?: Craving) {
  if (!craving) return true;
  const text = `${dish.title} ${dish.description ?? ""}`.toLowerCase();
  return craving.words.some((w) => text.includes(w));
}

export function useSectionLabel() {
  const { t } = useLanguage();
  return (s: FoodSection) =>
    s === "drinks" ? t("foodSectionDrinks") : s === "snacks" ? t("foodSectionSnacks") : t("foodSectionFood");
}

const money = (amount: number | string, currency = "TZS") => `${currency} ${Number(amount).toLocaleString()}`;

/** A dish or drink: photo, name, price; tap to order, + to add to the cart. */
export function DishCard({ dish, width }: { dish: Dish; width: number }) {
  const { addToCart } = useStore();
  const label = useSectionLabel();
  const uri = mediaUrl(dish.image_url);
  return (
    <Pressable
      onPress={() => router.push({ pathname: "/listing/[id]", params: { id: dish.id } })}
      style={({ pressed }) => [styles.dish, { width }, pressed && { transform: [{ scale: 0.98 }] }]}
      accessibilityRole="button"
      accessibilityLabel={dish.title}
    >
      <View style={styles.dishImageWrap}>
        {uri ? (
          <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} />
        ) : (
          <Ionicons name="restaurant-outline" size={34} color={Colors.textFaint} />
        )}
        <View style={styles.pill}>
          <Text style={styles.pillText}>{label(dish.section)}</Text>
        </View>
        <Pressable
          onPress={() => addToCart(dish)}
          hitSlop={8}
          style={styles.plus}
          accessibilityRole="button"
          accessibilityLabel="Add to cart"
        >
          <Ionicons name="add" size={20} color="#FFFFFF" />
        </Pressable>
      </View>
      <View style={styles.dishBody}>
        <Text style={styles.dishTitle} numberOfLines={1}>
          {dish.title}
        </Text>
        {!!dish.store && (
          <Text style={styles.dishStore} numberOfLines={1}>
            {dish.store}
          </Text>
        )}
        {!!dish.description && (
          <Text style={styles.dishDesc} numberOfLines={2}>
            {dish.description}
          </Text>
        )}
        <Text style={styles.dishPrice}>{money(dish.price, dish.currency)}</Text>
      </View>
    </Pressable>
  );
}

/** A restaurant: big photo, logo, rating, location and starting price. */
export function RestaurantCard({ restaurant, width }: { restaurant: Restaurant; width: number }) {
  const { t } = useLanguage();
  const banner = mediaUrl(restaurant.banner_url || restaurant.images[0]);
  const thumbs = restaurant.images.slice(1, 3).map((p) => mediaUrl(p)).filter(Boolean) as string[];
  return (
    <Pressable
      onPress={() => router.push({ pathname: "/restaurant/[id]", params: { id: restaurant.id } })}
      style={({ pressed }) => [styles.rest, { width }, pressed && { transform: [{ scale: 0.98 }] }]}
      accessibilityRole="button"
      accessibilityLabel={restaurant.name}
    >
      <View style={styles.restImages}>
        <Image
          source={banner ? { uri: banner } : require("../../assets/images/food/restaurant.jpg")}
          style={{ flex: 2 }}
          contentFit="cover"
          transition={200}
        />
        {thumbs.length > 0 && (
          <View style={{ flex: 1, gap: 2 }}>
            {thumbs.map((uri) => (
              <Image key={uri} source={{ uri }} style={{ flex: 1 }} contentFit="cover" />
            ))}
          </View>
        )}
        {restaurant.rating > 0 && (
          <View style={styles.rating}>
            <Ionicons name="star" size={12} color={Colors.amber} />
            <Text style={styles.ratingText}>{restaurant.rating.toFixed(1)}</Text>
          </View>
        )}
      </View>
      <View style={styles.restBody}>
        <View style={styles.restLogo}>
          {restaurant.logo_url ? (
            <Image source={{ uri: mediaUrl(restaurant.logo_url) }} style={StyleSheet.absoluteFill} />
          ) : (
            <Ionicons name="restaurant" size={20} color={Colors.primary} />
          )}
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.restName} numberOfLines={1}>
            {restaurant.name}
          </Text>
          <Text style={styles.restMeta} numberOfLines={1}>
            {restaurant.location ? `${restaurant.location} • ` : ""}
            {restaurant.item_count} {t("foodItems")}
          </Text>
        </View>
        {restaurant.min_price !== null && (
          <View style={{ alignItems: "flex-end" }}>
            <Text style={styles.fromLabel}>{t("foodFrom")}</Text>
            <Text style={styles.fromPrice}>{money(restaurant.min_price)}</Text>
          </View>
        )}
      </View>
    </Pressable>
  );
}

/** Round photo tiles of what people crave; tap to filter. */
export function CravingRow({ active, onSelect }: { active?: string; onSelect: (c?: Craving) => void }) {
  const { language } = useLanguage();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingHorizontal: 16 }}>
      {CRAVINGS.map((c) => {
        const on = active === c.key;
        return (
          <Pressable key={c.key} onPress={() => onSelect(on ? undefined : c)} style={styles.craving}>
            <View style={[styles.cravingImage, on && { borderColor: Colors.primary }]}>
              <Image source={c.image} style={StyleSheet.absoluteFill} contentFit="cover" />
            </View>
            <Text style={[styles.cravingText, on && { color: Colors.primary }]} numberOfLines={2}>
              {language === "sw" ? c.sw : c.en}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  dish: {
    backgroundColor: Colors.card,
    borderRadius: Radius.lg,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#EEF2F6",
    ...Shadow.card,
  },
  dishImageWrap: {
    aspectRatio: 4 / 3,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
  },
  pill: {
    position: "absolute",
    left: 8,
    bottom: 8,
    backgroundColor: "rgba(255,255,255,0.95)",
    borderRadius: Radius.full,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  pillText: { fontSize: 10, fontWeight: "800", color: Colors.navy },
  plus: {
    position: "absolute",
    right: 8,
    bottom: 8,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Colors.primary,
    alignItems: "center",
    justifyContent: "center",
    ...Shadow.raised,
  },
  dishBody: { padding: 10, gap: 2 },
  dishTitle: { fontSize: 14, fontWeight: "800", color: Colors.navy },
  dishStore: { fontSize: 11, fontWeight: "700", color: Colors.primary },
  dishDesc: { fontSize: 11, color: Colors.textMuted, lineHeight: 15, marginTop: 2 },
  dishPrice: { fontSize: 15, fontWeight: "900", color: Colors.primary, marginTop: 6 },
  rest: {
    backgroundColor: Colors.card,
    borderRadius: Radius.lg,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#EEF2F6",
    ...Shadow.card,
  },
  restImages: { height: 150, flexDirection: "row", gap: 2, backgroundColor: "#F1F5F9" },
  rating: {
    position: "absolute",
    top: 10,
    right: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: "#FFFFFF",
    borderRadius: Radius.full,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  ratingText: { fontSize: 12, fontWeight: "900", color: Colors.navy },
  restBody: { flexDirection: "row", alignItems: "center", gap: 10, padding: 12 },
  restLogo: {
    width: 44,
    height: 44,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: "#FFF7ED",
    alignItems: "center",
    justifyContent: "center",
    marginTop: -30,
    borderWidth: 2,
    borderColor: "#FFFFFF",
  },
  restName: { fontSize: 15, fontWeight: "900", color: Colors.navy },
  restMeta: { fontSize: 11, color: Colors.textMuted, marginTop: 2 },
  fromLabel: { fontSize: 9, fontWeight: "800", color: Colors.textFaint, textTransform: "uppercase" },
  fromPrice: { fontSize: 13, fontWeight: "900", color: Colors.primary },
  craving: { width: 76, alignItems: "center", gap: 6 },
  cravingImage: {
    width: 70,
    height: 70,
    borderRadius: 35,
    overflow: "hidden",
    borderWidth: 3,
    borderColor: "#FFFFFF",
    ...Shadow.card,
  },
  cravingText: { fontSize: 11, fontWeight: "800", color: Colors.navy, textAlign: "center" },
});
