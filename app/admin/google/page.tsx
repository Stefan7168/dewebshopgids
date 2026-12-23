import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { requireAdmin } from "@/lib/auth/require-admin";
import { STAGE_CAPS, toStage } from "@/lib/seo/index-gate";
import { createServiceClient } from "@/lib/supabase/service";
import { setIndexSettings } from "./actions";

// Indexing plan 2026-12-23 (https://claude.ai/artifact/7rRsZ6AwBJN3KY2MFTg8yY): the stage table, in short.
const STAGES: Record<number, string> = {
  0: "Niets zichtbaar voor Google. De sitemap is leeg.",
  1: "Home, uitlegpagina's, Wonen en de subcategorieën met 15+ webshops, en tot 50 webshoppagina's.",
  2: "Plus keurmerkpagina's en andere hoofdcategorieën met 30+ webshops; 25 nieuwe webshoppagina's per week.",
  3: "Plus /beste-lijsten en gidsen die jij goedkeurde; 50 nieuwe webshoppagina's per week.",
  4: "Elke webshop die door de poort komt, zonder weeklimiet.",
};

async function Settings() {
  await requireAdmin();
  const db = createServiceClient();
  const { data, error } = await db.from("index_settings").select("stage, weekly_cap, updated_by, updated_at").maybeSingle();
  if (error || !data) return <p className="text-sm">Nog niet beschikbaar: plak eerst migratie 0028 in Supabase. Tot dan is alles verborgen voor Google.</p>;
  const stage = toStage(data.stage);
  const { count: indexed } = await db.from("shops").select("id", { count: "exact", head: true }).not("indexable_since", "is", null);
  const { count: drafts } = await db.from("shops").select("id", { count: "exact", head: true })
    .not("description_draft_nl", "is", null).is("description_reviewed_at", null);
  const cap = data.weekly_cap ?? STAGE_CAPS[stage].weekly;
  return (
    <div className="flex flex-col gap-4 text-sm">
      <p>
        <strong>Nu: fase {stage}.</strong> {STAGES[stage]}
      </p>
      <p>
        Webshoppagina&apos;s voor Google: {indexed ?? 0}. Nieuwe per week: {Number.isFinite(cap) ? cap : "geen limiet"}
        {data.weekly_cap !== null ? " (handmatig ingesteld)" : ""}. AI-samenvattingen die wachten op jou: {drafts ?? 0}.
      </p>
      <p className="text-muted-foreground">Laatst gewijzigd door {data.updated_by}.</p>
      <form action={setIndexSettings} className="flex flex-col gap-3 rounded-md border p-3">
        <label className="flex flex-col gap-1">
          Fase (0 tot 4)
          <input name="stage" defaultValue={stage} inputMode="numeric" className="h-10 w-24 rounded-md border px-2" />
        </label>
        <label className="flex flex-col gap-1">
          Nieuwe webshoppagina&apos;s per week (leeg = wat bij de fase hoort, 0 = pauze)
          <input name="weekly_cap" defaultValue={data.weekly_cap ?? ""} inputMode="numeric" className="h-10 w-24 rounded-md border px-2" />
        </label>
        <label className="flex flex-col gap-1">
          Typ ter bevestiging FASE en het nummer, bijvoorbeeld FASE {stage}
          <input name="confirm" autoComplete="off" className="h-10 w-40 rounded-md border px-2" />
        </label>
        <Button type="submit" className="self-start">Opslaan</Button>
      </form>
      <p className="text-muted-foreground">
        Een fase terug zetten haalt pagina&apos;s binnen een uur uit de sitemap en zet ze op noindex. Webshoppagina&apos;s die al voor Google
        open stonden, blijven dat vanaf fase 1.
      </p>
    </div>
  );
}

export default function GoogleAdminPage() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="font-bold text-2xl">Zichtbaar voor Google</h1>
      <p className="text-sm">Live voor bezoekers is iets anders dan zichtbaar voor Google. Hier bepaal je wat Google mag opnemen.</p>
      <Suspense fallback={<p className="text-sm">Laden...</p>}>
        <Settings />
      </Suspense>
    </div>
  );
}
