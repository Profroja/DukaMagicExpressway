import type { ApiProduct } from "@/components/StoreLayout";

/** Menu section a dish is shown under. */
export type FoodSection = "food" | "drinks" | "snacks";

export type Dish = ApiProduct & { section: FoodSection; store_id: string };

export type Restaurant = {
  id: string;
  name: string;
  description: string;
  logo_url: string;
  banner_url: string;
  location: string;
  rating: number;
  rating_count: number;
  item_count: number;
  min_price: number | null;
  has_drinks: boolean;
  images: string[];
};

export async function fetchFood(): Promise<{ restaurants: Restaurant[]; dishes: Dish[] }> {
  try {
    const res = await fetch("/api/food/");
    if (!res.ok) return { restaurants: [], dishes: [] };
    const data = await res.json();
    return { restaurants: data.restaurants ?? [], dishes: data.dishes ?? [] };
  } catch {
    return { restaurants: [], dishes: [] };
  }
}

export async function fetchRestaurant(
  id: string,
): Promise<{ restaurant: Restaurant; menu: Dish[] } | null> {
  try {
    const res = await fetch(`/api/food/${encodeURIComponent(id)}/`);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

/** Craving tiles: a photo, a label in both languages, and words matched in dish names. */
export type Craving = { key: string; image: string; en: string; sw: string; words: string[] };

export const CRAVINGS: Craving[] = [
  { key: "burgers", image: "/food/burgers.jpg", en: "Burgers", sw: "Baga", words: ["burger", "baga"] },
  { key: "pizza", image: "/food/pizza.jpg", en: "Pizza", sw: "Piza", words: ["pizza", "piza"] },
  { key: "chicken", image: "/food/chicken.jpg", en: "Chicken", sw: "Kuku", words: ["chicken", "kuku", "wings"] },
  { key: "chips", image: "/food/chips.jpg", en: "Chips & Fries", sw: "Chipsi", words: ["chips", "chipsi", "fries", "mayai"] },
  { key: "grill", image: "/food/grill.jpg", en: "Nyama Choma & Grill", sw: "Nyama Choma", words: ["nyama", "choma", "grill", "bbq", "mshikaki", "beef", "goat", "mbuzi"] },
  { key: "curries", image: "/food/curries.jpg", en: "Pilau, Rice & Stews", sw: "Pilau na Wali", words: ["pilau", "rice", "wali", "biriani", "biryani", "curry", "stew", "mchuzi", "ugali"] },
  { key: "seafood", image: "/food/seafood.jpg", en: "Fish & Seafood", sw: "Samaki", words: ["fish", "samaki", "prawn", "shrimp", "kamba", "octopus", "pweza", "seafood"] },
  { key: "pasta", image: "/food/pasta.jpg", en: "Pasta & Noodles", sw: "Pasta", words: ["pasta", "spaghetti", "noodle", "tambi"] },
  { key: "salads", image: "/food/salads.jpg", en: "Healthy & Salads", sw: "Saladi", words: ["salad", "saladi", "bowl", "vegan", "vegetable", "mboga"] },
  { key: "breakfast", image: "/food/breakfast.jpg", en: "Breakfast", sw: "Kifungua Kinywa", words: ["breakfast", "chapati", "mandazi", "pancake", "chai", "egg", "yai"] },
  { key: "desserts", image: "/food/desserts.jpg", en: "Cakes & Desserts", sw: "Keki na Vitamu", words: ["cake", "keki", "dessert", "donut", "ice cream", "aiskrimu", "sweet"] },
  { key: "juices", image: "/food/juices.jpg", en: "Fresh Juices", sw: "Juisi", words: ["juice", "juisi", "smoothie", "shake", "passion", "embe", "mango"] },
  { key: "coffee", image: "/food/coffee.jpg", en: "Coffee & Tea", sw: "Kahawa na Chai", words: ["coffee", "kahawa", "tea", "chai", "latte", "cappuccino"] },
  { key: "cocktails", image: "/food/cocktails.jpg", en: "Mocktails & Drinks", sw: "Vinywaji Baridi", words: ["mocktail", "cocktail", "soda", "drink", "kinywaji", "water", "maji"] },
];

export function matchesCraving(dish: Dish, craving: Craving | undefined) {
  if (!craving) return true;
  const text = `${dish.title} ${dish.description ?? ""}`.toLowerCase();
  return craving.words.some((w) => text.includes(w));
}

export function formatPrice(amount: number | string, currency = "TZS") {
  return `${currency} ${Number(amount).toLocaleString()}`;
}
