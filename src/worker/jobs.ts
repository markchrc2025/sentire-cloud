import { checkAllServices } from "@/server/hosting/status";
import { rotateKeysIfDue } from "@/server/oidc/keys";
import { purgeExpiredOidcPayloads } from "@/server/oidc/adapter";
import { billingDaily } from "@/server/billing/daily";
import { reconcilePendingCheckouts } from "@/server/billing/payments";
import { bootstrapStaff } from "@/server/admin/bootstrap";
import { runProvisioningJobs } from "@/server/hosting/instances";

export interface JobDef<T = unknown> {
  name: string;
  cron?: string;
  handler: (data: T) => Promise<unknown>;
}

/** Every background job. Later phases add renewals, dunning, event delivery and provisioning. */
export const jobs: JobDef[] = [
  { name: "status.check", cron: "* * * * *", handler: async () => { await checkAllServices(); await bootstrapStaff(); } },
  { name: "oidc.rotate-keys", cron: "17 3 * * *", handler: () => rotateKeysIfDue() },
  { name: "oidc.purge", cron: "29 3 * * *", handler: () => purgeExpiredOidcPayloads() },
  // Hourly so a past-due or suspended state is never more than an hour late; every step is idempotent.
  { name: "hosting.jobs", cron: "* * * * *", handler: () => runProvisioningJobs() },
  // A paid checkout is recorded within a minute even when the provider's webhook is late or missing.
  { name: "billing.reconcile", cron: "* * * * *", handler: () => reconcilePendingCheckouts() },
  { name: "billing.daily", cron: "7 * * * *", handler: () => billingDaily() },
];
