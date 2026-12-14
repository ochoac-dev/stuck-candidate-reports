# Stuck Candidate Reports

Turn a weekly applicant CSV into one plain-text email draft per hiring manager. The page runs offline and reads the CSV on your computer. You can review each draft before copying it into your email client.

## Run a report

1. Open `index.html` from the repository folder in Chrome, Edge, or Firefox.
2. Choose the applicant CSV and check the report date. It defaults to today.
3. Select **Generate drafts**, then choose a hiring manager from the list beside the draft. Copy the subject and message into your email and address it to that manager. The list marks a draft **Copied** once both fields have been copied. A new report starts a fresh checklist.
4. Open **Records to review** for entries that need a correction or a decision before follow-up. The record number counts CSV records, including the header. A quoted field with line breaks is still part of one record. Open **Import statistics** for the report totals and CSV import notes.

Select **Download demo CSV** in the app, or open `examples/demo.csv` from the repository folder. Run it with a report date of **November 30, 2026**. Expect 8 records read, 3 stuck applications across 2 drafts, 2 review records, 1 duplicate removed, and 1 person with applications for multiple jobs.

## Reopen a saved CSV

After a successful report, **Saved imports** keeps the CSV and its original report date in this browser on this device. Select a saved filename to rebuild the report after reloading or reopening the app. You can change the date and generate drafts again using the same saved CSV. Copy progress starts fresh with each report.

When imports share a filename and report date, use the saved time and import number to find the right copy. Use **Remove** to clear a saved copy. Clearing browser storage also clears the saved list.

## Import and review rules

The UTF-8 CSV needs these column names in any order.

| Column | Purpose |
| --- | --- |
| Candidate Name | Identifies the candidate in a draft |
| Email | Matches repeat rows for the same person |
| Job Title | Keeps that person's different applications distinct |
| Hiring Manager | Selects which draft receives the application |
| Status | Selects the follow-up rule |
| Status Date | Dates the current snapshot and starts the follow-up clock |

Accepted status dates include `2026-11-27`, `11/27/2026` (US month/day/year), and `27 Nov 2026`. The report shows an import note when it reads mixed date formats, matches reordered columns, ignores extra columns such as Assessment Score, or uses newer records for the same application. A blank or header-only file reports zero applicants. If the page reports missing columns or broken CSV quoting, correct the export and run it again.

- Assessment Completed and Interview Requested qualify after two weekdays. Count Monday through Friday starting the day after the status date and include the report date. A Friday status change first qualifies on Tuesday. This version uses weekdays without a holiday calendar.
- New candidate, Send Assessment, Interview Scheduled, and Offer Sent qualify at eight calendar days. Rejected is excluded. The draft shows elapsed calendar days, even for the two rules that use weekdays to qualify.
- Matching email and job titles are compared without case or extra whitespace. Equivalent snapshots collapse. For each application keyed by email and job title, the latest dated snapshot determines the result. Conflicts and unusable current records go to review.
- When a row is missing a job title, the report checks for a matching email. When it is missing an email, the report checks for a matching candidate name and job title. If the matching partial row dates to the same day or later, or has an unusable date, the report withholds the eligible draft entry and lists both records for review. Unmatched partial records appear individually in review.
- A row with a blank required value, an unknown status, or a future status date appears for review. Review counts can include an older snapshot even if a separate, valid current snapshot qualifies for a draft.

## Run the tests

From the repository folder, run `node --test` with Node.js 20 or newer. The tests require no package installation. They cover the reporting rules, messy exports, and a generated 12,000-record report.

GitHub Actions checks browser script syntax, runs the same tests, scans for committed secrets and JavaScript vulnerabilities, and audits the bundled parser on pull requests targeting `main` and pushes to `main`. The dependency job verifies that the bundled script matches the exact npm package it audits.

The parser is bundled with its license. [Papa Parse 5.7.1](https://github.com/mholt/PapaParse/releases/tag/5.7.1)
