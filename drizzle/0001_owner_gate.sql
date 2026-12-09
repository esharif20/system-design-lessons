CREATE UNIQUE INDEX "account_provider_account_uq" ON "account" USING btree ("provider_id","account_id");--> statement-breakpoint
ALTER TABLE "user" DROP COLUMN "github_id";