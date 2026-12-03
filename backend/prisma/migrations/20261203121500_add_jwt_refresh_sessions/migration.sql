ALTER TABLE "sessions" ADD COLUMN "id" UUID;
UPDATE "sessions" SET "id" = gen_random_uuid() WHERE "id" IS NULL;
ALTER TABLE "sessions" ALTER COLUMN "id" SET NOT NULL;
ALTER TABLE "sessions" ADD COLUMN "revoked_at" TIMESTAMPTZ(3);

CREATE TABLE "refresh_tokens" (
    "token_hash" TEXT NOT NULL,
    "session_id" UUID NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "used_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("token_hash")
);

INSERT INTO "refresh_tokens" ("token_hash", "session_id", "expires_at", "created_at")
SELECT "token_hash", "id", "expires_at", "created_at" FROM "sessions";

ALTER TABLE "sessions" DROP CONSTRAINT "sessions_pkey";
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_pkey" PRIMARY KEY ("id");
ALTER TABLE "sessions" DROP COLUMN "token_hash";

CREATE INDEX "refresh_tokens_session_id_idx" ON "refresh_tokens"("session_id");
CREATE INDEX "refresh_tokens_expires_at_idx" ON "refresh_tokens"("expires_at");

ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_session_id_fkey"
    FOREIGN KEY ("session_id") REFERENCES "sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
