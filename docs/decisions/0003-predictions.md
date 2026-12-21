# 0003 · Prediction fairness

**Status.** Adopted transaction design. The tie-breaker and incomplete-over rules below are proposals for Phase 8.

**Problem.** A fan may submit twice or race the first delivery. A worker can retry settlement after updating points. The supplied plan requires deterministic ranks and a policy for an incomplete over but leaves both choices open.

**Considered approaches.** Client countdowns and pre-insert checks can race. Compare a shared over lock and database constraints with an external lock. For partial overs, compare voiding a shortened over with scoring the runs actually recorded. For ties, compare earliest submission with a stable ranking on recorded results.

**Selected approach.** Accept predictions for the next over as specified by the original assignment. Lock the over for both submission and first delivery, including a wide or no-ball. Enforce one prediction per fan and over. Add points only for a newly inserted settlement. Aggregate per round.

**Proposed policy.** At innings close, settle a started final over using actual runs including extras. Void an over that never started and award no points. For example, a successful chase after two balls totaling six runs places that over in `6-10`. Sort by points descending, then exact predictions descending, then stable user ID ascending.

**Reasoning.** Database arbitration gives both writers one cutoff. The proposed policy uses observable play, avoids extrapolation and yields repeatable rankings.

**Trade-offs.** A short over favors lower buckets. User ID breaks otherwise equal results arbitrarily. A stale client can send the same innings and over numbers after rollover because the supplied payload omits round identity.

**Consequences.** The original assignment has now been reviewed and leaves tie-breaking and shortened-over treatment unspecified. Finalize these project policies and stale-request behavior in Phase 8. Preserve the supplied request shape. Test both locking orders, opening extras, cutoff, rejection of more distant overs, duplicate settlement, a shortened chase, an untouched over, identical points and round changes.
