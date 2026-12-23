import Link from "next/link";
import { JsonLd } from "@/components/json-ld";
import { RankingDisclosure } from "@/components/ranking-disclosure";
import { ScoreBadge } from "@/components/score-badge";
import { ShopPhoto } from "@/components/shop-photo";
import { keurmerkRowText } from "@/lib/shops/keurmerk-check";
import { onlineSince, shopPhotoUrl, type PublicShop } from "@/lib/shops/present";
import { SITE } from "@/lib/site";

/** A ranked list: disclosure directly above, ItemList markup, no paid entries inside. */
export function ShopList({ shops, listName, disclosure }: { shops: PublicShop[]; listName: string; disclosure?: string[] }) {
  if (shops.length === 0) {
    return <p className="text-muted-foreground">Hier staan nog geen webshops. We voegen elke week nieuwe toe.</p>;
  }
  return (
    <section className="flex flex-col gap-3" aria-label={listName}>
      <RankingDisclosure lines={disclosure} />
      <ol className="flex flex-col gap-3">
        {shops.map((s) => {
          const since = onlineSince(s.domain_first_seen);
          return (
            <li key={s.id}>
              <Link href={`/webshop/${s.slug}`} className="flex gap-4 rounded-lg border bg-card p-4 transition-colors hover:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <ScoreBadge shop={s} />
                <div className="min-w-0 flex-1 flex flex-col gap-1">
                  <span className="text-lg font-semibold leading-snug">{s.name}</span>
                  <span className="text-sm text-muted-foreground break-words">{s.domain}</span>
                  {s.description_nl && <span className="line-clamp-2">{s.description_nl}</span>}
                  <span className="text-sm text-muted-foreground">
                    {[since ? `Online sinds ${since}` : null, keurmerkRowText(s)]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </div>
                {/* From 640 px only: on a phone a second square leaves the name too little room. */}
                <ShopPhoto name={s.name} src={shopPhotoUrl(s)} variant="thumb" className="hidden sm:block" />
              </Link>
            </li>
          );
        })}
      </ol>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "ItemList",
          name: listName,
          itemListOrder: "https://schema.org/ItemListOrderDescending",
          numberOfItems: shops.length,
          itemListElement: shops.map((s, i) => ({
            "@type": "ListItem",
            position: i + 1,
            url: `${SITE.url}/webshop/${s.slug}`,
            name: s.name,
          })),
        }}
      />
    </section>
  );
}
