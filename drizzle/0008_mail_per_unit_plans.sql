ALTER TABLE "plans" ADD COLUMN "unit_name" text;--> statement-breakpoint
ALTER TABLE "plans" ADD COLUMN "unit_plural" text;--> statement-breakpoint
ALTER TABLE "plans" ADD COLUMN "min_monthly_units" integer;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "free_without_subscription" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "scheduled_quantity" integer;