import { createFileRoute } from "@tanstack/react-router";
import { Search, UtensilsCrossed } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { TopBar } from "@/components/TopBar";
import { SiteHeader } from "@/components/SiteHeader";
import { Footer } from "@/components/Footer";
import { OrderModal } from "@/components/OrderModal";
import type { ApiProduct } from "@/components/StoreLayout";
import type { CatalogItem } from "@/components/SmartSearch";
import { CravingTiles, DishCard, FoodEmpty, FoodHero, RestaurantCard } from "@/components/FoodCards";
import { useLanguage } from "@/lib/LanguageContext";
import { absolute, pageMeta } from "@/lib/seo";
import { fetchFood, matchesCraving, type Craving, type Dish, type FoodSection, type Restaurant } from "@/lib/food";

export const Route = createFileRoute("/food/")({
  head: () => ({
    meta: pageMeta({
      title: "Food & Drinks Delivery in Tanzania - Order from Restaurants | NasMo",
      description:
        "Order meals, snacks and drinks from restaurants and cafés near you on NasMo, with fast delivery across Tanzania. Agiza vyakula na vinywaji, tunakuletea.",
      path: "/food",
    }),
    links: [{ rel: "canonical", href: absolute("/food") }],
  }),
  component: FoodPage,
});

function FoodPage() {
  const { t } = useLanguage();
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [dishes, setDishes] = useState<Dish[]>([]);
  const [loading, setLoading] = useState(true);
  const [craving, setCraving] = useState<Craving | undefined>();
  const [section, setSection] = useState<FoodSection | "all">("all");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<ApiProduct | null>(null);

  useEffect(() => {
    fetchFood().then((data) => {
      setRestaurants(data.restaurants);
      setDishes(data.dishes);
      setLoading(false);
    });
  }, []);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return dishes.filter(
      (d) =>
        (section === "all" || d.section === section) &&
        matchesCraving(d, craving) &&
        (!q || `${d.title} ${d.store ?? ""} ${d.description ?? ""}`.toLowerCase().includes(q)),
    );
  }, [dishes, section, craving, query]);

  const handleSearchSelect = (item: CatalogItem) => {
    if (item.tag === "service") return false;
    setSelected(item as ApiProduct);
    return true;
  };

  const tabs: { key: FoodSection | "all"; label: string }[] = [
    { key: "all", label: t("foodAll") },
    { key: "food", label: t("foodSectionFood") },
    { key: "drinks", label: t("foodSectionDrinks") },
    { key: "snacks", label: t("foodSectionSnacks") },
  ];

  return (
    <div className="min-h-screen bg-background text-foreground">
      <TopBar />
      <SiteHeader onSearchSelect={handleSearchSelect} />
      <main className="mx-auto max-w-[1500px] space-y-10 px-4 py-5 lg:px-7">
        <FoodHero>
          <label className="mt-6 flex max-w-md items-center gap-2 rounded-full bg-white px-4 py-3 shadow-lg">
            <Search className="size-5 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("foodSearch")}
              className="w-full bg-transparent text-sm font-semibold text-navy outline-none placeholder:text-muted-foreground"
            />
          </label>
        </FoodHero>

        <section>
          <h2 className="mb-4 text-2xl font-black text-navy">{t("foodCravings")}</h2>
          <CravingTiles active={craving?.key} onSelect={setCraving} />
        </section>

        {!craving && (
        <section>
          <h2 className="relative mb-5 pb-2 text-2xl font-black text-navy">
            {t("foodRestaurants")}
            <span className="absolute bottom-0 left-0 h-1.5 w-20 rounded-full bg-primary" />
          </h2>
          {loading ? (
            <p className="py-10 text-center text-sm text-muted-foreground">{t("foodLoading")}</p>
          ) : restaurants.length === 0 ? (
            <FoodEmpty />
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {restaurants.map((r) => (
                <RestaurantCard key={r.id} restaurant={r} />
              ))}
            </div>
          )}
        </section>
        )}

        {dishes.length > 0 && (
          <section>
            <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
              <h2 className="relative pb-2 text-2xl font-black text-navy">
                {t("foodPopularDishes")}
                <span className="absolute bottom-0 left-0 h-1.5 w-20 rounded-full bg-primary" />
              </h2>
              <div className="flex gap-2 overflow-x-auto">
                {tabs.map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setSection(tab.key)}
                    className={`shrink-0 rounded-full px-4 py-2 text-xs font-black transition ${section === tab.key ? "bg-primary text-white shadow" : "bg-muted text-navy hover:bg-orange-100"}`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
            {shown.length === 0 ? (
              <div className="flex flex-col items-center gap-2 rounded-2xl bg-muted/50 py-12 text-center">
                <UtensilsCrossed className="size-8 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">{t("foodNoMatch")}</p>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 sm:gap-4">
                {shown.map((d) => (
                  <DishCard key={d.id} dish={d} onOrder={setSelected} />
                ))}
              </div>
            )}
          </section>
        )}
      </main>
      <Footer />
      <OrderModal product={selected} open={selected !== null} onClose={() => setSelected(null)} />
    </div>
  );
}
