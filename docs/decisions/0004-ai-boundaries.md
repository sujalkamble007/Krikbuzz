# 0004 · AI boundaries

**Status.** Adopted design for moderation, commentary and questions.

**Problem.** Provider latency and incorrect output have different consequences for a live score, public chat and a factual answer.

**Considered approaches.** Generate all three synchronously, defer all three to workers, or give each feature a separate validation and failure policy.

**Selected approach.** Put commentary in BullMQ after persistence. Moderate chat before public storage or delivery. Let the question classifier select an allowed intent, then compute and format results from a consistent database snapshot.

**Reasoning.** A ball can be shown immediately with temporary factual text. A harmful message cannot be withdrawn from every viewer after broadcast. Match facts can be computed deterministically without granting the provider database access.

**Trade-offs.** A provider outage temporarily limits chat and questions. Commentary may arrive late. Adding supported questions requires an explicit handler and fixtures.

**Consequences.** Validate structured output, bound provider calls and retry transient commentary failures with a deterministic job identity. Test moderation timeouts, delayed duplicates, invented commentary, ambiguous or unsupported questions, tied statistics and instruction overrides. Never execute model-generated SQL.
