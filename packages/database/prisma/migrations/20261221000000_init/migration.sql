-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "user_role" AS ENUM ('fan', 'admin');

-- CreateEnum
CREATE TYPE "match_round_status" AS ENUM ('active', 'completed');

-- CreateEnum
CREATE TYPE "innings_status" AS ENUM ('pending', 'active', 'completed');

-- CreateEnum
CREATE TYPE "over_status" AS ENUM ('upcoming', 'active', 'closed');

-- CreateEnum
CREATE TYPE "extra_type" AS ENUM ('wide', 'no_ball', 'bye', 'leg_bye');

-- CreateEnum
CREATE TYPE "prediction_bucket" AS ENUM ('0-5', '6-10', '11+');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "email_normalized" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "role" "user_role" NOT NULL DEFAULT 'fan',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "teams" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "short_name" TEXT NOT NULL,

    CONSTRAINT "teams_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "players" (
    "id" UUID NOT NULL,
    "team_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL,

    CONSTRAINT "players_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "matches" (
    "id" TEXT NOT NULL,
    "home_team_id" TEXT NOT NULL,
    "away_team_id" TEXT NOT NULL,
    "last_seq" BIGINT NOT NULL DEFAULT 0,
    "next_due_at" TIMESTAMPTZ,

    CONSTRAINT "matches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "match_rounds" (
    "id" UUID NOT NULL,
    "match_id" TEXT NOT NULL,
    "round_no" INTEGER NOT NULL,
    "status" "match_round_status" NOT NULL,
    "started_at" TIMESTAMPTZ NOT NULL,
    "completed_at" TIMESTAMPTZ,
    "result" TEXT,

    CONSTRAINT "match_rounds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "innings" (
    "id" UUID NOT NULL,
    "round_id" UUID NOT NULL,
    "innings_no" INTEGER NOT NULL,
    "batting_team_id" TEXT NOT NULL,
    "runs" INTEGER NOT NULL DEFAULT 0,
    "wickets" INTEGER NOT NULL DEFAULT 0,
    "legal_balls" INTEGER NOT NULL DEFAULT 0,
    "target" INTEGER,
    "status" "innings_status" NOT NULL DEFAULT 'pending',
    "state_json" JSONB,

    CONSTRAINT "innings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "overs" (
    "id" UUID NOT NULL,
    "innings_id" UUID NOT NULL,
    "over_no" INTEGER NOT NULL,
    "runs" INTEGER NOT NULL DEFAULT 0,
    "legal_balls" INTEGER NOT NULL DEFAULT 0,
    "started_at" TIMESTAMPTZ,
    "closed_at" TIMESTAMPTZ,
    "status" "over_status" NOT NULL DEFAULT 'upcoming',

    CONSTRAINT "overs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "balls" (
    "id" UUID NOT NULL,
    "match_id" TEXT NOT NULL,
    "over_id" UUID NOT NULL,
    "seq" BIGINT NOT NULL,
    "striker_id" UUID NOT NULL,
    "non_striker_id" UUID NOT NULL,
    "bowler_id" UUID NOT NULL,
    "dismissed_player_id" UUID,
    "bat_runs" INTEGER NOT NULL,
    "extra_runs" INTEGER NOT NULL DEFAULT 0,
    "extra_type" "extra_type",
    "is_legal" BOOLEAN NOT NULL,
    "is_wicket" BOOLEAN NOT NULL DEFAULT false,
    "dismissal_kind" TEXT,
    "score_runs" INTEGER NOT NULL,
    "score_wickets" INTEGER NOT NULL,
    "score_legal_balls" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "balls_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "predictions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "over_id" UUID NOT NULL,
    "bucket" "prediction_bucket" NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "predictions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prediction_settlements" (
    "id" UUID NOT NULL,
    "prediction_id" UUID NOT NULL,
    "actual_bucket" "prediction_bucket" NOT NULL,
    "points" INTEGER NOT NULL,
    "settled_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "prediction_settlements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leaderboard_entries" (
    "id" UUID NOT NULL,
    "round_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "points" INTEGER NOT NULL DEFAULT 0,
    "exact_count" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "leaderboard_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chat_messages" (
    "id" UUID NOT NULL,
    "match_id" TEXT NOT NULL,
    "user_id" UUID NOT NULL,
    "text" TEXT NOT NULL,
    "moderated_at" TIMESTAMPTZ NOT NULL,
    "idempotency_key" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "commentaries" (
    "id" UUID NOT NULL,
    "ball_id" UUID NOT NULL,
    "text" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "commentaries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "innings_summaries" (
    "id" UUID NOT NULL,
    "innings_id" UUID NOT NULL,
    "summary" TEXT NOT NULL,
    "highlights" TEXT[],
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "innings_summaries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outbox_events" (
    "id" UUID NOT NULL,
    "match_id" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "event_type" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "destination" TEXT NOT NULL,
    "attempt_count" INTEGER NOT NULL DEFAULT 0,
    "next_attempt_at" TIMESTAMPTZ NOT NULL,
    "claim_token" TEXT,
    "claim_expires_at" TIMESTAMPTZ,
    "published_at" TIMESTAMPTZ,
    "last_error" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "outbox_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_normalized_key" ON "users"("email_normalized");

-- CreateIndex
CREATE UNIQUE INDEX "match_rounds_match_id_round_no_key" ON "match_rounds"("match_id", "round_no");

-- CreateIndex
CREATE UNIQUE INDEX "innings_round_id_innings_no_key" ON "innings"("round_id", "innings_no");

-- CreateIndex
CREATE UNIQUE INDEX "overs_innings_id_over_no_key" ON "overs"("innings_id", "over_no");

-- CreateIndex
CREATE INDEX "balls_over_id_seq_idx" ON "balls"("over_id", "seq");

-- CreateIndex
CREATE UNIQUE INDEX "balls_match_id_seq_key" ON "balls"("match_id", "seq");

-- CreateIndex
CREATE INDEX "predictions_over_id_idx" ON "predictions"("over_id");

-- CreateIndex
CREATE UNIQUE INDEX "predictions_user_id_over_id_key" ON "predictions"("user_id", "over_id");

-- CreateIndex
CREATE UNIQUE INDEX "prediction_settlements_prediction_id_key" ON "prediction_settlements"("prediction_id");

-- CreateIndex
CREATE INDEX "leaderboard_entries_round_id_points_exact_count_idx" ON "leaderboard_entries"("round_id", "points" DESC, "exact_count" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "leaderboard_entries_round_id_user_id_key" ON "leaderboard_entries"("round_id", "user_id");

-- CreateIndex
CREATE INDEX "chat_messages_match_id_created_at_id_idx" ON "chat_messages"("match_id", "created_at", "id");

-- CreateIndex
CREATE UNIQUE INDEX "chat_messages_match_id_user_id_idempotency_key_key" ON "chat_messages"("match_id", "user_id", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "commentaries_ball_id_key" ON "commentaries"("ball_id");

-- CreateIndex
CREATE UNIQUE INDEX "innings_summaries_innings_id_key" ON "innings_summaries"("innings_id");

-- CreateIndex
CREATE UNIQUE INDEX "outbox_events_event_id_destination_key" ON "outbox_events"("event_id", "destination");

-- AddForeignKey
ALTER TABLE "players" ADD CONSTRAINT "players_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "matches" ADD CONSTRAINT "matches_home_team_id_fkey" FOREIGN KEY ("home_team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "matches" ADD CONSTRAINT "matches_away_team_id_fkey" FOREIGN KEY ("away_team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_rounds" ADD CONSTRAINT "match_rounds_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "innings" ADD CONSTRAINT "innings_round_id_fkey" FOREIGN KEY ("round_id") REFERENCES "match_rounds"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "innings" ADD CONSTRAINT "innings_batting_team_id_fkey" FOREIGN KEY ("batting_team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "overs" ADD CONSTRAINT "overs_innings_id_fkey" FOREIGN KEY ("innings_id") REFERENCES "innings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "balls" ADD CONSTRAINT "balls_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "balls" ADD CONSTRAINT "balls_over_id_fkey" FOREIGN KEY ("over_id") REFERENCES "overs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "balls" ADD CONSTRAINT "balls_striker_id_fkey" FOREIGN KEY ("striker_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "balls" ADD CONSTRAINT "balls_non_striker_id_fkey" FOREIGN KEY ("non_striker_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "balls" ADD CONSTRAINT "balls_bowler_id_fkey" FOREIGN KEY ("bowler_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "balls" ADD CONSTRAINT "balls_dismissed_player_id_fkey" FOREIGN KEY ("dismissed_player_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_over_id_fkey" FOREIGN KEY ("over_id") REFERENCES "overs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prediction_settlements" ADD CONSTRAINT "prediction_settlements_prediction_id_fkey" FOREIGN KEY ("prediction_id") REFERENCES "predictions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leaderboard_entries" ADD CONSTRAINT "leaderboard_entries_round_id_fkey" FOREIGN KEY ("round_id") REFERENCES "match_rounds"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leaderboard_entries" ADD CONSTRAINT "leaderboard_entries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commentaries" ADD CONSTRAINT "commentaries_ball_id_fkey" FOREIGN KEY ("ball_id") REFERENCES "balls"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "innings_summaries" ADD CONSTRAINT "innings_summaries_innings_id_fkey" FOREIGN KEY ("innings_id") REFERENCES "innings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outbox_events" ADD CONSTRAINT "outbox_events_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- PostgreSQL-native partial indexes
CREATE UNIQUE INDEX "match_rounds_one_active_per_match" ON "match_rounds" ("match_id") WHERE "status" = 'active';

CREATE INDEX "outbox_events_pending_idx" ON "outbox_events" ("next_attempt_at", "id") WHERE "published_at" IS NULL;

-- PostgreSQL CHECK constraints
ALTER TABLE "matches"
  ADD CONSTRAINT "matches_distinct_teams_check" CHECK ("home_team_id" <> "away_team_id"),
  ADD CONSTRAINT "matches_last_seq_nonnegative_check" CHECK ("last_seq" >= 0);

ALTER TABLE "match_rounds"
  ADD CONSTRAINT "match_rounds_round_no_positive_check" CHECK ("round_no" > 0);

ALTER TABLE "innings"
  ADD CONSTRAINT "innings_innings_no_positive_check" CHECK ("innings_no" > 0),
  ADD CONSTRAINT "innings_runs_nonnegative_check" CHECK ("runs" >= 0),
  ADD CONSTRAINT "innings_legal_balls_nonnegative_check" CHECK ("legal_balls" >= 0),
  ADD CONSTRAINT "innings_wickets_range_check" CHECK ("wickets" BETWEEN 0 AND 10);

ALTER TABLE "overs"
  ADD CONSTRAINT "overs_over_no_positive_check" CHECK ("over_no" > 0),
  ADD CONSTRAINT "overs_runs_nonnegative_check" CHECK ("runs" >= 0),
  ADD CONSTRAINT "overs_legal_balls_range_check" CHECK ("legal_balls" BETWEEN 0 AND 6),
  ADD CONSTRAINT "overs_closed_after_started_check" CHECK ("closed_at" IS NULL OR "started_at" IS NULL OR "closed_at" >= "started_at");

ALTER TABLE "balls"
  ADD CONSTRAINT "balls_seq_positive_check" CHECK ("seq" > 0),
  ADD CONSTRAINT "balls_bat_runs_nonnegative_check" CHECK ("bat_runs" >= 0),
  ADD CONSTRAINT "balls_extra_runs_nonnegative_check" CHECK ("extra_runs" >= 0),
  ADD CONSTRAINT "balls_score_runs_nonnegative_check" CHECK ("score_runs" >= 0),
  ADD CONSTRAINT "balls_score_wickets_range_check" CHECK ("score_wickets" BETWEEN 0 AND 10),
  ADD CONSTRAINT "balls_score_legal_balls_nonnegative_check" CHECK ("score_legal_balls" >= 0);

ALTER TABLE "prediction_settlements"
  ADD CONSTRAINT "prediction_settlements_points_check" CHECK ("points" IN (0, 3, 10));

ALTER TABLE "leaderboard_entries"
  ADD CONSTRAINT "leaderboard_entries_points_nonnegative_check" CHECK ("points" >= 0),
  ADD CONSTRAINT "leaderboard_entries_exact_count_nonnegative_check" CHECK ("exact_count" >= 0);

ALTER TABLE "innings_summaries"
  ADD CONSTRAINT "innings_summaries_highlights_length_check" CHECK (array_length("highlights", 1) = 3);

ALTER TABLE "outbox_events"
  ADD CONSTRAINT "outbox_events_attempt_count_nonnegative_check" CHECK ("attempt_count" >= 0);
