-- The durable worker lanes select only their registered destinations. Existing
-- unpublished historical rows must not delay the newer worker destinations.
CREATE INDEX outbox_events_destination_pending_idx
    ON outbox_events (destination, next_attempt_at, id)
    WHERE published_at IS NULL;
