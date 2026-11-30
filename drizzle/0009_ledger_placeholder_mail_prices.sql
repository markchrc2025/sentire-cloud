-- Owner decisions of 30 Nov 2026.
-- 1. Sentire Ledger is a placeholder: customers cannot subscribe on their own. Organizations that already pay keep their subscription.
UPDATE "products" SET "on_sale" = false WHERE "code" = 'ledger';
--> statement-breakpoint
-- 2. MailTide Starter: PHP 119 a month on monthly billing, PHP 99 a month on yearly billing (PHP 1,188 a year). Nobody has paid at the first prices.
UPDATE "prices" SET "amount_centavos" = 11900 WHERE "cycle" = 'MONTHLY' AND "amount_centavos" = 9900 AND "plan_id" IN (SELECT pl."id" FROM "plans" pl JOIN "products" pr ON pr."id" = pl."product_id" WHERE pr."code" = 'mail' AND pl."code" = 'starter');
--> statement-breakpoint
UPDATE "prices" SET "amount_centavos" = 118800 WHERE "cycle" = 'ANNUAL' AND "amount_centavos" = 99000 AND "plan_id" IN (SELECT pl."id" FROM "plans" pl JOIN "products" pr ON pr."id" = pl."product_id" WHERE pr."code" = 'mail' AND pl."code" = 'starter');
