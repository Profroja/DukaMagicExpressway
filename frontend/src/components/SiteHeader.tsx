import { BrandLogo } from "@/components/BrandLogo";
import { CustomerCart } from "@/components/CustomerCart";
import { CustomerOrders } from "@/components/CustomerOrders";
import { SmartSearch, type CatalogItem } from "@/components/SmartSearch";
import { useLanguage } from "@/lib/LanguageContext";
import { UtensilsCrossed } from "lucide-react";

/** Shortcut to the Food & Drinks section. */
function FoodLink({ compact = false }: { compact?: boolean }) {
  const { t } = useLanguage();
  return (
    <a
      href="/food"
      aria-label={t("foodNav")}
      className="flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-2 text-xs font-black text-primary transition hover:bg-primary hover:text-white"
    >
      <UtensilsCrossed className="size-4" />
      {!compact && <span className="hidden xl:inline">{t("foodNav")}</span>}
    </a>
  );
}

/** Logo + tagline, the big search box, and the cart / my orders buttons. */
export function SiteHeader({
  onSearchSelect,
}: {
  onSearchSelect: (item: CatalogItem) => boolean | void;
}) {
  const { t } = useLanguage();
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-white/95 shadow-nav backdrop-blur">
      {/* Desktop */}
      <div className="mx-auto hidden h-24 max-w-[1500px] grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-10 px-7 lg:grid">
        <a href="/" className="flex shrink-0 items-center gap-3" aria-label="NasMo home">
          <BrandLogo className="size-14 rounded-2xl" />
          <span>
            <strong className="block text-[2.1rem] font-black leading-none tracking-tight text-navy">
              Nas<em className="not-italic text-primary">Mo</em>
            </strong>
            <small className="mt-1 block text-xs font-semibold text-navy/80">
              {t("headerTagline")}
            </small>
          </span>
        </a>
        <div className="mx-auto w-full max-w-3xl">
          <SmartSearch placeholder={t("searchPlaceholder")} onSelect={onSearchSelect} />
        </div>
        <div className="flex items-center gap-2 md:gap-3">
          <FoodLink />
          <CustomerOrders />
          <CustomerCart />
        </div>
      </div>

      {/* Mobile */}
      <div className="mx-auto max-w-[1500px] px-4 py-3 lg:hidden">
        <div className="mb-3 flex items-center justify-between">
          <a href="/" className="flex shrink-0 items-center gap-2" aria-label="NasMo home">
            <BrandLogo className="size-10 rounded-xl" />
            <span>
              <strong className="block text-2xl font-black leading-none text-navy">
                Nas<em className="not-italic text-primary">Mo</em>
              </strong>
              <small className="block text-[9px] font-semibold text-navy/70">
                {t("headerTagline")}
              </small>
            </span>
          </a>
          <div className="flex items-center gap-2">
            <FoodLink compact />
            <CustomerOrders />
            <CustomerCart />
          </div>
        </div>
        <SmartSearch placeholder={t("searchPlaceholder")} compact onSelect={onSearchSelect} />
      </div>
    </header>
  );
}
