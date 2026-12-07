ALTER TABLE "products" ADD COLUMN "shared_site" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- MailTide is one shared site: ready as soon as it is paid, and cancelling queues no export or delete job (owner decision, Dec 2026).
UPDATE "products" SET "shared_site" = true WHERE "code" = 'mail';
