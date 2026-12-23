-- Persist AI/fallback provenance for commentary and innings summaries.
-- Existing rows receive the explicit 'legacy' value via the column defaults;
-- they are never reclassified as AI-generated after the fact.
ALTER TABLE "commentaries"
    ADD COLUMN "source" TEXT NOT NULL DEFAULT 'legacy',
    ADD COLUMN "status" TEXT NOT NULL DEFAULT 'legacy';

ALTER TABLE "commentaries"
    ADD CONSTRAINT "commentaries_source_check"
        CHECK ("source" IN ('ai', 'fallback', 'legacy')),
    ADD CONSTRAINT "commentaries_status_check"
        CHECK ("status" IN ('generated', 'fallback', 'legacy'));

ALTER TABLE "innings_summaries"
    ADD COLUMN "source" TEXT NOT NULL DEFAULT 'legacy';

ALTER TABLE "innings_summaries"
    ADD CONSTRAINT "innings_summaries_source_check"
        CHECK ("source" IN ('ai', 'fallback', 'legacy'));
