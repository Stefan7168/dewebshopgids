import Link from "next/link";
import type { EarnedSubScore } from "@/lib/shops/evidence-rules";
import { productCountText, SUB_SCORE_NAMES, type PublicShop } from "@/lib/shops/present";
import { scoreBreakdown } from "@/lib/shops/score-breakdown";
import { KEURMERK_FLOOR } from "@/lib/scoring/weights";

/** "Waarom deze score": the five parts, a bar per part, and the quotes behind the points. */
export function ScoreBreakdown({ shop, total, earned }: { shop: PublicShop; total: number; earned: EarnedSubScore[] }) {
  const b = scoreBreakdown(total, earned, shop.keurmerk_status === "verified");
  return (
    <section aria-labelledby="waarom-score" className="flex flex-col gap-3">
      <h2 id="waarom-score" className="text-xl font-semibold">Waarom deze score</h2>
      <p className="text-sm text-muted-foreground">
        De echtheidsscore van {total} komt uit vijf onderdelen. Bij elk onderdeel zie je wat we meten, hoeveel punten {shop.name} krijgt en
        de zin van de eigen site waarop die punten rusten.
      </p>
      <ul className="flex flex-col gap-3">
        {b.rows.map((r) => (
          <li key={r.key} className="rounded-lg border p-4 flex flex-col gap-2">
            <div className="flex justify-between gap-4 font-medium">
              <span>{SUB_SCORE_NAMES[r.key]}</span>
              <span className="shrink-0 tabular-nums">
                {r.points ?? 0} van {r.max}
              </span>
            </div>
            <div className="h-2 rounded-full bg-muted" aria-hidden>
              <div className="h-2 rounded-full bg-primary" style={{ width: `${Math.round(((r.points ?? 0) / r.max) * 100)}%` }} />
            </div>
            <p className="text-sm text-muted-foreground">{r.help}</p>
            {r.evidence.map((q) => (
              <blockquote key={q.quote} className="border-l-2 pl-3 text-sm">
                &ldquo;{q.quote}&rdquo;
                {q.url && (
                  <span className="block text-sm text-muted-foreground break-all">
                    Bron: <a href={q.url} rel="nofollow noopener" className="underline">{q.url}</a>
                  </span>
                )}
              </blockquote>
            ))}
            {r.points !== null && r.evidence.length === 0 && r.key === "scale" && (
              <p className="text-sm">{productCountText(shop.product_count_est)}, geteld op de site.</p>
            )}
            {r.points !== null && r.evidence.length === 0 && r.key === "identity" && <p className="text-sm">Het KvK-nummer staat op de site.</p>}
            {r.points === null && (
              <p className="text-sm">
                {r.key === "scale" ? "Geen punten: veel producten, of we konden ze niet tellen." : "Geen punten: hiervoor vonden we geen zin op de site."}
              </p>
            )}
          </li>
        ))}
      </ul>
      {b.note === "keurmerk_floor" && (
        <p className="text-sm text-muted-foreground">
          De onderdelen tellen op tot {b.shownSum}. Een gecontroleerd keurmerk geeft minimaal {KEURMERK_FLOOR} punten, daarom is de score {total}.
        </p>
      )}
      {b.note === "other" && (
        <p className="text-sm text-muted-foreground">
          De onderdelen tellen op tot {b.shownSum}. Het verschil met de score komt door een vaste regel uit onze methode.
        </p>
      )}
      <p className="text-sm text-muted-foreground">
        Een lage score op een onderdeel zegt niets over de kwaliteit van de producten.{" "}
        <Link href="/hoe-wij-beoordelen" className="underline">
          Zo beoordelen wij
        </Link>
      </p>
    </section>
  );
}
