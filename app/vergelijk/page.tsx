import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageLoading } from "@/components/page-loading";
import { ScoreBadge } from "@/components/score-badge";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { compareCandidates, compareFacts, compareHref, compareSlug } from "@/lib/shops/compare";
import { getCategories, getPublishedShops } from "@/lib/shops/data";
import { getEarnedSubScores } from "@/lib/shops/evidence";
import type { EarnedSubScore } from "@/lib/shops/evidence-rules";
import { scoreDisplay, SUB_SCORE_NAMES, type PublicShop } from "@/lib/shops/present";
import { scoreBreakdown } from "@/lib/shops/score-breakdown";

// Any pair of shops makes a URL, so none of them belong in the index.
export const metadata: Metadata = {
  title: "Vergelijk twee webshops",
  description: "Zet twee webshops naast elkaar: echtheidsscore, keurmerk, hoe lang ze online zijn en hoeveel producten ze verkopen.",
  robots: { index: false, follow: true },
};

type Props = { searchParams: Promise<{ a?: string | string[]; b?: string | string[] }> };

const selectClass = "h-11 w-full min-w-0 rounded-md border bg-background px-3 text-foreground";

function Picker({ a, b, shops, all }: { a: PublicShop | null; b: PublicShop | null; shops: PublicShop[]; all: PublicShop[] }) {
  return (
    <form action="/vergelijk" method="get" className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
      <label className="flex flex-col gap-1 text-sm">
        Eerste webshop
        <select name="a" defaultValue={a?.slug ?? ""} className={selectClass} required>
          <option value="" disabled>
            Kies een webshop
          </option>
          {all.map((s) => (
            <option key={s.id} value={s.slug}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Tweede webshop
        <select name="b" defaultValue={b?.slug ?? ""} className={selectClass} required>
          <option value="" disabled>
            Kies een webshop
          </option>
          {shops.map((s) => (
            <option key={s.id} value={s.slug}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" className="h-11 rounded-md bg-primary px-4 font-medium text-primary-foreground hover:bg-primary/90">
        Vergelijk
      </button>
    </form>
  );
}

function Row({ label, values }: { label: string; values: [string, string] }) {
  return (
    <div className="border-b py-3 last:border-b-0">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="mt-1 grid grid-cols-2 gap-4 text-sm">
        <span className="break-words">{values[0]}</span>
        <span className="break-words">{values[1]}</span>
      </dd>
    </div>
  );
}

/** Points per part, only where we can show the parts (a numeric score with stored evidence). */
function partPoints(shop: PublicShop, earned: EarnedSubScore[]): Map<string, string> | null {
  const d = scoreDisplay(shop);
  if (d.kind !== "number" || earned.length === 0) return null;
  return new Map(scoreBreakdown(d.value, earned, shop.keurmerk_status === "verified").rows.map((r) => [r.key, `${r.points ?? 0} van ${r.max}`]));
}

async function Comparison({ searchParams }: Props) {
  const params = await searchParams;
  const [shops, categories] = await Promise.all([getPublishedShops(), getCategories()]);
  const a = shops.find((s) => s.slug === compareSlug(params.a)) ?? null;
  const bSlug = compareSlug(params.b);
  const b = a && bSlug !== a.slug ? (shops.find((s) => s.slug === bSlug) ?? null) : null;

  if (!a || !b) {
    return (
      <>
        <p>Kies twee webshops om ze naast elkaar te zien. Heb je de eerste al gekozen, dan staan bij de tweede alleen shops uit dezelfde hoofdcategorie.</p>
        <Picker a={a} b={b} shops={compareCandidates(a, shops, categories)} all={compareCandidates(null, shops, categories)} />
        {shops.length === 0 && <p className="text-muted-foreground">Er staan nog geen webshops op de site.</p>}
      </>
    );
  }

  const [earnedA, earnedB] = await Promise.all([getEarnedSubScores(a.id), getEarnedSubScores(b.id)]);
  const factsA = compareFacts(a, categories);
  const factsB = new Map(compareFacts(b, categories));
  const partsA = partPoints(a, earnedA);
  const partsB = partPoints(b, earnedB);
  const keys = Object.keys(SUB_SCORE_NAMES) as (keyof typeof SUB_SCORE_NAMES)[];

  return (
    <>
      <div className="grid grid-cols-2 gap-4">
        {[a, b].map((s) => (
          <div key={s.id} className="flex min-w-0 flex-col gap-2">
            <ScoreBadge shop={s} />
            <Link href={`/webshop/${s.slug}`} className="font-semibold underline break-words">
              {s.name}
            </Link>
            <span className="text-xs text-muted-foreground break-all">{s.domain}</span>
            <a
              href={`/go/${s.slug}`}
              rel="sponsored nofollow"
              className="inline-flex h-11 items-center justify-center rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary/90"
            >
              Naar de webshop
            </a>
          </div>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">
        Wij ontvangen soms een vergoeding als je via onze links iets koopt. Dat heeft geen invloed op de score.
      </p>
      <section aria-labelledby="feiten" className="flex flex-col gap-1">
        <h2 id="feiten" className="text-xl font-semibold">Feiten</h2>
        <dl>
          {factsA.map(([k, v]) => (
            <Row key={k} label={k} values={[v, factsB.get(k) ?? "Onbekend"]} />
          ))}
        </dl>
      </section>
      {(partsA || partsB) && (
        <section aria-labelledby="onderdelen" className="flex flex-col gap-1">
          <h2 id="onderdelen" className="text-xl font-semibold">Punten per onderdeel</h2>
          <dl>
            {keys.map((k) => (
              <Row key={k} label={SUB_SCORE_NAMES[k]} values={[partsA?.get(k) ?? "Niet beschikbaar", partsB?.get(k) ?? "Niet beschikbaar"]} />
            ))}
          </dl>
          <p className="text-sm text-muted-foreground">
            Op de pagina van elke webshop zie je de zinnen van zijn eigen site waarop de punten rusten.
          </p>
        </section>
      )}
      <p className="text-sm text-muted-foreground">
        De echtheidsscore zegt hoe sterk een shop zelf maakt of ontwerpt, niet hoe goed de producten bij jou passen.{" "}
        <Link href="/hoe-wij-beoordelen" className="underline">
          Zo beoordelen wij
        </Link>
      </p>
      <p className="text-sm">
        <Link href={compareHref(a.slug)} rel="nofollow" className="underline">
          Vergelijk {a.name} met een andere webshop
        </Link>
      </p>
    </>
  );
}

export default function ComparePage(props: Props) {
  return (
    <div className="min-h-screen flex flex-col">
      <SiteHeader />
      <main className="flex-1 w-full max-w-3xl mx-auto px-4 py-8 flex flex-col gap-6">
        <h1 className="text-2xl font-bold">Vergelijk twee webshops</h1>
        <Suspense fallback={<PageLoading />}>
          <Comparison {...props} />
        </Suspense>
      </main>
      <SiteFooter />
    </div>
  );
}
