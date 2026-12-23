import { Suspense } from "react";
import { requireAdmin } from "@/lib/auth/require-admin";
import { UPLOAD_BUCKET, publicPhotoUrl } from "@/lib/photos/core";
import { createServiceClient } from "@/lib/supabase/service";
import { Button } from "@/components/ui/button";
import { decidePhoto, removePhoto } from "./actions";

type Upload = {
  id: string;
  path: string;
  width: number;
  height: number;
  created_at: string;
  shops: { name: string; slug: string; domain: string } | null;
};
type Live = { shop_id: string; path: string; approved_at: string; shops: { name: string; domain: string } | null };

async function UploadList() {
  await requireAdmin();
  const db = createServiceClient();
  const { data, error } = await db
    .from("shop_photo_edits")
    .select("id, path, width, height, created_at, shops:shop_id (name, slug, domain)")
    .eq("status", "pending")
    .order("created_at")
    .limit(30)
    .returns<Upload[]>();
  if (error) {
    if (error.code === "42P01" || error.code === "PGRST205") return <p className="text-sm">Foto&apos;s staan nog uit: migratie 0027 is nog niet uitgevoerd.</p>;
    return <p className="text-sm text-red-600">Fout: {error.message}</p>;
  }
  // Uploads are private: show them through short-lived signed links.
  const signed = data.length ? (await db.storage.from(UPLOAD_BUCKET).createSignedUrls(data.map((u) => u.path), 600)).data ?? [] : [];
  const url = new Map(signed.flatMap((s) => (s.path && s.signedUrl ? [[s.path, s.signedUrl] as const] : [])));
  const { data: live } = await db
    .from("shop_photos")
    .select("shop_id, path, approved_at, shops:shop_id (name, domain)")
    .order("approved_at", { ascending: false })
    .limit(20)
    .returns<Live[]>();

  return (
    <div className="flex flex-col gap-6">
      {!data.length && <p className="text-sm">Geen nieuwe foto&apos;s van webshops.</p>}
      <ul className="flex flex-col gap-4">
        {data.map((u) => (
          <li key={u.id} className="flex flex-col gap-2 rounded-md border p-3 text-sm">
            <p>
              <strong>{u.shops?.name}</strong> <span className="text-muted-foreground">· {u.shops?.domain} · {u.width}×{u.height}</span>
            </p>
            {url.get(u.path) ? (
              // eslint-disable-next-line @next/next/no-img-element -- a signed, private preview
              <img src={url.get(u.path)} alt={`Ingestuurde foto van ${u.shops?.name ?? "de webshop"}`} className="max-h-80 w-full rounded-md border object-contain" />
            ) : (
              <p className="text-red-700">Voorbeeld niet beschikbaar.</p>
            )}
            <p className="text-muted-foreground">
              Controleer: geen mensen of gezichten, geen tekst of prijzen, geen foto van een ander merk of een stockfoto. Hoort de foto bij deze webshop? De score verandert niet.
            </p>
            <form action={decidePhoto} className="flex flex-wrap items-center gap-2">
              <input type="hidden" name="id" value={u.id} />
              <input name="note" placeholder="Notitie (optioneel, alleen intern)" maxLength={500} className="h-10 min-w-0 flex-1 rounded-md border px-2" />
              <Button type="submit" name="decision" value="approved">
                Plaatsen
              </Button>
              <Button type="submit" name="decision" value="rejected" variant="outline">
                Afwijzen
              </Button>
            </form>
          </li>
        ))}
      </ul>
      {live?.length ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold">Online foto&apos;s</h2>
          <ul className="flex flex-col divide-y rounded-md border text-sm">
            {live.map((p) => (
              <li key={p.shop_id} className="flex flex-wrap items-center gap-3 p-3">
                <a href={publicPhotoUrl(p.path) ?? "#"} className="underline">
                  {p.shops?.name}
                </a>
                <span className="text-muted-foreground">{p.shops?.domain}</span>
                <form action={removePhoto} className="ml-auto">
                  <input type="hidden" name="shop_id" value={p.shop_id} />
                  <Button type="submit" variant="outline" size="sm">
                    Offline halen
                  </Button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

export default function PhotosPage() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="font-bold text-2xl">Foto&apos;s van webshops</h1>
      <p className="text-sm">Webshops die hun adres op het eigen domein bevestigden, sturen hier een foto in. Ze bevestigden dat ze de rechten hebben en dat er geen mensen op staan.</p>
      <Suspense fallback={<p className="text-sm">Laden...</p>}>
        <UploadList />
      </Suspense>
    </div>
  );
}
