# 0006 · Dedicated administrator accounts

**Status.** Adopted in Phase 19 M1, pending live walkthrough.

## Context

Public signup creates fans, and shared login issues the stored role. Administrator access needed a discoverable UI and a dedicated account. The existing provisioning operation could overwrite an existing password and role.

## Decision

Retain shared login and operator-only provisioning, with explicit login instructions, visible role badges and admin navigation to the demo match. Use the database unique constraint to create administrator accounts atomically. Reject an existing email with HTTP 409. Provide a terminal command that prompts privately for the password and provisioning secret.

Alternatives included a separate admin login page, public admin signup and continuing to overwrite accounts during provisioning. Shared login avoids duplicating authentication. New-account-only provisioning prevents accidental elevation or password replacement, including concurrent requests. Public admin signup would undermine the server-assigned role boundary.

## Consequences

The operator needs a distinct email and access to the backend provisioning secret. Existing account recovery or role changes require a separately authorized operator procedure. The public auth contract, database schema and admin simulation permission remain intact. Verify both roles in the browser and test the protected operation using controlled accounts before live sign-off.
