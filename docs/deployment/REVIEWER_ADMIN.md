# Reviewer administrator walkthrough

## Account handoff

Provide a dedicated reviewer administrator's email and password privately in the submission notes. The account logs in through the same page as fans at https://www.twelfthman.tech/login. Public registration creates fan accounts. The operator provisions the reviewer account using the protected admin endpoint.

For a trusted operator with the provisioning secret, open the unlinked `https://www.twelfthman.tech/operator/provision` page. Enter the admin name, email, password, confirmation and secret, then submit. The page does not place the secret in the URL or browser storage, clears all fields after a successful request, and does not automatically sign in the new account. Anyone without the server-side secret receives a rejected request; knowing the unlinked path is not sufficient to create an admin. This operator flow was verified by the user after deployment on 24 December 2026.

The deployed administrative match controls are confined to the simulated `demo` match. The reviewer account has no hosting, database, credential-management or user-management interface. It retains ordinary authenticated fan features. Reviewers can use the Admin badge to reach the demo.

## Implementation draft and acceptance checklist

1. Confirm guest and fan attempts to invoke simulation or restart are denied with HTTP 401 and 403, respectively.
2. Sign in with the dedicated admin account. Verify the Admin badge and match controls are visible on desktop and mobile.
3. Open the demo and choose **Restart match**. Confirm the action in the UI. The active round ends as abandoned and a fresh round begins at 0/0 in the first innings. The automatic simulator continues from its next due slot.
4. Verify historical deliveries and the match-wide cursor remain intact. The next delivery has the previous committed sequence plus one. Completed predictions retain their settled results and unresolved predictions in the interrupted round receive no fabricated settlement.
5. Check that repeated requests referencing the previous round are rejected rather than producing multiple restarts. Only the demo match can be restarted. Verify the updated scoreboard and leaderboard as the new deliveries arrive.
6. Log out and sign in as a fan. Confirm that administrative controls disappear and the protected endpoints deny access.

## Private submission fields

- Live application: https://www.twelfthman.tech/
- Demo administrator email: provided privately to reviewer
- Demo administrator password: provided privately to reviewer
- Test match: `demo`

Keep the operator provisioning secret and hosting credentials in the hosting secret store. Include only the dedicated demo account in the private submission.
