import { Link } from "@tanstack/react-router";
import { ArrowRight, Clock, MapPin, Plus, ShoppingCart, Star, UtensilsCrossed, Zap } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { addToCart } from "@/lib/customerCart";
import { useLanguage } from "@/lib/LanguageContext";
import {
  CRAVINGS,
  fetchFood,
  formatPrice,
  type Craving,
  type Dish,
  type Restaurant,
} from "@/lib/food";

/** A dish or drink on a menu: big photo, name, price, order and add-to-cart. */
export function DishCard({ dish, onOrder }: { dish: Dish; onOrder: (d: Dish) => void }) {
  const { t } = useLanguage();
  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-card transition hover:-translate-y-1 hover:shadow-card-hover">
      <div className="relative aspect-[4/3] overflow-hidden bg-muted">
        {dish.image_url ? (
          <img
            src={dish.image_url}
            alt={dish.title}
            loading="lazy"
            className="h-full w-full object-cover transition duration-500 group-hover:scale-110"
          />
        ) : (
          <div className="flex h-full items-center justify-center bg-gradient-to-br from-orange-100 to-amber-50">
            <UtensilsCrossed className="size-10 text-primary/60" />
          </div>
        )}
        <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/50 to-transparent" />
        {dish.sale && (
          <span className="absolute left-3 top-3 rounded-full bg-sale px-2.5 py-1 text-[11px] font-black text-sale-foreground">
            {dish.sale}
          </span>
        )}
        <span className="absolute bottom-2 left-3 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-black text-navy">
          {dish.section === "drinks"
            ? t("foodSectionDrinks")
            : dish.section === "snacks"
              ? t("foodSectionSnacks")
              : t("foodSectionFood")}
        </span>
        <button
          type="button"
          aria-label={t("addToCart")}
          onClick={() => addToCart(dish)}
          className="absolute bottom-2 right-3 flex size-9 items-center justify-center rounded-full bg-primary text-white shadow-lg transition hover:scale-110"
        >
          <Plus className="size-5" />
        </button>
      </div>
      <div className="flex flex-1 flex-col p-3.5">
        <h3 className="line-clamp-1 text-[15px] font-extrabold text-navy">{dish.title}</h3>
        {dish.store && (
          <p className="mt-0.5 truncate text-[11px] font-bold text-primary">{dish.store}</p>
        )}
        {dish.description && (
          <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
            {dish.description}
          </p>
        )}
        <div className="mt-auto pt-3">
          <div className="flex items-baseline gap-2">
            <span className="text-lg font-black text-primary">
              {formatPrice(dish.price, dish.currency)}
            </span>
            {dish.discount && (
              <span className="text-[11px] text-muted-foreground line-through">
                {formatPrice(dish.discount, dish.currency)}
              </span>
            )}
          </div>
          <div className="mt-2.5 grid grid-cols-2 gap-2">
            <Button
              variant="outline"
              className="h-9 min-w-0 px-1 text-[11px] sm:text-xs"
              onClick={() => onOrder(dish)}
            >
              <Zap className="size-3.5" /> {t("orderNow")}
            </Button>
            <Button className="h-9 min-w-0 px-1 text-[11px] sm:text-xs" onClick={() => addToCart(dish)}>
              <ShoppingCart className="size-3.5" /> {t("addToCart")}
            </Button>
          </div>
        </div>
      </div>
    </article>
  );
}

/** A restaurant: photo collage of its menu, rating, location, starting price. */
export function RestaurantCard({ restaurant }: { restaurant: Restaurant }) {
  const { t } = useLanguage();
  const [main, ...rest] = restaurant.images.length
    ? restaurant.images
    : [restaurant.banner_url || "/food/restaurant.jpg"];
  return (
    <Link
      to="/food/$restaurantId"
      params={{ restaurantId: restaurant.id }}
      className="group block overflow-hidden rounded-2xl border border-border bg-card shadow-card transition hover:-translate-y-1 hover:shadow-card-hover"
    >
      <div className="relative grid h-44 grid-cols-3 gap-0.5 overflow-hidden bg-muted">
        <img
          src={restaurant.banner_url || main}
          alt={restaurant.name}
          loading="lazy"
          className={`h-full w-full object-cover transition duration-500 group-hover:scale-105 ${rest.length ? "col-span-2" : "col-span-3"}`}
        />
        {rest.length > 0 && (
          <div className="grid gap-0.5">
            {rest.slice(0, 2).map((src) => (
              <img key={src} src={src} alt="" loading="lazy" className="h-full w-full object-cover" />
            ))}
          </div>
        )}
        {restaurant.rating > 0 && (
          <span className="absolute right-3 top-3 flex items-center gap-1 rounded-full bg-white/95 px-2 py-1 text-xs font-black text-navy shadow">
            <Star className="size-3.5 fill-amber-400 text-amber-400" />
            {restaurant.rating.toFixed(1)}
          </span>
        )}
      </div>
      <div className="flex items-center gap-3 p-4">
        <div className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border-2 border-white bg-orange-50 shadow -mt-10 relative">
          {restaurant.logo_url ? (
            <img src={restaurant.logo_url} alt="" className="h-full w-full object-cover" />
          ) : (
            <UtensilsCrossed className="size-5 text-primary" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-base font-black text-navy">{restaurant.name}</h3>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] font-semibold text-muted-foreground">
            {restaurant.location && (
              <span className="flex items-center gap-1">
                <MapPin className="size-3" /> {restaurant.location}
              </span>
            )}
            <span className="flex items-center gap-1">
              <Clock className="size-3" /> {restaurant.item_count} {t("foodItems")}
            </span>
          </div>
        </div>
        <div className="text-right">
          {restaurant.min_price !== null && (
            <>
              <p className="text-[10px] font-bold uppercase text-muted-foreground">{t("foodFrom")}</p>
              <p className="text-sm font-black text-primary">
                {formatPrice(restaurant.min_price)}
              </p>
            </>
          )}
        </div>
      </div>
    </Link>
  );
}

/** Round photo tiles for what people crave; click to filter the menu. */
export function CravingTiles({
  active,
  onSelect,
}: {
  active?: string | undefined;
  onSelect: (c: Craving | undefined) => void;
}) {
  const { lang } = useLanguage();
  return (
    <div className="-mx-1 flex gap-4 overflow-x-auto px-1 pb-2 [scrollbar-width:none]">
      {CRAVINGS.map((c) => {
        const on = active === c.key;
        return (
          <button
            key={c.key}
            type="button"
            onClick={() => onSelect(on ? undefined : c)}
            className="group flex w-24 shrink-0 flex-col items-center gap-2 sm:w-28"
          >
            <span
              className={`block size-20 overflow-hidden rounded-full border-4 shadow-card transition sm:size-24 ${on ? "border-primary scale-105" : "border-white group-hover:border-primary/40"}`}
            >
              <img
                src={c.image}
                alt=""
                loading="lazy"
                className="h-full w-full object-cover transition duration-500 group-hover:scale-110"
              />
            </span>
            <span
              className={`text-center text-xs font-extrabold leading-tight ${on ? "text-primary" : "text-navy"}`}
            >
              {lang === "sw" ? c.sw : c.en}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Big photo banner that opens the food section. */
export function FoodHero({ children }: { children?: React.ReactNode }) {
  const { t } = useLanguage();
  return (
    <section className="relative overflow-hidden rounded-3xl bg-navy shadow-card">
      <div className="absolute inset-0 grid grid-cols-2 md:grid-cols-4">
        {["/food/hero.jpg", "/food/pizza.jpg", "/food/juices.jpg", "/food/grill.jpg"].map((src, i) => (
          <img
            key={src}
            src={src}
            alt=""
            className={`h-full w-full object-cover ${i > 1 ? "hidden md:block" : ""}`}
          />
        ))}
      </div>
      <div className="absolute inset-0 bg-gradient-to-r from-[#0b1730]/95 via-[#0b1730]/80 to-[#0b1730]/30" />
      <div className="relative max-w-2xl px-6 py-10 sm:px-10 sm:py-14">
        <span className="inline-flex items-center gap-2 rounded-full bg-primary px-3.5 py-1.5 text-xs font-black text-white">
          <UtensilsCrossed className="size-3.5" /> {t("foodHeroBadge")}
        </span>
        <h1 className="mt-4 text-3xl font-black leading-tight text-white sm:text-5xl">
          {t("foodHeroTitle")}
          <span className="block text-primary">{t("foodHeroAccent")}</span>
        </h1>
        <p className="mt-3 max-w-lg text-sm leading-relaxed text-white/80 sm:text-base">
          {t("foodHeroText")}
        </p>
        {children}
      </div>
    </section>
  );
}

/** Home page teaser: banner, cravings, top restaurants and dishes. */
export function FoodSection({ onOrder }: { onOrder: (d: Dish) => void }) {
  const { t, lang } = useLanguage();
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [dishes, setDishes] = useState<Dish[]>([]);

  useEffect(() => {
    fetchFood().then((data) => {
      setRestaurants(data.restaurants);
      setDishes(data.dishes);
    });
  }, []);

  return (
    <section id="food" className="pb-10">
      <div className="flex items-end justify-between gap-3">
        <h2 className="relative pb-2 text-3xl font-black text-navy">
          {t("foodHeading")} <span className="text-primary">{t("foodHeadingAccent")}</span>
          <span className="absolute bottom-0 left-0 h-1.5 w-24 rounded-full bg-primary" />
        </h2>
        <Link
          to="/food"
          className="flex items-center gap-1.5 text-sm font-black text-primary hover:underline"
        >
          {t("viewAll")} <ArrowRight className="size-4" />
        </Link>
      </div>
      <p className="mt-3 text-sm text-muted-foreground">{t("foodSubtitle")}</p>

      <Link to="/food" className="mt-5 block">
        <div className="grid grid-cols-3 gap-2 overflow-hidden rounded-3xl sm:grid-cols-6">
          {CRAVINGS.slice(0, 6).map((c, i) => (
            <div
              key={c.key}
              className={`group relative aspect-square overflow-hidden ${i > 2 ? "hidden sm:block" : ""}`}
            >
              <img
                src={c.image}
                alt=""
                loading="lazy"
                className="h-full w-full object-cover transition duration-700 group-hover:scale-110"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
              <span className="absolute bottom-3 left-3 text-sm font-black text-white drop-shadow sm:text-base">
                {lang === "sw" ? c.sw : c.en}
              </span>
            </div>
          ))}
        </div>
      </Link>

      {restaurants.length > 0 ? (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {restaurants.slice(0, 3).map((r) => (
            <RestaurantCard key={r.id} restaurant={r} />
          ))}
        </div>
      ) : (
        <FoodEmpty />
      )}
      {dishes.length > 0 && (
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
          {dishes.slice(0, 6).map((d) => (
            <DishCard key={d.id} dish={d} onOrder={onOrder} />
          ))}
        </div>
      )}
      <div className="mt-6 text-center">
        <Link to="/food">
          <Button className="h-11 rounded-full px-6 text-sm font-black">
            <UtensilsCrossed className="size-4" /> {t("foodBrowse")}
          </Button>
        </Link>
      </div>
    </section>
  );
}

/** Shown while no restaurant has a menu yet: invites restaurants to join. */
export function FoodEmpty() {
  const { t } = useLanguage();
  return (
    <div className="mt-6 flex flex-col items-center gap-3 rounded-2xl border border-dashed border-primary/40 bg-orange-50/60 px-6 py-10 text-center">
      <UtensilsCrossed className="size-10 text-primary" />
      <p className="max-w-md text-sm font-semibold text-navy">{t("foodNoRestaurants")}</p>
      <p className="text-xs text-muted-foreground">{t("foodJoin")}</p>
      <a href="/register">
        <Button variant="outline" className="rounded-full">
          {t("foodJoinButton")}
        </Button>
      </a>
    </div>
  );
}
