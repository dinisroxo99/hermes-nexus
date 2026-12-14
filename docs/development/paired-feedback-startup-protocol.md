# Supplementary server startup check

The [frozen correction study](paired-feedback-protocol.md) left three 7B questions
undelivered when the local server exhausted its 150 health probes. Keep all three
attempts unscored and the primary comparison incomplete. This later check asks whether
a longer readiness window allows those questions to reach the worker. It cannot change
the primary comparison or identify the cause of the earlier startup failures.

Before dispatch, pin the [original proposals](paired-feedback-7b-proposals.json).
Select only rows with a startup timeout and no evidence that a worker ran. The order
is d3-array Review, d3-array Feedback and Ramda Review. Do not send Ramda Feedback again.
Require the same rebuilt questions, grammar, sources, token counts, seed answers and
model settings. Use separate session identifiers and keep the original IDs as links.

Increase only the health probe limit from 150 to 600. Each probe retains the two-second
HTTP timeout and 0.3-second sleep on an error. This is a count limit, not a wall-clock
guarantee. Record elapsed server setup through readiness with a monotonic clock.
The 110-second generation budget and 135-second worker timeout remain unchanged.
Run one fresh server per row, with no retries. Report readiness, delivery, additional
usage and hidden scores separately. The one-arm Ramda observation has no matched
comparison in this check. The paired report must therefore stay incomplete even
if all three workers finish successfully.
