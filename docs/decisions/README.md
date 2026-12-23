# Architecture decisions

These records explain the Phase 0 design. An adopted design still needs implementation and tests. Proposals require review in the owning phase. The [requirements](../REQUIREMENTS.md) remain authoritative for expected behavior.

| Record | Status | Revisit when |
|---|---|---|
| [0001 · Process boundaries and public routing](0001-boundaries.md) | Modular monolith adopted, routing provisional | Phase 1 tests the deployed host |
| [0002 · Delivery history and replay](0002-delivery-history.md) | Adopted design | Phases 2, 5, 6 and 12 test persistence, delivery and outages |
| [0003 · Prediction fairness](0003-predictions.md) | Transaction design adopted, ranking and partial-over policies proposed | Phase 8 confirms rules and concurrency behavior |
| [0004 · AI boundaries](0004-ai-boundaries.md) | Adopted design | Phases 9–11 test each failure mode |
| [0005 · Shared match application command](0005-shared-match-use-case.md) | Boundary adopted, package and interface provisional | Phase 5 introduces the two entry points and concurrency tests |
| [0006 · Dedicated administrator accounts](0006-admin-provisioning.md) | Adopted in Phase 19 M1 | Controlled account walkthrough |

When changing a significant decision, record its status, problem, alternatives, selection, reasoning, trade-offs and consequences. Link any replacement to the earlier record and to the evidence that prompted the change.
