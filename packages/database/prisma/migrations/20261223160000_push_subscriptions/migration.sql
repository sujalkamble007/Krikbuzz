CREATE TABLE "push_subscriptions" (
    "endpoint" TEXT NOT NULL PRIMARY KEY,
    "user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "last_seq" BIGINT NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "push_subscriptions_user_id_idx" ON "push_subscriptions"("user_id");
