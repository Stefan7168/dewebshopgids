// "Hoe deze gids is gemaakt": Google asks to say how content was made where readers would wonder
// (indexing plan 2026-12-23). Only claims what is true for this issue: a person read it only when
// they approved the mail (status sent) or approved it for Google.
export function guideMadeBy(g: { status: string; index_approved_at?: string | null }): string {
  if (g.status === "fallback") return "Deze pagina is automatisch samengesteld uit onze eigen gegevens over de webshops.";
  const base = "Een AI schreef deze gids op basis van onze eigen gegevens over de webshops. Een tweede AI controleerde elk feit tegen die gegevens.";
  return g.status === "sent" || g.index_approved_at ? `${base} Daarna las een mens hem voordat hij verscheen.` : base;
}
