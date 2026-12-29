import { createFileRoute, Link, useParams } from "@tanstack/react-router";
import { ArrowLeft, MapPin, Search, Star, UtensilsCrossed } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { TopBar } from "@/components/TopBar";
import { SiteHeader } from "@/components/SiteHeader";
import { Footer } from "@/components/Footer";
import { OrderModal } from "@/components/OrderModal";
import type { ApiProduct } from "@/components/StoreLayout";
import type { CatalogItem } from "@/components/SmartSearch";
import { DishCard } from "@/components/FoodCards";
import { useLanguage } from "@/lib/LanguageContext";
import { pageMeta } from "@/lib/seo";
import { fetchRestaurant, type Dish, type FoodSection, type Restaurant } from "@/lib/food";

export const Route = createFileRoute("/food/$restaurantId")({
  head: ({ params }) => ({
    meta: pageMeta({
      title: "Restaurant Menu - Order Food & Drinks | NasMo",
      path: `/food/${params.restaurantId}`,
    }),
  }),
  component: RestaurantPage,
});

const SECTION_ORDER: FoodSection[] = ["food", "snacks", "drinks"];

function RestaurantPage() {
  const { restaurantId } = useParams({ from: "/food/$restaurantId" });
  const { t } = useLanguage();
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [menu, setMenu] = useState<Dish[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<ApiProduct | null>(null);

  useEffect(() => {
    setLoading(true);
    fetchRestaurant(restaurantId).then((data) => {
      setRestaurant(data?.restaurant ?? null);
      setMenu(data?.menu ?? []);
      setLoading(false);
    });
  }, [restaurantId]);

  const sections = useMemo(() => {
    const q = query.trim().toLowerCase();
    const items = menu.filter(
      (d) => !q || `${d.title} ${d.description ?? ""}`.toLowerCase().includes(q),
    );
    return SECTION_ORDER.map((key) => ({ key, items: items.filter((d) => d.section === key) })).filter(
      (s) => s.items.length > 0,
    );
  }, [menu, query]);

  const label = (key: FoodSection) =>
    key === "drinks" ? t("foodSectionDrinks") : key === "snacks" ? t("foodSectionSnacks") : t("foodSectionFood");

  const handleSearchSelect = (item: CatalogItem) => {
    if (item.tag === "service") return false;
    setSelected(item as ApiProduct);
    return true;
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <TopBar />
      <SiteHeader onSearchSelect={handleSearchSelect} />
      <main className="mx-auto max-w-[1500px] px-4 py-5 lg:px-7">
        <Link
          to="/food"
          className="mb-4 inline-flex items-center gap-1.5 text-sm font-black text-primary hover:underline"
        >
          <ArrowLeft className="size-4" /> {t("foodBack")}
        </Link>

        {loading ? (
          <p className="py-20 text-center text-sm text-muted-foreground">{t("foodLoading")}</p>
        ) : !restaurant ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl bg-muted/50 py-20 text-center">
            <UtensilsCrossed className="size-10 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">{t("foodNotFound")}</p>
          </div>
        ) : (
          <>
            <section className="relative overflow-hidden rounded-3xl bg-navy shadow-card">
              <img
                src={restaurant.banner_url || "/food/restaurant.jpg"}
                alt={restaurant.name}
                className="absolute inset-0 h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#0b1730] via-[#0b1730]/60 to-transparent" />
              <div className="relative flex min-h-[260px] items-end gap-4 p-6 sm:min-h-[320px] sm:p-10">
                <div className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border-4 border-white bg-orange-50 shadow-lg sm:size-24">
                  {restaurant.logo_url ? (
                    <img src={restaurant.logo_url} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <UtensilsCrossed className="size-9 text-primary" />
                  )}
                </div>
                <div className="min-w-0 text-white">
                  <h1 className="text-2xl font-black sm:text-4xl">{restaurant.name}</h1>
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm font-semibold text-white/85">
                    {restaurant.rating > 0 && (
                      <span className="flex items-center gap-1">
                        <Star className="size-4 fill-amber-400 text-amber-400" />
                        {restaurant.rating.toFixed(1)} ({restaurant.rating_count})
                      </span>
                    )}
                    {restaurant.location && (
                      <span className="flex items-center gap-1">
                        <MapPin className="size-4" /> {restaurant.location}
                      </span>
                    )}
                    <span>
                      {restaurant.item_count} {t("foodItems")}
                    </span>
                  </div>
                  {restaurant.description && (
                    <p className="mt-2 line-clamp-2 max-w-2xl text-sm text-white/75">
                      {restaurant.description}
                    </p>
                  )}
                </div>
              </div>
            </section>

            <div className="sticky top-0 z-10 -mx-4 mt-6 flex flex-wrap items-center gap-2 bg-background/95 px-4 py-3 backdrop-blur lg:-mx-7 lg:px-7">
              <h2 className="mr-2 text-xl font-black text-navy">{t("foodMenu")}</h2>
              {sections.map((s) => (
                <a
                  key={s.key}
                  href={`#menu-${s.key}`}
                  className="rounded-full bg-muted px-4 py-1.5 text-xs font-black text-navy transition hover:bg-primary hover:text-white"
                >
                  {label(s.key)} ({s.items.length})
                </a>
              ))}
              <label className="ml-auto flex w-full items-center gap-2 rounded-full border border-border bg-card px-3 py-2 sm:w-72">
                <Search className="size-4 text-muted-foreground" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t("foodSearch")}
                  className="w-full bg-transparent text-sm outline-none"
                />
              </label>
            </div>

            {sections.map((s) => (
              <section key={s.key} id={`menu-${s.key}`} className="scroll-mt-20 pt-6">
                <h3 className="mb-4 text-lg font-black text-navy">{label(s.key)}</h3>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 sm:gap-4">
                  {s.items.map((d) => (
                    <DishCard key={d.id} dish={d} onOrder={setSelected} />
                  ))}
                </div>
              </section>
            ))}
            {sections.length === 0 && (
              <p className="py-12 text-center text-sm text-muted-foreground">{t("foodNoMatch")}</p>
            )}
          </>
        )}
      </main>
      <Footer />
      <OrderModal product={selected} open={selected !== null} onClose={() => setSelected(null)} />
    </div>
  );
}
