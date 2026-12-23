import { Suspense } from "react";
import { requireAdmin } from "@/lib/auth/require-admin";
import { descriptionProblem } from "@/lib/claims/core";
import { createServiceClient } from "@/lib/supabase/service";
import { Button } from "@/components/ui/button";
import { decideDescription, decideDraft } from "./actions";

type Proposal = {
  id: string;
  description_nl: string;
  created_at: string;
  shops: { name: string; slug: string; domain: string; description_nl: string | null } | null;
};

async function ProposalList() {
  await requireAdmin();
  const { data, error } = await createServiceClient()
    .from("shop_edits")
    .select("id, description_nl, created_at, shops:shop_id (name, slug, domain, description_nl)")
    .eq("status", "pending")
    .order("created_at")
    .limit(50)
    .returns<Proposal[]>();
  if (error) return <p className="text-sm text-red-600">Fout: {error.message}</p>;
  if (!data.length) return <p className="text-sm">Geen nieuwe beschrijvingen van webshops.</p>;

  return (
    <ul className="flex flex-col gap-4">
      {data.map((p) => {
        const problem = descriptionProblem(p.description_nl);
        return (
          <li key={p.id} className="flex flex-col gap-2 rounded-md border p-3 text-sm">
            <p>
              <strong>{p.shops?.name}</strong> <span className="text-muted-foreground">· {p.shops?.domain}</span>
            </p>
            {/* Both texts are shop input or model output: shown as text, never as HTML. */}
            <p className="text-muted-foreground">Nu: {p.shops?.description_nl ?? "geen beschrijving"}</p>
            <p>Voorstel: {p.description_nl}</p>
            <p className="text-xs text-muted-foreground">
              Controleer: geen persoonsnamen, geen beoordelingen, geen claims die we niet kunnen controleren. De score verandert niet.
            </p>
            {problem && <p className="text-xs text-red-700">Kan niet worden goedgekeurd: {problem}</p>}
            <form action={decideDescription} className="flex flex-wrap items-center gap-2">
              <input type="hidden" name="id" value={p.id} />
              <input name="note" placeholder="Notitie (optioneel, alleen intern)" maxLength={500} className="h-10 min-w-0 flex-1 rounded-md border px-2" />
              <Button type="submit" name="decision" value="approved" disabled={!!problem}>
                Plaatsen
              </Button>
              <Button type="submit" name="decision" value="rejected" variant="outline">
                Afwijzen
              </Button>
            </form>
          </li>
        );
      })}
    </ul>
  );
}

type Draft = { id: string; name: string; domain: string; slug: string; status: string; description_draft_nl: string };

/** AI summaries waiting for a person (migration 0028). Until one is approved the shop page shows facts only. */
async function DraftList() {
  await requireAdmin();
  const { data, error } = await createServiceClient()
    .from("shops")
    .select("id, name, domain, slug, status, description_draft_nl")
    .not("description_draft_nl", "is", null)
    .is("description_reviewed_at", null)
    .in("status", ["published", "prenotified", "draft", "disputed"])
    .order("status", { ascending: false })
    .order("name")
    .limit(30)
    .returns<Draft[]>();
  if (error) {
    if (error.code === "42703") return <p className="text-sm">Nog niet beschikbaar: plak eerst migratie 0028 in Supabase.</p>;
    return <p className="text-sm text-red-600">Fout: {error.message}</p>;
  }
  if (!data.length) return <p className="text-sm">Geen samenvattingen om te controleren.</p>;
  return (
    <ul className="flex flex-col gap-4">
      {data.map((d) => {
        const problem = descriptionProblem(d.description_draft_nl);
        return (
          <li key={d.id} className="flex flex-col gap-2 rounded-md border p-3 text-sm">
            <p>
              <strong>{d.name}</strong>{" "}
              <a href={`https://${d.domain}`} target="_blank" rel="noopener noreferrer nofollow" className="text-muted-foreground underline">
                {d.domain}
              </a>{" "}
              <span className="text-muted-foreground">· {d.status}</span>
            </p>
            {/* Model output from untrusted shop text: an editable plain textarea, never HTML. */}
            <form action={decideDraft} className="flex flex-col gap-2">
              <input type="hidden" name="id" value={d.id} />
              <textarea name="text" defaultValue={d.description_draft_nl} rows={3} maxLength={600} className="rounded-md border p-2" aria-label={`Samenvatting van ${d.name}`} />
              <p className="text-xs text-muted-foreground">
                Klopt het met de site van de webshop? Geen persoonsnamen, geen oordeel, geen claims die we niet kunnen controleren.
              </p>
              {problem && <p className="text-xs text-red-700">Pas eerst aan: {problem}</p>}
              <div className="flex flex-wrap gap-2">
                <Button type="submit" name="decision" value="approved">Goedkeuren</Button>
                <Button type="submit" name="decision" value="rejected" variant="outline">Afwijzen, geen beschrijving</Button>
              </div>
            </form>
          </li>
        );
      })}
    </ul>
  );
}

export default function DescriptionsPage() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="font-bold text-2xl">Beschrijvingen van webshops</h1>
      <p className="text-sm">Webshops die hun adres op het eigen domein bevestigden, stellen hier hun eigen beschrijving voor.</p>
      <Suspense fallback={<p className="text-sm">Laden...</p>}>
        <ProposalList />
      </Suspense>
      <h2 className="font-semibold text-lg">Samenvattingen door de AI</h2>
      <p className="text-sm">
        De AI vat de eigen site van elke webshop samen. Niets hiervan staat op de site tot jij het goedkeurt. Je kunt de tekst eerst aanpassen.
        Per keer 30, de webshops die al live zijn eerst.
      </p>
      <Suspense fallback={<p className="text-sm">Laden...</p>}>
        <DraftList />
      </Suspense>
    </div>
  );
}
