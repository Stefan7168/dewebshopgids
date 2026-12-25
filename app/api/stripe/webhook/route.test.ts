import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

// A stand-in for the Supabase client: every builder call is recorded, and awaiting the chain asks `answer`.
type Call = { table: string; ops: [string, unknown[]][] };
const calls: Call[] = [];
let answer: (c: Call) => { data?: unknown; error?: { code?: string; message: string } | null; count?: number };

vi.mock("next/cache", () => ({ revalidateTag: () => {} }));
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({
    from: (table: string) => {
      const call: Call = { table, ops: [] };
      calls.push(call);
      const q: unknown = new Proxy({}, {
        get: (_t, method: string) =>
          method === "then"
            ? (resolve: (v: unknown) => void) => resolve({ data: null, error: null, ...answer(call) })
            : (...args: unknown[]) => (call.ops.push([method, args]), q),
      });
      return q;
    },
  }),
}));

const secret = "whsec_test";
process.env.STRIPE_WEBHOOK_SECRET = secret;
const { POST } = await import("./route");

const shopId = "00000000-0000-4000-8000-0000000000a1";
function post(event: unknown) {
  const body = JSON.stringify(event);
  const t = Math.floor(Date.now() / 1000);
  const sig = createHmac("sha256", secret).update(`${t}.${body}`).digest("hex");
  return POST(new NextRequest("https://dewebshopgids.nl/api/stripe/webhook", { method: "POST", body, headers: { "stripe-signature": `t=${t},v1=${sig}` } }));
}
const checkout = (metadata = {}) => ({
  type: "checkout.session.completed",
  data: { object: { mode: "subscription", payment_status: "paid", client_reference_id: shopId, subscription: "sub_1", metadata } },
});
const did = (c: Call, method: string) => c.ops.some(([m]) => m === method);
const escalations = () => calls.filter((c) => c.table === "agent_escalations" && did(c, "insert")).map((c) => c.ops[0][1][0] as { kind: string; title: string; label: string });

beforeEach(() => {
  calls.length = 0;
  answer = (c) => (c.table === "agent_escalations" && did(c, "select") ? { data: [] } : {});
});

describe("POST /api/stripe/webhook, payment for a shop id we do not have", () => {
  it("badge: answers 200, files one needs-human escalation, and writes nothing to shops", async () => {
    const res = await post(checkout());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, ignored: "unknown_shop" });
    expect(escalations()).toEqual([expect.objectContaining({ kind: "badge_payment_not_linked", label: "needs-human", title: `Betaalde badge niet aangezet voor ${shopId} (unknown_shop, sub_1)` })]);
    expect(calls.some((c) => c.table === "shops" && did(c, "update"))).toBe(false);
  });

  it("Uitgelicht: answers 200 with an escalation and creates no placement", async () => {
    const res = await post(checkout({ product: "uitgelicht" }));
    expect(res.status).toBe(200);
    expect(escalations()).toEqual([expect.objectContaining({ kind: "uitgelicht_payment_not_linked" })]);
    expect(calls.some((c) => c.table === "featured_placements" && did(c, "upsert"))).toBe(false);
  });

  it("a resent event files no second escalation", async () => {
    answer = (c) => (c.table === "agent_escalations" && did(c, "select") ? { data: [{ title: `Betaalde badge niet aangezet voor ${shopId} (unknown_shop, sub_1)` }] } : {});
    const res = await post(checkout());
    expect(res.status).toBe(200);
    expect(escalations()).toEqual([]);
  });

  it("still answers 500, so Stripe retries, when the database cannot be read", async () => {
    answer = (c) => (c.table === "shops" ? { error: { message: "down" } } : {});
    expect((await post(checkout())).status).toBe(500);
  });
});

describe("POST /api/stripe/webhook, the normal path", () => {
  it("links a paid badge to a published shop that may have it", async () => {
    answer = (c) => {
      if (c.table === "shops" && did(c, "update")) return { data: [{ id: shopId }] };
      if (c.table === "shops") return { data: { slug: "houtatelier", status: "published", score: 82, verified_badge_until: null, stripe_subscription_id: null } };
      return {};
    };
    const res = await post(checkout());
    expect(await res.json()).toEqual({ ok: true, action: "link" });
    expect(escalations()).toEqual([]);
  });

  it("refuses a bad signature", async () => {
    const res = await POST(new NextRequest("https://dewebshopgids.nl/api/stripe/webhook", { method: "POST", body: "{}", headers: { "stripe-signature": "t=1,v1=00" } }));
    expect(res.status).toBe(400);
    expect(calls).toHaveLength(0);
  });
});
