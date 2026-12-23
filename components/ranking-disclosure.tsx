import Link from "next/link";
import { rankingExplanation } from "@/lib/shops/present";

// Directly above every ranked list (art. 6:193e lid 2 BW, CLAUDE.md section 7).
export function RankingDisclosure({ lines = rankingExplanation() }: { lines?: string[] }) {
  return (
    <details className="text-sm">
      <summary className="inline-flex min-h-11 cursor-pointer items-center gap-2 font-medium text-primary underline-offset-4 hover:underline">Hoe is deze volgorde bepaald?</summary>
      <div className="mb-2 flex flex-col gap-2 border-l-2 border-primary/40 pl-4 text-muted-foreground">
        {lines.map((line) => (
          <p key={line}>{line}</p>
        ))}
        <Link href="/hoe-wij-beoordelen" className="underline">
          Meer over hoe wij beoordelen
        </Link>
      </div>
    </details>
  );
}
