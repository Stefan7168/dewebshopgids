import { cn } from "@/lib/utils";

/**
 * A shop's photo, or a calm empty placeholder while we have none.
 * The photo source is not decided yet (owner uploads or screenshots, see DECISIONS.md 2026-12-23),
 * so every shop shows the placeholder for now. The placeholder is decorative: a porcelain tile
 * with the shop's first letter in the heading serif, hidden from screen readers.
 */
export function ShopPhoto({
  name,
  src,
  variant,
  className,
}: {
  name: string;
  src: string | null;
  variant: "hero" | "thumb";
  className?: string;
}) {
  const box = cn(
    "relative shrink-0 overflow-hidden border bg-secondary",
    variant === "hero" ? "aspect-[2/1] w-full rounded-lg" : "size-16 rounded-md",
    className,
  );
  if (src) {
    return (
      <div className={box}>
        {/* eslint-disable-next-line @next/next/no-img-element -- the host is decided with the photo source */}
        <img src={src} alt={`Foto van ${name}`} loading="lazy" decoding="async" className="size-full object-cover" />
      </div>
    );
  }
  const initial = name.trim().charAt(0).toUpperCase() || "?";
  return (
    <div className={box} aria-hidden>
      <div
        className={cn(
          "absolute border border-primary/20",
          variant === "hero" ? "inset-3 rounded-md" : "inset-1.5 rounded-[3px]",
        )}
      />
      <div className="flex size-full flex-col items-center justify-center gap-2 text-primary/40">
        <span className={cn("font-semibold leading-none [font-family:var(--font-serif),Georgia,serif]", variant === "hero" ? "text-6xl" : "text-2xl")}>
          {initial}
        </span>
        {variant === "hero" && <span className="text-sm text-muted-foreground">Nog geen foto</span>}
      </div>
    </div>
  );
}
