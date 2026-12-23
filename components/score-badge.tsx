import { scoreDisplay, type PublicShop } from "@/lib/shops/present";
import { cn } from "@/lib/utils";

export function ScoreBadge({ shop, size = "sm" }: { shop: Pick<PublicShop, "score" | "score_label" | "status">; size?: "sm" | "lg" }) {
  const d = scoreDisplay(shop);
  if (d.kind === "number") {
    // A Delft tile: blue frame with an inner line, the score in the heading serif.
    return (
      <div
        className={cn(
          "shrink-0 self-start rounded-md border-2 border-primary bg-card p-[3px] text-primary",
          size === "lg" ? "min-w-20" : "min-w-14",
        )}
      >
        <div
          className={cn(
            "flex flex-col items-center justify-center rounded-[3px] border border-primary/40 px-2 font-semibold leading-none [font-family:var(--font-serif),Georgia,serif]",
            size === "lg" ? "h-[4.25rem] text-4xl" : "h-12 text-2xl",
          )}
        >
          <span>{d.value}</span>
          {size === "lg" ? (
            <span aria-hidden className="mt-1 font-sans text-[0.6875rem] font-normal leading-none text-muted-foreground">van 100</span>
          ) : null}
          <span className="sr-only"> van 100</span>
        </div>
      </div>
    );
  }
  const text = d.kind === "label" ? d.text : d.kind === "pending" ? "In beoordeling" : "Nog geen score";
  return (
    <div className={cn("shrink-0 rounded-lg border text-xs text-muted-foreground flex items-center justify-center text-center px-2", size === "lg" ? "h-20 max-w-32" : "h-14 max-w-24")}>
      {text}
    </div>
  );
}
