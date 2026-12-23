"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

/** Read-only code with a copy button: copying from a small text box is hard on a phone. */
export function CopyCode({ code, label }: { code: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      <textarea readOnly aria-label={label} rows={4} className="w-full rounded-md border p-3 font-mono text-sm" defaultValue={code} onFocus={(e) => e.currentTarget.select()} />
      <Button
        type="button"
        variant="outline"
        className="h-11 self-start"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(code);
            setCopied(true);
            setTimeout(() => setCopied(false), 3000);
          } catch {
            setCopied(false);
          }
        }}
      >
        {copied ? "Gekopieerd" : "Kopieer de code"}
      </Button>
      <p role="status" className="sr-only">
        {copied ? "De code is gekopieerd." : ""}
      </p>
    </div>
  );
}
