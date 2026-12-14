# What I found during the assessment

The Monday workflow needs one upload, one draft per hiring manager, and a short list of records the office manager needs to check. I recorded the problems that surfaced while building and reviewing that workflow, along with the questions I’d take back to the customer. [Assessment issue](https://github.com/ochoac-dev/stuck-candidate-reports/issues/1) · [Implementation PR](https://github.com/ochoac-dev/stuck-candidate-reports/pull/2)

## Findings addressed in the implementation

| Finding | What changed |
| --- | --- |
| A newer rejection missing an identifier could leave an older outreach draft in place. A fictional two-row file reproduced the problem. | A tied, newer, or undated incomplete row that can plausibly match a stuck application now sends the case to review. The tool keeps incomplete rows out of application deduplication. [Regression fix](https://github.com/ochoac-dev/stuck-candidate-reports/commit/10976d2efcae23d95bd308a34b1341e9fabea4eb) |
| Messy exports made it hard to see what had been handled automatically. | The summary counts duplicates and people with multiple jobs. Import notes report mixed date formats, reordered or ignored columns, and newer application records. The review list shows the source record and reason for blank managers, missing dates, and conflicting records. [Import feedback change](https://github.com/ochoac-dev/stuck-candidate-reports/commit/2d6cb2dbfb795dc6da3301c79fbf94e323ade559) |
| Review records originally sat below the email draft. Keyboard focus could get lost at the end of the review list, and empty live announcements were hidden. | The page keeps the import controls by the report, provides a local demo CSV, and places the review list above the drafts. Loading another review batch moves focus to the new entries, and status announcements stay available to assistive technology. [Report layout](https://github.com/ochoac-dev/stuck-candidate-reports/commit/1e2d5562ca9780e2eb60f2fc701c8282b2edc5df) · [Accessibility fixes](https://github.com/ochoac-dev/stuck-candidate-reports/commit/a9dc03a571119394107a1c1feff89f019c719971) |
| The first PR lacked hosted checks, and the initial bundled CSV parser was affected by CVE-2026-127056. | GitHub Actions now runs the Node tests, a secret scan, CodeQL, and a dependency audit that checks the exact bundled parser. The parser was upgraded from Papa Parse 5.5.3 to 5.7.1. [Security changes](https://github.com/ochoac-dev/stuck-candidate-reports/commit/6dc1a4ab115123e25a3b64608f1d43e6912e878e) |

## Findings still open

| Finding | What I’d check next |
| --- | --- |
| A Monday export limited to last week can leave out older applicants who are still stuck. The report only sees applications in the file. | Check whether the office manager can export every active application or include records carried over from earlier weeks. |
| Status and status date are the only signals in the export for calls and bookings. Activity outside Discovered still needs a manual check. The two-weekday and eight-calendar-day cutoffs are working assumptions. | Confirm which events update each status, the expected follow-up time, and whether weekends and holidays count. |
| Two requisitions for the same applicant can collapse when their job titles are identical. A row missing both email and job title stays in review with no application match. Identical hiring-manager names can combine distinct recipients in one draft. | Use stable application and manager IDs if the export supports them. Keep the office manager’s recipient check before sending. |
| Other status labels or localized dates need review before the tool can use them. A snapshot dated after the report date also goes to review, so an export with newer records cannot reliably recreate a historical report. | Validate the customer’s status vocabulary and date convention. Keep the matching week’s export when a past report needs to be reproduced. |
| The browser smoke test ran in Edge outside hosted CI. The hosted checks cover report logic and security. Screen-reader testing remains open. | Add the browser smoke test to the repository and verify the office manager’s actual browser and assistive technology before rollout. |

## Evidence from the assessment

The supplied export had 47 records. The report generated two manager drafts with 15 stuck applications, flagged 14 records for review, collapsed one duplicate, and preserved applications for five people who applied for more than one job. Offline Edge checks also passed for an empty CSV, a 12,000-row CSV, exact clipboard paste, and a 390px viewport.
