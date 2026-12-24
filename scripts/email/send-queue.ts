// Sends due email_queue rows through Resend (plan v3 section 7). Runs as the `pipeline`
// role after the escalations and schedule-gaps jobs, so owner alerts go out within 90 minutes.
// Agents only queue rows; this code picks the recipient and the text.
import { connect, runAgentJob, type Sql } from "../../agents/shared/audit";
import { TEMPLATES, type Rendered } from "../../lib/email/templates";

/** Emails tried per run. */
export const MAX_PER_RUN = 50;
/** Rows read per run. More than MAX_PER_RUN: rows that cannot be sent stay queued, and must not fill the page and hold back the rest. */
const READ_PER_RUN = 500;
/** This many failed sends in a row means Resend itself is down: stop and leave the rest for the next run. */
const STOP_AFTER_FAILURES = 3;

type Row = {
  id: string; to: string | null; shop_id: string | null; template: string; slots: Record<string, unknown>;
  dispute_email?: string | null; shop_email?: string | null; shop_opted_out?: boolean | null;
};
export type SendEmail = (msg: Rendered & { to: string; idempotencyKey: string }) => Promise<void>;

export function resendSender(apiKey = process.env.RESEND_API_KEY, from = process.env.EMAIL_FROM): SendEmail {
  if (!apiKey || !from) throw new Error("RESEND_API_KEY and EMAIL_FROM are required");
  return async (m) => {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      // The queue row id as idempotency key: a retry after a crash never sends twice.
      headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json", "idempotency-key": m.idempotencyKey },
      body: JSON.stringify({ from, to: [m.to], subject: m.subject, text: m.text }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) throw new Error(`Resend ${res.status}: ${(await res.text()).slice(0, 300)}`);
  };
}

/** Owner mail goes to OWNER_EMAIL, dispute replies to the address on that dispute, shop mail to the shop's role address. */
function recipientFor(row: Row, ownerEmail: string | undefined): string | null {
  const t = TEMPLATES[row.template];
  if (t?.recipient === "shop") return row.to === null && row.shop_email && !(t.marketing && row.shop_opted_out) ? row.shop_email : null;
  if (t?.recipient === "owner") return row.to === "owner" && ownerEmail ? ownerEmail : null;
  if (t?.recipient === "dispute") return /^dispute:[0-9a-f-]{36}$/.test(row.to ?? "") && row.dispute_email ? row.dispute_email : null;
  return null;
}

export async function sendQueue(sql: Sql, send: SendEmail, ownerEmail = process.env.OWNER_EMAIL): Promise<{ summary: string }> {
  const sendable = Object.entries(TEMPLATES).filter(([, t]) => t.recipient !== "internal").map(([k]) => k);
  const rows = await sql<Row[]>`
    select q.id, q."to", q.shop_id, q.template, q.slots, d.email as dispute_email,
      s.contact_email as shop_email, s.outreach_opt_out_at is not null as shop_opted_out
    from public.email_queue q
    left join public.disputes d on q."to" = 'dispute:' || d.id::text
    left join public.shops s on s.id = q.shop_id
    where q.sent_at is null and q.send_after <= now() and q.template = any(${sendable})
    order by q.priority, q.send_after limit ${READ_PER_RUN}`;
  let sent = 0;
  let failuresInARow = 0;
  const skipped: string[] = [];
  const failed: string[] = [];
  for (const row of rows) {
    if (sent + failed.length >= MAX_PER_RUN || failuresInARow >= STOP_AFTER_FAILURES) break;
    const to = recipientFor(row, ownerEmail);
    const t = TEMPLATES[row.template];
    const msg = to && t.recipient !== "internal" ? t.render(row.slots ?? {}) : null;
    if (!to || !msg) {
      skipped.push(`${row.id} (${row.template})`);
      continue;
    }
    try {
      await send({ ...msg, to, idempotencyKey: `email_queue/${row.id}` });
    } catch (err) {
      // The row stays unsent and is tried again next run. The rows behind it still go out.
      failed.push(`${row.id} (${row.template}): ${err instanceof Error ? err.message : String(err)}`);
      failuresInARow++;
      continue;
    }
    failuresInARow = 0;
    await sql`update public.email_queue set sent_at = now() where id = ${row.id}`;
    sent++;
  }
  // A skipped row stays unsent and shows up here every run until someone fixes it.
  const summary = `sent ${sent} of ${rows.length}` + (skipped.length ? `; skipped (no recipient or bad slots): ${skipped.join(", ")}` : "");
  // Failed sends fail the run, so the run row and the health check show them.
  if (failed.length) throw new Error(`${summary}; failed: ${failed.join(", ")}`);
  return { summary };
}

async function main() {
  const sql = connect();
  try {
    await runAgentJob(sql, { agent: "email-sender", runsOn: "code", trigger: "schedule", spendsTokens: false }, async () => {
      const r = await sendQueue(sql, resendSender());
      console.log(r.summary);
      return r;
    });
  } finally {
    await sql.end();
  }
}

if (process.argv[1]?.endsWith("send-queue.ts")) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
