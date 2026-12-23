"use client";

import { useActionState, useState } from "react";
import { requestClaim, submitDescription, submitPhoto, type FormState } from "@/app/beheer/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DESCRIPTION_MAX } from "@/lib/claims/core";
import { ACCEPTED_TYPES, MIN_HEIGHT, MIN_WIDTH } from "@/lib/photos/core";

export function ClaimRequestForm({ slug, domain }: { slug: string; domain: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(requestClaim, null);
  if (state?.ok) {
    return (
      <div role="status" className="flex flex-col gap-1 rounded-md border p-4">
        <p className="font-medium">{state.message}</p>
        <p className="text-sm text-muted-foreground">Geen mail binnen 10 minuten? Kijk in je spam, of vraag morgen een nieuwe link aan.</p>
      </div>
    );
  }
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="shop" value={slug} />
      <div className="flex flex-col gap-1">
        <label htmlFor="claim-email" className="font-medium">
          E-mailadres op {domain}
        </label>
        <Input id="claim-email" name="email" type="email" required autoComplete="email" inputMode="email" placeholder={`info@${domain}`} className="h-11" />
        <p className="text-sm text-muted-foreground">We bewaren dit adres niet. Staat er een algemeen adres op je site, dan sturen we de link daarheen.</p>
      </div>
      <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />
      {state && !state.ok && <p className="text-sm text-red-700">{state.message}</p>}
      <Button type="submit" disabled={pending} className="h-11 self-start">
        Stuur mij een link
      </Button>
    </form>
  );
}

export function DescriptionForm({ token, current }: { token: string; current: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(submitDescription, null);
  const [text, setText] = useState(current);
  if (state?.ok) return <p role="status">{state.message}</p>;
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="t" value={token} />
      <div className="flex flex-col gap-1">
        <label htmlFor="claim-description" className="font-medium">
          Beschrijving
        </label>
        <textarea
          id="claim-description"
          name="description"
          rows={6}
          maxLength={DESCRIPTION_MAX}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="rounded-md border border-input bg-background px-3 py-2 text-base"
        />
        <p className="text-sm text-muted-foreground">
          {text.length} van {DESCRIPTION_MAX} tekens. Beschrijf wat je maakt of verkoopt. Geen namen, telefoonnummers, links of beoordelingen.
        </p>
      </div>
      {state && !state.ok && <p className="text-sm text-red-700">{state.message}</p>}
      <Button type="submit" disabled={pending} className="h-11 self-start">
        Ter controle insturen
      </Button>
    </form>
  );
}

/** Long side the browser shrinks to before upload, so phone photos stay far under the 4.5 MB body limit. */
const SEND_LONG_SIDE = 2400;

/** Shrink a large photo in the browser (upright, JPEG). Falls back to the original file if the browser cannot. */
async function shrink(file: File): Promise<File> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, SEND_LONG_SIDE / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size < 1_500_000) return file;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.9));
    return blob ? new File([blob], "foto.jpg", { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}

export function PhotoForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(async (prev, fd) => {
    const f = fd.get("photo");
    if (f instanceof File && f.size > 0) fd.set("photo", await shrink(f));
    return submitPhoto(prev, fd);
  }, null);
  const [preview, setPreview] = useState<string | null>(null);
  if (state?.ok) return <p role="status">{state.message}</p>;
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="t" value={token} />
      <div className="flex flex-col gap-1">
        <label htmlFor="claim-photo" className="font-medium">
          Foto
        </label>
        <input
          id="claim-photo"
          name="photo"
          type="file"
          required
          accept={ACCEPTED_TYPES.join(",")}
          onChange={(e) => {
            const f = e.target.files?.[0];
            setPreview((old) => {
              if (old) URL.revokeObjectURL(old);
              return f ? URL.createObjectURL(f) : null;
            });
          }}
          className="text-base file:mr-3 file:h-11 file:rounded-md file:border file:border-input file:bg-background file:px-4 file:font-medium"
        />
        <p className="text-sm text-muted-foreground">
          Een liggende foto van je producten, werkplaats of winkel. JPG, PNG of WebP, minstens {MIN_WIDTH} bij {MIN_HEIGHT} pixels. Geen logo of tekst.
        </p>
      </div>
      {preview && (
        // eslint-disable-next-line @next/next/no-img-element -- a local preview of the chosen file
        <img src={preview} alt="Voorbeeld van je foto" className="aspect-[2/1] w-full rounded-lg border object-cover" />
      )}
      <label className="flex items-start gap-3">
        <input type="checkbox" name="rights" required className="mt-1 size-5 shrink-0" />
        <span>Ik heb de rechten op deze foto, en De Webshopgids mag hem op de pagina van mijn webshop en in de gids tonen.</span>
      </label>
      <label className="flex items-start gap-3">
        <input type="checkbox" name="no_people" required className="mt-1 size-5 shrink-0" />
        <span>Er staan geen mensen op de foto.</span>
      </label>
      {state && !state.ok && <p className="text-sm text-red-700">{state.message}</p>}
      <Button type="submit" disabled={pending} className="h-11 self-start">
        {pending ? "Bezig met insturen..." : "Foto ter controle insturen"}
      </Button>
    </form>
  );
}
