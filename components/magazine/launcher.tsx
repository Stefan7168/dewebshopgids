"use client";

// "Blader door de gids": the button on the plain gids page that opens the 3D magazine.
// three.js and the scene load only after the click, so the plain page stays as light as it was.
// Without WebGL the button hides itself and the reader keeps the plain page.
import { useEffect, useRef, useState } from "react";
import type { MagazineData } from "@/lib/guide/magazine";
import "./magazine.css";

function hasWebGL(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

export function MagazineLauncher({ data }: { data: MagazineData }) {
  const [open, setOpen] = useState(false);
  const [supported, setSupported] = useState(true);
  const stage = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open || !stage.current) return;
    const root = stage.current;
    const opener = button.current;
    let dispose: (() => void) | undefined;
    let cancelled = false;
    const close = () => setOpen(false);
    document.body.style.overflow = "hidden";
    import("./scene")
      .then(({ mountMagazine }) => {
        if (cancelled) return;
        root.replaceChildren();
        dispose = mountMagazine(root, data, close);
      })
      .catch(() => {
        // No WebGL after all, or the chunk failed to load: back to the plain gids.
        setSupported(false);
        close();
      });
    return () => {
      cancelled = true;
      dispose?.();
      document.body.style.overflow = "";
      opener?.focus();
    };
  }, [open, data]);

  if (!supported) return null;
  return (
    <>
      <p>
        <button
          ref={button}
          type="button"
          onClick={() => (hasWebGL() ? setOpen(true) : setSupported(false))}
          className="inline-flex min-h-11 items-center gap-2 rounded-md border border-primary px-4 font-medium text-primary hover:bg-primary hover:text-primary-foreground"
        >
          Blader door de gids
          <span aria-hidden="true">→</span>
        </button>
      </p>
      {open ? (
        <div ref={stage} className="mag3d" role="region" aria-label="De gids als tijdschrift">
          <p className="mag-loading">De gids wordt opengeslagen…</p>
        </div>
      ) : null}
    </>
  );
}
