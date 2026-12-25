import { Suspense } from "react";
import { requireAdmin } from "@/lib/auth/require-admin";
import { LABEL_BELOW, MARKETPLACE_LABEL } from "@/lib/scoring/weights";
import { createServiceClient } from "@/lib/supabase/service";
import { Button } from "@/components/ui/button";
import { decideHeldShop } from "./actions";

type Held = { id: string; name: string; domain: string; score: number; status: string; product_count_est: number | null };

async function HeldList() {
  await requireAdmin();
  const db = createServiceClient();
  const { data, error } = await db
    .from("shops")
    .select("id, name, domain, score, status, product_count_est")
    .eq("score_label", "audit_required")
    .lt("score", LABEL_BELOW)
    .in("status", ["draft", "prenotified", "published", "disputed"])
    .order("created_at")
    .limit(200)
    .returns<Held[]>();
  if (error) return <p className="text-sm text-red-600">Fout: {error.message}</p>;
  // A decision waits for the nightly run; until then the shop still looks held. Leave those out.
  const { data: decided } = data.length
    ? await db.from("score_overrides").select("shop_id").in("shop_id", data.map((s) => s.id)).eq("status", "approved")
    : { data: [] };
  const waiting = new Set((decided ?? []).map((d) => d.shop_id as string));
  const open = data.filter((s) => !waiting.has(s.id));
  if (!open.length) return <p className="text-sm">Geen webshops die op jou wachten.</p>;
  return (
    <ul className="flex flex-col gap-4">
      {open.map((s) => (
        <li key={s.id} className="flex flex-col gap-2 rounded-md border p-3 text-sm">
          <p>
            <strong>{s.name}</strong>{" "}
            <a href={`https://${s.domain}`} rel="noreferrer nofollow" target="_blank" className="underline">
              {s.domain}
            </a>{" "}
            <span className="text-muted-foreground">
              · berekende score {s.score} · {s.product_count_est == null ? "aantal producten onbekend" : `${s.product_count_est} producten`} · {s.status}
            </span>
          </p>
          <form action={decideHeldShop} className="flex flex-wrap items-center gap-2">
            <input type="hidden" name="id" value={s.id} />
            <input name="score" inputMode="numeric" pattern="\d{1,3}" placeholder="Score 1-100" aria-label="Nieuwe score" className="h-10 w-28 rounded-md border px-2" />
            <input name="reason" placeholder="Wat heb je gecontroleerd?" aria-label="Reden" maxLength={2000} className="h-10 min-w-0 flex-1 rounded-md border px-2" />
            <Button type="submit" name="decision" value="score">
              Score vastleggen
            </Button>
            {(s.status === "draft" || s.status === "prenotified") && (
              <Button type="submit" name="decision" value="hide" variant="outline" formNoValidate>
                Niet opnemen
              </Button>
            )}
          </form>
        </li>
      ))}
    </ul>
  );
}

export default function HeldShopsPage() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="font-bold text-2xl">Lage scores om te beoordelen</h1>
      <p className="text-sm">
        Deze webshops scoren onder {LABEL_BELOW}, maar er is geen bewijs dat het een marktplaats is. Ze worden niet gepubliceerd tot jij beslist. Bekijk de site en leg een score vast, of
        neem de webshop niet op.
      </p>
      <p className="text-sm text-muted-foreground">
        Let op: een score onder {LABEL_BELOW} toont op de pagina het label &quot;{MARKETPLACE_LABEL}&quot; in plaats van een cijfer. Kies dat alleen als het echt een grote winkel of marktplaats
        is. Jouw score gaat de volgende nacht in en blijft staan, ook na een nieuwe berekening.
      </p>
      <Suspense fallback={<p className="text-sm">Laden...</p>}>
        <HeldList />
      </Suspense>
    </div>
  );
}
