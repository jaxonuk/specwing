# Specwing pilot guide (one page)

**Hypothesis.** Small studios can finish bounded maintenance and small feature tickets with less developer coordination.

**Who.** Three studios that maintain several TypeScript products and already use at least one coding assistant.

**What.** Ten real tickets per studio over two to three weeks. Eligible: bug fixes and small features one developer would normally finish in under a day, in a repository with a working test command. Not eligible: migrations, security-sensitive changes, anything requiring production access.

**Setup per studio (30 minutes).**
1. Install Specwing, connect one repository and one provider CLI (Team → Verify with live call).
2. Add `specwing.json` with the checks the studio already trusts. Add a browser flow for at least one key page.
3. Save two or three playbook rules the studio repeats in reviews.

**Per ticket.** Assign it with the client's wording. Use the studio's normal review. Accept or reject in the studio's usual tool.

**Measures (exported with Pilot → Export metrics; nothing leaves the machine unless the studio sends the file).**

| Measure | Definition | Denominator |
|---|---|---|
| Accepted deliveries | Delivered with every criterion verified or manually accepted, then accepted by the studio | Assigned eligible tickets |
| Developer interventions | Decisions answered, review notes sent, manual acceptances, retries | Per assigned ticket (median) |
| Time to first review-ready revision | Assignment → first revision with all criteria verified | Tickets that reached it |
| Reopened within 7 days | Accepted, then reopened for the same behavior | Accepted tickets with 7 days of follow-up |

Always report the sample size, tickets with incomplete follow-up, and tickets that failed, were stopped or exceeded the repair budget.

**Results.** Leave empty until observed.

| Studio | Tickets | Accepted | Median interventions | Median time to review-ready | Reopened ≤ 7 days | Notes |
|---|---|---|---|---|---|---|
| A | | | | | | |
| B | | | | | | |
| C | | | | | | |
