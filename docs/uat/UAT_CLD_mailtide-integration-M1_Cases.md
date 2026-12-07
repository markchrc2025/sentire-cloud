# UAT: Sentire Cloud and MailTide integration, M1 (Cloud staging)

- **Build:** sentire-cloud `main` after the M1 pull request. **Where:** https://sentire-cloud-staging.apps.sentire.solutions
- **Who runs it:** cases marked OWNER need the owner (staff sign-in with two-factor, or a payment). The rest are covered by automated tests (`tests/integration/mail-integration.test.ts`).
- **Test card:** 4343 4343 4343 4345, any future expiry, any CVC (see `PayMongo_Test_Data.md`).

| # | Case | Steps | Expected | Who |
|---|---|---|---|---|
| M1-01 | Free organization sends member events | Automated | `account.member.added` and `account.member.removed` are queued for app `mail` for an organization with no Mail subscription; data carries `email` and `name` | Auto |
| M1-02 | Organization that does not use MailTide | Automated | Only removals are queued for app `mail` | Auto |
| M1-03 | Paid Mail is ready at once | 1. Sign in as an Owner. 2. Billing > Subscribe > MailTide Starter, yearly, 2 mailboxes. 3. Pay with the test card. 4. Open the Apps page | The MailTide card says "Starter plan, active." at once. It never says "Setting up your app" | OWNER |
| M1-04 | Cancelling Mail queues no export | 1. As staff open Admin > Organizations > the organization of M1-03. 2. Note the Instances section after the subscription is cancelled (use M1-08 to reach the period end) | Instance `mail` stays ACTIVE; no EXPORT or DELETE job is listed | OWNER |
| M1-05 | Override with limits (Complimentary) | 1. As staff open Admin > Organizations > an organization with no Mail subscription. 2. Under Overrides type app `mail`, features `mail.own_domain, mail.shared_mailboxes`, limits `mailboxes=5, storage_gb_per_mailbox=10`, state ACTIVE, reason "Complimentary". 3. Add override | The Entitlements table shows `mail ACTIVE` with both features and `mailboxes=5(HARD)`; the override line shows the limits | OWNER |
| M1-06 | Wrong limit text is refused | In the same form type limits `mailboxes five` and save | Message: "Write each limit as key=number, for example mailboxes=5." Nothing is saved | OWNER |
| M1-07 | Send limits reach the entitlement | Automated | `send_per_hour` and `send_per_day` appear in the entitlement when the plan has them | Auto |
| M1-08 | Staging date tool | 1. As staff open the organization of M1-03. 2. Next to the subscription pick a date 7 days before the period end and click "Staging only: run billing as of this date". 3. Repeat with the period end, then 8 days after, then 30 days after | Status goes ACTIVE (renewal statement issued), PAST_DUE, SUSPENDED, CANCELLED. Entitlement goes ACTIVE, ACTIVE, READ_ONLY, OFF. Other organizations do not change | OWNER |
| M1-09 | Date tool is refused in production | Automated | "Moving billing dates is only possible on staging." | Auto |
| M1-10 | Entitlements API shows past due | Developer check in M2, when MailTide has its machine token: `GET /api/v1/entitlements/{orgId}/mail` for the organization of M1-08 while past due | `subscriptionStatus` is `PAST_DUE` while `state` is `ACTIVE` | Developer |
