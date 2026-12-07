import { beforeEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/server/db/client";
import { appAccess, apps, checkoutSessions, deliveries, events, instances, memberships, plans, provisioningJobs, subscriptions, users } from "@/server/db/schema";
import { wire } from "@/server/wire";
import { ensureRegistry } from "@/server/account/registry";
import { seedCatalog } from "@/server/billing/catalog";
import { setCancelAtPeriodEnd, subscribe } from "@/server/billing/subscriptions";
import { handleWebhook, startCheckout } from "@/server/billing/payments";
import { testSignature } from "@/server/billing/providers/test";
import { billingAsOf, closePeriods } from "@/server/billing/daily";
import { createOrganization, removeMember } from "@/server/account/orgs";
import { signUp } from "@/server/account/service";
import { orgContext, type OrgContext } from "@/server/db/dal";
import { getEntitlement } from "@/server/entitlements/compute";
import { addOverride, advanceBilling, parseOverrideLimits } from "@/server/admin/actions-core";
import { encrypt } from "@/lib/crypto";
import { addDays } from "@/lib/time";
import { resetDb } from "../helpers";

/** Sentire Cloud and MailTide integration, milestone M1 (Cloud gaps G1 to G6 and the staging date tool). */
wire();
beforeEach(resetDb);

async function setup(appIds: string[] = ["mail"]) {
  await seedCatalog();
  await ensureRegistry();
  await db().update(apps).set({ eventEndpoint: "https://mailtide.example/api/cloud/events", eventSecretEnc: encrypt("mail-event-secret-mail-event-secret") }).where(eq(apps.appId, "mail"));
  await signUp({ name: "Owner One", email: "owner@x.ph", password: "a-long-safe-passphrase", acceptTerms: true, marketing: false });
  const [u] = await db().select().from(users);
  await db().update(users).set({ emailVerified: true });
  const org = await createOrganization(u!.id, { registeredName: "Dela Cruz Trading Inc.", tin: "123456789", address: "Marikina City", vatStatus: "NON_VAT", billingEmail: "billing@delacruz.ph" }, appIds);
  const ctx = orgContext({ organizationId: org.id, actorId: u!.id });
  const [starter] = await db().select().from(plans).where(eq(plans.code, "starter"));
  return { ctx, orgId: org.id, userId: u!.id, starter: starter!.id };
}

async function pay(statementId: string, ctx: OrgContext) {
  await startCheckout(ctx, statementId);
  const [cs] = await db().select().from(checkoutSessions).where(and(eq(checkoutSessions.statementId, statementId), eq(checkoutSessions.status, "PENDING")));
  const body = JSON.stringify({ id: `evt_${cs!.id}`, type: "paid", ref: cs!.providerRef, amount: cs!.amountCentavos });
  await handleWebhook("test", new Headers({ "x-test-signature": testSignature(body) }), body);
}

async function sentToMail(orgId: string) {
  const rows = await db().select({ type: events.type, data: events.data }).from(deliveries).innerJoin(events, eq(events.eventId, deliveries.eventId)).where(and(eq(deliveries.appId, "mail"), eq(deliveries.organizationId, orgId)));
  return rows.map((r) => ({ type: r.type, data: (r.data as { data: Record<string, unknown> }).data }));
}

describe("G1 and G4: a free MailTide organization still sends its member events, with email and name", () => {
  it("delivers member added and member removed to MailTide though nothing is paid", async () => {
    const { ctx, orgId } = await setup();
    expect(await getEntitlement(orgId, "mail")).toBeNull();
    let sent = await sentToMail(orgId);
    const added = sent.find((e) => e.type === "account.member.added")!;
    expect(added.data).toMatchObject({ role: "OWNER", email: "owner@x.ph", name: "Owner One" });

    await signUp({ name: "Maria Member", email: "maria@x.ph", password: "a-long-safe-passphrase", acceptTerms: true, marketing: false });
    const [maria] = await db().select().from(users).where(eq(users.email, "maria@x.ph"));
    const [m] = await db().insert(memberships).values({ organizationId: orgId, userId: maria!.id, role: "MEMBER" }).returning();
    await db().insert(appAccess).values({ organizationId: orgId, membershipId: m!.id, appId: "mail" });
    await removeMember(ctx, m!.id);
    sent = await sentToMail(orgId);
    const removed = sent.find((e) => e.type === "account.member.removed")!;
    expect(removed.data).toMatchObject({ userId: maria!.id, email: "maria@x.ph", name: "Maria Member" });
  });

  it("sends an organization that does not use MailTide nothing but removals", async () => {
    const { ctx, orgId } = await setup([]);
    await db().delete(appAccess).where(eq(appAccess.organizationId, orgId));
    await db().delete(deliveries).where(eq(deliveries.organizationId, orgId));
    await signUp({ name: "Maria Member", email: "maria@x.ph", password: "a-long-safe-passphrase", acceptTerms: true, marketing: false });
    const [maria] = await db().select().from(users).where(eq(users.email, "maria@x.ph"));
    const [m] = await db().insert(memberships).values({ organizationId: orgId, userId: maria!.id, role: "MEMBER" }).returning();
    const { changeRole } = await import("@/server/account/orgs");
    await changeRole(ctx, m!.id, "BILLING");
    expect(await sentToMail(orgId)).toHaveLength(0);
    await removeMember(ctx, m!.id);
    expect((await sentToMail(orgId)).map((e) => e.type).sort()).toEqual(["account.member.removed", "account.sessions.revoked"]);
  });
});

describe("G2 and G3: MailTide is one shared site", () => {
  it("is ready as soon as it is paid, and cancelling queues no export or delete", async () => {
    const { ctx, orgId, starter } = await setup();
    const { statement, subscription } = await subscribe(ctx, { planId: starter, cycle: "ANNUAL", quantity: 2, method: "ONLINE" });
    await pay(statement.id, ctx);
    const [inst] = await db().select().from(instances).where(and(eq(instances.organizationId, orgId), eq(instances.appId, "mail")));
    expect(inst!.status).toBe("ACTIVE");
    expect(inst!.baseUrl).toBe("https://mailtide.sentire.solutions");
    expect(await db().select().from(provisioningJobs).where(eq(provisioningJobs.organizationId, orgId))).toHaveLength(0);
    expect((await sentToMail(orgId)).some((e) => e.type === "account.instance.ready")).toBe(true);

    await setCancelAtPeriodEnd(ctx, subscription.id, true);
    const [sub] = await db().select().from(subscriptions).where(eq(subscriptions.id, subscription.id));
    await closePeriods(new Date(`${sub!.currentPeriodEnd!}T04:00:00Z`));
    const [after] = await db().select().from(subscriptions).where(eq(subscriptions.id, subscription.id));
    expect(after!.status).toBe("CANCELLED");
    expect(await db().select().from(provisioningJobs).where(eq(provisioningJobs.organizationId, orgId))).toHaveLength(0);
    const [inst2] = await db().select().from(instances).where(eq(instances.id, inst!.id));
    expect(inst2!.status).toBe("ACTIVE");
    const e = (await getEntitlement(orgId, "mail"))!;
    expect([e.state, e.planCode]).toEqual(["OFF", null]);
  });
});

describe("G5 and G6: send limits and Complimentary through a staff override", () => {
  it("reads limits typed as key=number", () => {
    expect(parseOverrideLimits("mailboxes=5, storage_gb_per_mailbox=10, send_per_hour=unlimited")).toEqual({
      mailboxes: { value: 5, mode: "HARD" },
      storage_gb_per_mailbox: { value: 10, mode: "HARD" },
      send_per_hour: { value: null, mode: "HARD" },
    });
    expect(() => parseOverrideLimits("mailboxes five")).toThrow(/key=number/);
  });

  it("a Complimentary override gives a free organization the paid features and a mailbox count", async () => {
    const { orgId, userId } = await setup();
    await addOverride(userId, { organizationId: orgId, appId: "mail", features: ["mail.own_domain", "mail.shared_mailboxes"], forceState: "ACTIVE", limits: parseOverrideLimits("mailboxes=5, storage_gb_per_mailbox=10"), reason: "Complimentary: granted by the Platform Owner", expiresAt: null });
    const e = (await getEntitlement(orgId, "mail"))!;
    expect([e.state, e.planCode]).toEqual(["ACTIVE", null]);
    expect(e.features.map((f) => [f.key, f.source])).toEqual([["mail.own_domain", "OVERRIDE"], ["mail.shared_mailboxes", "OVERRIDE"]]);
    expect(e.limits.mailboxes).toEqual({ value: 5, mode: "HARD" });
    expect((await sentToMail(orgId)).some((x) => x.type === "account.entitlement.changed")).toBe(true);
  });

  it("carries send_per_hour and send_per_day from the plan once the owner sets them", async () => {
    const { ctx, orgId, starter } = await setup();
    await db().update(plans).set({ limits: { storageGbPerMailbox: 10, sendPerHour: 100, sendPerDay: 500 } }).where(eq(plans.id, starter));
    const { statement } = await subscribe(ctx, { planId: starter, cycle: "ANNUAL", quantity: 1, method: "ONLINE" });
    await pay(statement.id, ctx);
    const e = (await getEntitlement(orgId, "mail"))!;
    expect(e.limits.send_per_hour).toEqual({ value: 100, mode: "HARD" });
    expect(e.limits.send_per_day).toEqual({ value: 500, mode: "HARD" });
  });
});

describe("staging date tool: one subscription moves to a later day in minutes", () => {
  it("goes past due, suspended (receive-only) and cancelled, and back to active when paid", async () => {
    const { ctx, orgId, userId, starter } = await setup();
    const { statement, subscription } = await subscribe(ctx, { planId: starter, cycle: "MONTHLY", quantity: 3, method: "ONLINE" });
    await pay(statement.id, ctx);
    const [sub] = await db().select().from(subscriptions).where(eq(subscriptions.id, subscription.id));
    const end = sub!.currentPeriodEnd!;

    await advanceBilling(userId, subscription.id, addDays(end, -7)); // renewal statement issued
    expect((await advanceBilling(userId, subscription.id, end)).status).toBe("PAST_DUE");
    expect((await getEntitlement(orgId, "mail"))!.state).toBe("ACTIVE");
    expect((await sentToMail(orgId)).some((e) => e.type === "billing.subscription.changed" && e.data.status === "PAST_DUE")).toBe(true);

    expect((await advanceBilling(userId, subscription.id, addDays(end, 8))).status).toBe("SUSPENDED");
    expect((await getEntitlement(orgId, "mail"))!.state).toBe("READ_ONLY");

    expect((await advanceBilling(userId, subscription.id, addDays(end, 30))).status).toBe("CANCELLED");
    const e = (await getEntitlement(orgId, "mail"))!;
    expect([e.state, e.planCode]).toEqual(["OFF", null]);
  });

  it("leaves every other subscription alone", async () => {
    const a = await setup();
    const { statement, subscription } = await subscribe(a.ctx, { planId: a.starter, cycle: "MONTHLY", quantity: 3, method: "ONLINE" });
    await pay(statement.id, a.ctx);
    const other = await createOrganization(a.userId, { registeredName: "Other Co", tin: "987654321", address: "Pasig City", vatStatus: "NON_VAT", billingEmail: "b@other.ph" }, ["mail"]);
    const octx = orgContext({ organizationId: other.id, actorId: a.userId });
    const o = await subscribe(octx, { planId: a.starter, cycle: "MONTHLY", quantity: 3, method: "ONLINE" });
    await pay(o.statement.id, octx);
    const [sub] = await db().select().from(subscriptions).where(eq(subscriptions.id, subscription.id));
    await billingAsOf(subscription.id, addDays(sub!.currentPeriodEnd!, 40));
    const [untouched] = await db().select().from(subscriptions).where(eq(subscriptions.id, o.subscription.id));
    expect(untouched!.status).toBe("ACTIVE");
  });

  it("is refused in production", async () => {
    const { ctx, starter } = await setup();
    const { subscription } = await subscribe(ctx, { planId: starter, cycle: "MONTHLY", quantity: 3, method: "ONLINE" });
    const env = process.env as Record<string, string | undefined>;
    const [nodeEnv, sentireEnv] = [env.NODE_ENV, env.SENTIRE_ENV];
    env.NODE_ENV = "production";
    delete env.SENTIRE_ENV;
    try {
      await expect(billingAsOf(subscription.id, "2030-01-01")).rejects.toThrow(/only possible on staging/);
      env.SENTIRE_ENV = "staging";
      await expect(billingAsOf(subscription.id, "not-a-date")).rejects.toThrow(/YYYY-MM-DD/);
    } finally {
      env.NODE_ENV = nodeEnv;
      if (sentireEnv === undefined) delete env.SENTIRE_ENV;
      else env.SENTIRE_ENV = sentireEnv;
    }
  });
});
