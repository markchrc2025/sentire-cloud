# Contract: Sentire Cloud and MailTide (v1, 8 Dec 2026)

The same file lives in both repos (`sentire-cloud/docs/contract/` and `Mailtide/webmail/docs/contract/`). Change both together.

## 1. Names

| Item | Value |
|---|---|
| App id | `mail`. MailTide sets `CLOUD_APP_ID=mail` |
| OIDC client id | `sentire-mail` |
| Issuer | staging `https://sentire-cloud-staging.apps.sentire.solutions`, production `https://cloud.sentire.solutions`. MailTide reads it from `CLOUD_ISSUER` and never hard-codes it |
| Redirect | `https://mailtide.sentire.solutions/auth/callback` |
| Post-logout redirect | `https://mailtide.sentire.solutions/` |
| Back-channel logout | `https://mailtide.sentire.solutions/api/auth/backchannel-logout` |
| Event endpoint | `https://mailtide.sentire.solutions/api/cloud/events` |
| Features | `mail.own_domain`, `mail.shared_mailboxes` |
| Limit keys | `mailboxes` (the number paid for), `storage_gb_per_mailbox`, `send_per_hour`, `send_per_day`. Each arrives as `{ "value": n or null, "mode": "HARD" }`; `null` means no limit. A key that is absent means MailTide's own default for that plan |

Sentire Cloud's catalog is the source of names. MailTide's old names (`mail.max_mailboxes`, `mail.storage_gb_per_mailbox`, `mail.send_per_hour`) are retired.

## 2. Sign-in

Authorization code with PKCE, client auth `client_secret_basic`, scopes `openid offline_access profile email org entitlements`. ID tokens are ES256; MailTide fetches the JWKS and picks the key by `kid`. Claims used: `sub`, `email`, `name`, `org_id`, `org_name`, `org_role`, `app_access`, `ent`.

## 3. What the entitlement means in MailTide

| `ent.state` | `ent.plan` | Subscription | MailTide behaviour |
|---|---|---|---|
| OFF | null | none, pending or expired | **Free limits** (1 mailbox on the shared domain, 5 GB, 50 an hour, 200 a day). Never "sending off" |
| ACTIVE | `starter` | active | Paid: features and limits from the entitlement |
| ACTIVE | `starter` | past due | Paid, plus a past-due banner. The banner comes from `billing.subscription.changed` (status `PAST_DUE`), or from `subscriptionStatus` in the entitlements API when reconciling |
| READ_ONLY | `starter` | suspended | Receive-only: sending off, receiving on, banner |
| OFF | null | cancelled (was paid) | Back to free limits. Mailboxes beyond the free one are read-only for 30 days. Nothing is deleted automatically |
| ACTIVE | null | none, with a staff override | **Complimentary**: features and limits from the override. Granted only by the Platform Owner, in Sentire Cloud (Admin > Organizations > Overrides) |

Apply an entitlement only when its `version` is newer than the stored one. Versions belong to one issuer: when the issuer changes (staging to production), stored versions, organization links and account links are cleared first.

## 4. An organization with no Mail subscription

A Sentire Cloud organization does not create a MailTide organization. Its members are personal users: after signing in with a Sentire Account each person links, or is given, one free mailbox on the shared domain. A MailTide organization is created only when a domain is connected and verified; the Sentire Cloud organization the person was signed in to at that moment is stored in `organizations.cloud_id`, and that person is the Org Owner. Connecting a domain needs `mail.own_domain`.

## 5. Events (Sentire Cloud to MailTide)

Envelope `sentire.event.v1`; header `X-Sentire-Signature: t=<unix>,v1=<hex HMAC-SHA256 of "<t>.<body>">` with the app's event secret; reject when `t` is more than 300 s away; apply each event id once.

| Event | MailTide does |
|---|---|
| `account.entitlement.changed` | Applies state, features and limits to the organization's mailboxes |
| `billing.subscription.changed` | Shows or clears the past-due banner; starts the 30-day read-only window on `CANCELLED` |
| `account.member.added`, `account.member.updated` | Updates the role cache. Data carries `userId`, `email`, `name`, `role`, `appIds` |
| `account.member.removed`, `account.sessions.revoked` | Ends that person's MailTide sessions for the organization at once and drops the cached role |
| `account.instance.ready` | Links the organization (`cloud_id`) if a domain is already connected |

Sentire Cloud sends these for paid organizations, and also for free organizations where a member may open MailTide. Removals are always sent. Delivery starts within 10 seconds; retries at 1, 5, 30, 120 and 720 minutes.

**How fast a removed member loses access:** within a minute. The event ends the session. As a fallback, MailTide refreshes the Cloud token for a session whose last check is older than 60 seconds; a revoked grant fails the refresh and the session ends.

**Reconcile:** nightly, and after any deploy, MailTide reads `GET /api/v1/entitlements/{orgId}/mail` (machine token, scope `entitlements:read`) for every linked organization.

## 6. Logout

Signing out of MailTide sends the browser to Cloud's end-session endpoint. Signing out of Cloud posts a `logout_token` to MailTide's back-channel logout address; MailTide checks its signature, issuer and audience, then ends every MailTide session of that `sub` (and `sid` when present).

## 7. Paywall

MailTide calls `GET /api/v1/paywall/card?feature=<key>&return=<url>` with the user's token for `mail.own_domain`, `mail.shared_mailboxes` and `mailboxes`, shows Cloud's card, and sends the person to `upgradeUrl`. `action: "ASK_OWNER"` posts to `/api/v1/upgrade-requests`. After payment Cloud returns to `return` with `?entitlement=refresh`.

## 8. Activation and cancellation

MailTide is one shared site (`products.shared_site`). A paid subscription is ready at once: no "Setting up your app", no staff step. Cancelling queues no export or delete job in Sentire Cloud.

## 9. The allow-list (while Cloud is on staging)

Every Cloud switch in MailTide applies only to what is listed in `CLOUD_ALLOW_ORGS` (Sentire Cloud organization ids), `CLOUD_ALLOW_DOMAINS` and `CLOUD_ALLOW_MAILBOXES`. Anything else behaves exactly as before: no Sentire Account sign-in, no event applied, no mail server setting changed. Real customers are never pointed at Cloud staging.
