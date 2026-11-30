import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { and, eq } from "drizzle-orm";
import { db } from "@/server/db/client";
import { apps, checkoutSessions, deliveries, entitlements, events, outboundEmails, plans, prices, addOns, subscriptions, upgradeRequests, users, billingStatements } from "@/server/db/schema";
import { wire } from "@/server/wire";
import { seedCatalog } from "@/server/billing/catalog";
import { changeQuantity, planQuantity, quote, subscribe } from "@/server/billing/subscriptions";
import { launcherExtras } from "@/server/account/launcher";
import { allowedApps } from "@/server/account/orgs";
import { statementLines, products } from "@/server/db/schema";
import { handleWebhook, startCheckout } from "@/server/billing/payments";
import { testSignature } from "@/server/billing/providers/test";
import { closePeriods, issueRenewals, runDunning } from "@/server/billing/daily";
import { createOrganization, inviteMember } from "@/server/account/orgs";
import { signUp } from "@/server/account/service";
import { orgContext, type OrgContext } from "@/server/db/dal";
import { getEntitlement } from "@/server/entitlements/compute";
import { cheapestUnlock, decideRequest, requestUpgrade } from "@/server/paywall/service";
import { deliverOne, sweepDeliveries } from "@/server/hub/deliver";
import { receiveEvent } from "@/server/hub/inbound";
import { signBody, verifySignature } from "@/server/hub/sign";
import { encrypt } from "@/lib/crypto";
import { addDays, manilaDate } from "@/lib/time";
import { resetDb } from "../helpers";
import { BASE, startOidc } from "../oidc-harness";

wire();
let server: Server;
beforeAll(async () => {
  server = await startOidc();
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));
beforeEach(resetDb);

async function setup() {
  await seedCatalog({ ledgerOnSale: true });
  const { ensureRegistry } = await import("@/server/account/registry");
  await ensureRegistry();
  await signUp({ name: "Owner One", email: "owner@x.ph", password: "a-long-safe-passphrase", acceptTerms: true, marketing: false });
  const [u] = await db().select().from(users);
  await db().update(users).set({ emailVerified: true });
  const org = await createOrganization(u!.id, { registeredName: "Dela Cruz Trading Inc.", tin: "123456789", address: "Marikina City", vatStatus: "NON_VAT", billingEmail: "billing@delacruz.ph" }, ["ledger"]);
  const ctx = orgContext({ organizationId: org.id, actorId: u!.id });
  const plan = async (code: string) => (await db().select().from(plans).where(eq(plans.code, code)))[0]!.id;
  return { ctx, orgId: org.id, userId: u!.id, plan };
}

async function pay(statementId: string, ctx: OrgContext) {
  await startCheckout(ctx, statementId);
  const [cs] = await db().select().from(checkoutSessions).where(and(eq(checkoutSessions.statementId, statementId), eq(checkoutSessions.status, "PENDING")));
  const body = JSON.stringify({ id: `evt_${cs!.id}`, type: "paid", ref: cs!.providerRef, amount: cs!.amountCentavos });
  await handleWebhook("test", new Headers({ "x-test-signature": testSignature(body) }), body);
}

async function ledgerSecretSetup() {
  const eventSecret = "ledger-event-secret-ledger-event-secret";
  const clientSecret = "ledger-client-secret-ledger-client-secret";
  await db().update(apps).set({ eventEndpoint: "https://ledger.example/sentire/events", eventSecretEnc: encrypt(eventSecret), oidcClientSecretEnc: encrypt(clientSecret), redirectUris: ["https://ledger.example/cb"] }).where(eq(apps.appId, "ledger"));
  return { eventSecret, clientSecret };
}

describe("entitlements follow the subscription (FR-24, 6.2)", () => {
  it("OFF, ACTIVE with plan limits, READ_ONLY when suspended, ACTIVE again on payment", async () => {
    const { ctx, orgId, plan } = await setup();
    const { statement } = await subscribe(ctx, { planId: await plan("team"), cycle: "ANNUAL", method: "ONLINE" });
    expect(await getEntitlement(orgId, "ledger")).toBeNull();
    await pay(statement.id, ctx);
    let e = await getEntitlement(orgId, "ledger");
    expect(e).toMatchObject({ state: "ACTIVE", planCode: "team", version: 1 });
    expect(e!.limits.users).toEqual({ value: 5, mode: "HARD" });
    expect(e!.limits.invoices_per_month).toEqual({ value: 1000, mode: "HARD" });
    // Run to suspension
    const end = addDays(manilaDate(), 1);
    await db().update(subscriptions).set({ currentPeriodStart: addDays(end, -365), currentPeriodEnd: end });
    await issueRenewals();
    const at = (d: number) => new Date(Date.now() + (1 + d) * 86_400_000 + 3600_000);
    await closePeriods(at(0));
    expect((await getEntitlement(orgId, "ledger"))!.state).toBe("ACTIVE"); // past due keeps access
    await runDunning(at(8));
    e = await getEntitlement(orgId, "ledger");
    expect(e!.state).toBe("READ_ONLY");
    const [r] = await db().select().from(billingStatements).where(eq(billingStatements.kind, "RENEWAL"));
    await pay(r!.id, ctx);
    expect((await getEntitlement(orgId, "ledger"))!.state).toBe("ACTIVE");
    const types = (await db().select().from(events)).filter((x) => x.type === "account.entitlement.changed");
    expect(types.length).toBeGreaterThanOrEqual(3);
  });

  it("enforces the plan's user seats when inviting (UC-03 2a)", async () => {
    const { ctx, plan } = await setup();
    const { statement } = await subscribe(ctx, { planId: await plan("solo"), cycle: "ANNUAL", method: "ONLINE" });
    await pay(statement.id, ctx);
    await expect(inviteMember(ctx, { email: "m@x.ph", role: "MEMBER", appIds: ["ledger"] })).rejects.toThrow(/no free seat for: ledger/);
    await inviteMember(ctx, { email: "m@x.ph", role: "MEMBER", appIds: [] });
  });
});

describe("APIs for apps", () => {
  it("reads entitlements and reports usage with the app's client_credentials token", async () => {
    const { ctx, orgId, plan } = await setup();
    const { clientSecret } = await ledgerSecretSetup();
    const { statement } = await subscribe(ctx, { planId: await plan("solo"), cycle: "ANNUAL", method: "ONLINE" });
    await pay(statement.id, ctx);
    const tok = await fetch(`${BASE}/oidc/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Authorization: "Basic " + Buffer.from(`sentire-ledger:${clientSecret}`).toString("base64") },
      body: new URLSearchParams({ grant_type: "client_credentials", scope: "entitlements:read usage:write" }),
    });
    expect(tok.status).toBe(200);
    const { access_token } = (await tok.json()) as { access_token: string };
    const { GET } = await import("@/app/api/v1/entitlements/[orgId]/[appId]/route");
    const res = await GET(new Request("http://x", { headers: { authorization: `Bearer ${access_token}` } }), { params: Promise.resolve({ orgId, appId: "ledger" }) });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ state: "ACTIVE", plan: "solo", version: 1 });
    const other = await GET(new Request("http://x", { headers: { authorization: `Bearer ${access_token}` } }), { params: Promise.resolve({ orgId, appId: "payroll" }) });
    expect(other.status).toBe(403);
    const { POST } = await import("@/app/api/v1/usage/route");
    const body = { organizationId: orgId, appId: "ledger", meter: "users", quantity: 1, periodDate: manilaDate(), idempotencyKey: "u1" };
    const u = await POST(new Request("http://x", { method: "POST", headers: { authorization: `Bearer ${access_token}`, "content-type": "application/json" }, body: JSON.stringify(body) }));
    expect(u.status).toBe(200);
    const noAuth = await POST(new Request("http://x", { method: "POST", body: JSON.stringify(body) }));
    expect(noAuth.status).toBe(401);
  });
});

describe("event delivery (FR-29 core)", () => {
  it("signs account events for the app, retries on failure, and fails after the schedule", async () => {
    const { ctx, orgId, plan } = await setup();
    const { eventSecret } = await ledgerSecretSetup();
    const { statement } = await subscribe(ctx, { planId: await plan("solo"), cycle: "ANNUAL", method: "ONLINE" });
    await pay(statement.id, ctx);
    const ds = await db().select().from(deliveries).where(eq(deliveries.organizationId, orgId));
    expect(ds.length).toBeGreaterThan(0);
    const seen: { sig: string; body: string }[] = [];
    const ok = (async (_url: string, init: RequestInit) => {
      seen.push({ sig: (init.headers as Record<string, string>)["X-Sentire-Signature"]!, body: String(init.body) });
      return new Response("ok", { status: 200 });
    }) as unknown as typeof fetch;
    expect(await sweepDeliveries(ok)).toBe(ds.length);
    expect(verifySignature([eventSecret], seen[0]!.sig, seen[0]!.body)).toBe(true);
    expect(JSON.parse(seen[0]!.body).specversion).toBe("sentire.event.v1");
    // A failing endpoint: five retries, then FAILED
    const [d] = await db().insert(deliveries).values({ eventId: ds[0]!.eventId, appId: "payroll", organizationId: orgId }).returning();
    await db().update(apps).set({ eventEndpoint: "https://payroll.example/e", eventSecretEnc: encrypt("x".repeat(32)) }).where(eq(apps.appId, "payroll"));
    const bad = (async () => new Response("no", { status: 500 })) as unknown as typeof fetch;
    const results = [];
    for (let i = 0; i < 6; i++) results.push(await deliverOne(d!.id, bad));
    expect(results).toEqual(["RETRYING", "RETRYING", "RETRYING", "RETRYING", "RETRYING", "FAILED"]);
  });

  it("accepts a signed ledger.invoice.issued and writes the invoice number (CR-01)", async () => {
    const { ctx, plan } = await setup();
    const { eventSecret } = await ledgerSecretSetup();
    const { statement } = await subscribe(ctx, { planId: await plan("solo"), cycle: "ANNUAL", method: "ONLINE" });
    await pay(statement.id, ctx);
    const body = JSON.stringify({ specversion: "sentire.event.v1", id: "e-1", type: "ledger.invoice.issued", source: "ledger", company: null, time: "2026-11-25T00:00:00Z", data: { statementId: statement.id, invoiceNumber: "SI-000123" } });
    await expect(receiveEvent("t=1,v1=bad", body)).rejects.toThrow(/signature/);
    expect((await receiveEvent(signBody(eventSecret, body), body)).duplicate).toBe(false);
    expect((await receiveEvent(signBody(eventSecret, body), body)).duplicate).toBe(true);
    const [st] = await db().select().from(billingStatements).where(eq(billingStatements.id, statement.id));
    expect(st!.birInvoiceNumber).toBe("SI-000123");
  });
});

describe("paywall (FR-44 to FR-49)", () => {
  it("finds the cheapest unlock: the AI add-on when on sale, the next plan for more users", async () => {
    const { ctx, orgId, plan } = await setup();
    const { statement } = await subscribe(ctx, { planId: await plan("solo"), cycle: "ANNUAL", method: "ONLINE" });
    await pay(statement.id, ctx);
    expect(await cheapestUnlock(orgId, "ledger", "ai.assistant")).toBeNull(); // add-on not on sale yet
    const [ai] = await db().select().from(addOns).where(eq(addOns.code, "ai-assistant"));
    await db().update(addOns).set({ onSale: true }).where(eq(addOns.id, ai!.id));
    await db().insert(prices).values({ addOnId: ai!.id, cycle: "ANNUAL", amountCentavos: 600000, validFrom: "2026-11-01" });
    expect(await cheapestUnlock(orgId, "ledger", "ai.assistant")).toMatchObject({ kind: "ADD_ON", code: "ai-assistant", priceCentavos: 600000 });
    expect(await cheapestUnlock(orgId, "ledger", "users")).toMatchObject({ kind: "PLAN", code: "team" });
  });

  it("Ask my Owner: merges repeats, notifies, and the decision reaches the requester", async () => {
    const { ctx, orgId, userId } = await setup();
    const mctx = orgContext({ organizationId: orgId, actorId: userId });
    const r1 = await requestUpgrade(mctx, { featureKey: "ai.assistant", appId: "ledger", note: "For receipts" });
    const r2 = await requestUpgrade(mctx, { featureKey: "ai.assistant", appId: "ledger" });
    expect(r2.merged).toBe(true);
    expect(await db().select().from(upgradeRequests)).toHaveLength(1);
    await expect(decideRequest(ctx, r1.request.id, false)).rejects.toThrow(/reason/);
    await decideRequest(ctx, r1.request.id, false, "Not this quarter");
    const mails = (await db().select().from(outboundEmails)).map((m) => m.template);
    expect(mails).toEqual(expect.arrayContaining(["upgrade-request", "upgrade-decided"]));
  });
});

describe("staff overrides", () => {
  it("an override adds a feature and is reflected in the entitlement", async () => {
    const { ctx, orgId, plan } = await setup();
    const { statement } = await subscribe(ctx, { planId: await plan("solo"), cycle: "ANNUAL", method: "ONLINE" });
    await pay(statement.id, ctx);
    const { addOverride } = await import("@/server/admin/actions-core");
    await addOverride("staff-1", { organizationId: orgId, appId: "ledger", features: ["ai.assistant"], forceState: null, reason: "Pilot", expiresAt: null });
    const e = await getEntitlement(orgId, "ledger");
    expect(e!.features.map((f) => f.key)).toContain("ai.assistant");
    expect(e!.version).toBe(2);
  });
});

export { entitlements };

describe("MailTide: free without a subscription, Starter priced per mailbox (owner decisions of 28 Nov 2026)", () => {
  it("is registered as an app, shows as Free with plans to see, and the sign-in gate does not close it", async () => {
    const { orgId } = await setup();
    const [mail] = await db().select().from(apps).where(eq(apps.appId, "mail"));
    expect(mail!.name).toBe("MailTide");
    const card = (await launcherExtras(orgId)).mail!;
    expect(card.label).toMatch(/^Free plan/);
    expect(card.open).toBe(false); // not connected to Sentire Cloud sign-in yet
    expect(card.cta!.href).toBe("/org/billing/subscribe?product=mail");
    expect(await getEntitlement(orgId, "mail")).toBeNull();
    // Off sale: still free, nothing to buy.
    await db().update(products).set({ onSale: false }).where(eq(products.code, "mail"));
    expect((await launcherExtras(orgId)).mail).toEqual({ label: "Free plan.", open: false });
  });

  it("gives Owners of existing organizations access when the app is registered later", async () => {
    const { orgId, userId } = await setup();
    expect(await allowedApps(userId, orgId)).toEqual(["ledger"]);
    await db().delete(apps).where(eq(apps.appId, "mail"));
    const { ensureRegistry } = await import("@/server/account/registry");
    await ensureRegistry();
    expect((await allowedApps(userId, orgId)).sort()).toEqual(["ledger", "mail"]);
  });

  it("prices each mailbox, with a minimum of 3 on monthly billing and none on yearly", async () => {
    const { plan } = await setup();
    const starter = await plan("starter");
    await expect(quote(starter, "MONTHLY", [], 2)).rejects.toThrow(/Monthly billing starts at 3 mailboxes \(PHP 357\.00 a month\)/);
    await expect(quote(starter, "MONTHLY", [], 2.5)).rejects.toThrow(/how many mailboxes/);
    expect((await quote(starter, "MONTHLY", [], 3)).total).toBe(35700);
    const yearly = await quote(starter, "ANNUAL", [], 1);
    expect(yearly.total).toBe(118800);
    expect(yearly.lines.map((l) => [l.kind, l.quantity, l.unitCentavos])).toEqual([["PLAN", 1, 118800]]);
  });

  it("sets the mailbox limit from the number paid for; more start when paid, fewer at renewal", async () => {
    const { ctx, orgId, plan } = await setup();
    const { statement, subscription } = await subscribe(ctx, { planId: await plan("starter"), cycle: "MONTHLY", quantity: 5, method: "ONLINE" });
    expect(statement.totalCentavos).toBe(5 * 11900);
    await pay(statement.id, ctx);
    let e = (await getEntitlement(orgId, "mail"))!;
    expect(e.state).toBe("ACTIVE");
    expect(e.planCode).toBe("starter");
    expect(e.limits.mailboxes).toEqual({ value: 5, mode: "HARD" });
    expect(e.limits.storage_gb_per_mailbox).toEqual({ value: 10, mode: "HARD" });
    expect(e.features.map((f) => f.key)).toEqual(["mail.own_domain", "mail.shared_mailboxes"]);
    expect((await launcherExtras(orgId)).mail!.label).toMatch(/Setting up|Starter plan, active/);

    // 3 more: a prorated statement for the full period on day one; nothing changes until it is paid.
    const more = await changeQuantity(ctx, subscription.id, 8);
    if (more.mode !== "more") throw new Error("expected a statement");
    const [line] = await db().select().from(statementLines).where(eq(statementLines.statementId, more.statement.id));
    expect([line!.kind, line!.quantity, line!.unitCentavos]).toEqual(["PLAN", 3, 11900]);
    expect(more.statement.totalCentavos).toBe(3 * 11900);
    expect(await planQuantity(subscription.id)).toBe(5);
    await pay(more.statement.id, ctx);
    expect(await planQuantity(subscription.id)).toBe(8);
    e = (await getEntitlement(orgId, "mail"))!;
    expect(e.limits.mailboxes!.value).toBe(8);

    // Fewer: not below the monthly minimum, and only from the next period.
    await expect(changeQuantity(ctx, subscription.id, 2)).rejects.toThrow(/Monthly billing starts at 3/);
    expect((await changeQuantity(ctx, subscription.id, 4)).mode).toBe("scheduled");
    expect(await planQuantity(subscription.id)).toBe(8);
    const [sub] = await db().select().from(subscriptions).where(eq(subscriptions.id, subscription.id));
    const soon = new Date(`${addDays(sub!.currentPeriodEnd!, -3)}T04:00:00Z`);
    expect(await issueRenewals(soon)).toBe(1);
    const [renewal] = await db().select().from(billingStatements).where(and(eq(billingStatements.subscriptionId, subscription.id), eq(billingStatements.kind, "RENEWAL")));
    expect(renewal!.totalCentavos).toBe(4 * 11900);
    await pay(renewal!.id, ctx);
    await closePeriods(new Date(`${sub!.currentPeriodEnd!}T04:00:00Z`));
    expect(await planQuantity(subscription.id)).toBe(4);
    expect((await getEntitlement(orgId, "mail"))!.limits.mailboxes!.value).toBe(4);
    const [after] = await db().select().from(subscriptions).where(eq(subscriptions.id, subscription.id));
    expect(after!.scheduledQuantity).toBeNull();
  });

  it("keeps Sentire Ledger as a placeholder until staff put it on sale", async () => {
    const { orgId, plan } = await setup();
    await db().update(products).set({ onSale: false }).where(eq(products.code, "ledger"));
    expect((await launcherExtras(orgId)).ledger).toEqual({ label: "Not yet available on Sentire Cloud.", open: false });
    await expect(quote(await plan("solo"), "ANNUAL")).rejects.toThrow(/not on sale/i);
  });

  it("answers the paywall for mail features and for more mailboxes", async () => {
    const { ctx, orgId, plan } = await setup();
    expect(await cheapestUnlock(orgId, "mail", "mail.own_domain")).toMatchObject({ kind: "PLAN", code: "starter", priceCentavos: 118800, cycle: "ANNUAL", unitName: "mailbox" });
    expect(await cheapestUnlock(orgId, "mail", "mailboxes")).toMatchObject({ kind: "PLAN", code: "starter", priceCentavos: 11900, cycle: "MONTHLY", moreUnits: false });
    const { statement } = await subscribe(ctx, { planId: await plan("starter"), cycle: "ANNUAL", quantity: 1, method: "ONLINE" });
    await pay(statement.id, ctx);
    expect(await cheapestUnlock(orgId, "mail", "mailboxes")).toMatchObject({ code: "starter", priceCentavos: 118800, cycle: "ANNUAL", moreUnits: true });
  });
});
