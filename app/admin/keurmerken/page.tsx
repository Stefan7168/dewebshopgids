import { Suspense } from "react";
import { requireAdmin } from "@/lib/auth/require-admin";
import { KEURMERK_NAMES } from "@/lib/shops/present";
import { createServiceClient } from "@/lib/supabase/service";
import { Button } from "@/components/ui/button";
import { decideKeurmerk } from "./actions";

type Proposal = {
  id: string;
  keurmerk: string[];
  method: string;
  created_at: string;
  shops: { name: string; domain: string } | null;
};

async function ProposalList() {
  await requireAdmin();
  const { data, error } = await createServiceClient()
    .from("keurmerk_proposals")
    .select("id, keurmerk, method, created_at, shops:shop_id (name, domain)")
    .eq("status", "proposed")
    .order("created_at")
    .limit(50)
    .returns<Proposal[]>();
  if (error) {
    if (error.code === "42P01" || error.code === "PGRST205") return <p className="text-sm">Keurmerkvoorstellen staan nog uit: migratie 0031 is nog niet uitgevoerd.</p>;
    return <p className="text-sm text-red-600">Fout: {error.message}</p>;
  }
  if (!data.length) return <p className="text-sm">Geen keurmerken om te controleren.</p>;
  return (
    <ul className="flex flex-col gap-4">
      {data.map((p) => (
        <li key={p.id} className="flex flex-col gap-2 rounded-md border p-3 text-sm">
          <p>
            <strong>{p.shops?.name}</strong> <span className="text-muted-foreground">· {p.shops?.domain}</span>
          </p>
          <p>Keurmerk volgens de webshop: {p.keurmerk.map((k) => KEURMERK_NAMES[k] ?? k).join(", ")}</p>
          <p className="text-muted-foreground">Wat de Score Auditor op de certificaatpagina zag: {p.method}</p>
          <p className="text-muted-foreground">
            Controleer zelf op de site van de keurmerkorganisatie of dit domein daar als lid staat. De tekst hierboven komt van een agent die een webpagina las: vertrouw er niet blind op.
          </p>
          <form action={decideKeurmerk} className="flex flex-wrap items-center gap-2">
            <input type="hidden" name="id" value={p.id} />
            <Button type="submit" name="decision" value="approved">
              Klopt, gecontroleerd
            </Button>
            <Button type="submit" name="decision" value="rejected" variant="outline">
              Afwijzen
            </Button>
          </form>
        </li>
      ))}
    </ul>
  );
}

export default function KeurmerkProposalsPage() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="font-bold text-2xl">Keurmerken controleren</h1>
      <p className="text-sm">
        De Score Auditor stelt voor om een keurmerk als gecontroleerd te tonen. Pas na jouw akkoord zet de nachtelijke run het keurmerk op gecontroleerd.
      </p>
      <Suspense fallback={<p className="text-sm">Laden...</p>}>
        <ProposalList />
      </Suspense>
    </div>
  );
}
