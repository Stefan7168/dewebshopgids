import { cn } from "@/lib/utils";

/**
 * A shop's photo, or a calm empty placeholder while we have none.
 * The photo source is not decided yet (owner uploads or screenshots, see DECISIONS.md 2026-12-23),
 * so every shop shows the placeholder for now. The placeholder is decorative and hidden from screen
 * readers: a low strip on the shop page, a porcelain tile with the first letter in lists.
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
  if (!src && variant === "hero") {
    // Without a photo the hero is a low, quiet strip, so it does not push the facts and the
    // "Naar de webshop" button down the page.
    const initial = name.trim().charAt(0).toUpperCase() || "?";
    return (
      <div className="flex h-16 w-full items-center gap-3 rounded-lg border border-dashed bg-secondary/50 px-4" aria-hidden>
        <span className="text-2xl font-semibold leading-none text-primary/40 [font-family:var(--font-serif),Georgia,serif]">{initial}</span>
        <span className="text-sm text-muted-foreground">Nog geen foto</span>
      </div>
    );
  }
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
      <div className="absolute inset-1.5 rounded-[3px] border border-primary/20" />
      <div className="flex size-full items-center justify-center text-primary/40">
        <span className="text-2xl font-semibold leading-none [font-family:var(--font-serif),Georgia,serif]">{initial}</span>
      </div>
    </div>
  );
}
