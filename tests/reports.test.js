"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const Papa = require("../vendor/papaparse.min.js");
const { buildReport } = require("../reports.js");

const header = ["Candidate Name", "Email", "Job Title", "Hiring Manager", "Status", "Status Date"];
const reportDate = "2026-11-30";

function csv(records, columns = header) {
  return Papa.unparse([columns, ...records], { newline: "\r\n" });
}

test("Friday assessment and invitation first qualify on Tuesday", () => {
  const exportText = csv([
    ["Alex Demo", "alex@example.test", "Installer", "Jamie Lead", "Assessment Completed", "2026-11-27"],
    ["Sam Demo", "sam@example.test", "Dispatcher", "Jamie Lead", "Interview Requested", "2026-11-27"],
  ]);

  assert.equal(buildReport(exportText, "2026-11-30").stuckCount, 0);
  const tuesday = buildReport(exportText, "2026-12-01");
  assert.equal(tuesday.stuckCount, 2);
  assert.deepEqual(tuesday.drafts[0].candidates.map((candidate) => candidate.days), [4, 4]);
  assert.match(tuesday.drafts[0].body, /Check for prior outreach/);
  assert.match(tuesday.drafts[0].body, /resend the scheduling link/);
});

test("other active statuses qualify on day eight and use status-specific actions", () => {
  const report = buildReport(csv([
    ["Avery Demo", "avery@example.test", "Installer", "Jamie Lead", "Offer Sent", "2026-11-23"],
    ["Blake Demo", "blake@example.test", "Installer", "Jamie Lead", "Offer Sent", "2026-11-22"],
    ["Casey Demo", "casey@example.test", "Installer", "Jamie Lead", "Interview Scheduled", "2026-11-20"],
  ]), reportDate);

  assert.deepEqual(report.drafts[0].candidates.map(({ name, days }) => [name, days]), [
    ["Casey Demo", 10], ["Blake Demo", 8],
  ]);
  assert.match(report.drafts[0].body, /Verify the interview booking/);
  assert.match(report.drafts[0].body, /Check for an offer reply/);
});

test("uses newest snapshots regardless of row order, including rejection and manager changes", () => {
  const report = buildReport(csv([
    ["Alex Demo", "alex@example.test", "Installer", "Jamie Lead", "Rejected", "2026-11-29"],
    ["Alex Demo", "alex@example.test", "Installer", "Jamie Lead", "Assessment Completed", "2026-11-09"],
    ["Sam Demo", "sam@example.test", "Dispatcher", "Jamie Lead", "Send Assessment", "2026-11-11"],
    ["Sam Demo", "sam@example.test", "Dispatcher", "Terry Lead", "Interview Requested", "2026-11-25"],
  ]), reportDate);

  assert.equal(report.stuckCount, 1);
  assert.equal(report.drafts[0].name, "Terry Lead");
  assert.match(report.drafts[0].body, /Sam Demo.*Dispatcher/);
  assert.doesNotMatch(report.drafts[0].body, /Alex Demo/);
  assert.equal(report.review.length, 0);
  assert.equal(report.importDetails.applicationsWithHistory, 2);
});

test("collapses equivalent date and case variants while preserving different jobs", () => {
  const report = buildReport(csv([
    ["Alex Demo", "alex@example.test", "Installer", "Jamie Lead", "Assessment Completed", "2026-11-10"],
    ["Alex Demo", " ALEX@example.test ", "installer", "JAMIE LEAD", "Assessment Completed", "10 Nov 2026"],
    ["Alex Demo", "alex@example.test", "Dispatcher", "Jamie Lead", "Interview Requested", "11/09/2026"],
  ]), reportDate);

  assert.equal(report.duplicates, 1);
  assert.equal(report.multiJobPeople, 1);
  assert.equal(report.drafts.length, 1);
  assert.deepEqual(report.drafts[0].candidates.map(({ job, days }) => [job, days]), [
    ["Dispatcher", 21], ["Installer", 20],
  ]);
});

test("routes tied status or manager conflicts to review", () => {
  const report = buildReport(csv([
    ["Alex Demo", "alex@example.test", "Installer", "Jamie Lead", "Interview Requested", "2026-11-17"],
    ["Alex Demo", "alex@example.test", "Installer", "Terry Lead", "Interview Requested", "11/17/2026"],
    ["Sam Demo", "sam@example.test", "Installer", "Jamie Lead", "Assessment Completed", "2026-11-17"],
    ["Sam Demo", "sam@example.test", "Installer", "Jamie Lead", "Rejected", "2026-11-17"],
  ]), reportDate);

  assert.equal(report.stuckCount, 0);
  assert.deepEqual(report.review.map(({ record }) => record), [2, 3, 4, 5]);
  assert.match(report.review[0].reasons.join(" "), /Records 2, 3 disagree/);
});

test("routes undated conflicts to review, while identical states can use a valid date", () => {
  const report = buildReport(csv([
    ["Alex Demo", "alex@example.test", "Installer", "Jamie Lead", "Interview Requested", "2026-11-17"],
    ["Alex Demo", "alex@example.test", "Installer", "Jamie Lead", "Offer Sent", ""],
    ["Sam Demo", "sam@example.test", "Installer", "Jamie Lead", "Interview Requested", "2026-11-17"],
    ["Sam Demo", "sam@example.test", "Installer", "Jamie Lead", "Interview Requested", ""],
  ]), reportDate);

  assert.deepEqual(report.drafts[0].candidates.map(({ name }) => name), ["Sam Demo"]);
  assert.deepEqual(report.review.map(({ record }) => record), [2, 3, 5]);
  assert.match(report.review[0].reasons.join(" "), /disagrees with an undated record/);
});

test("reports blank identifiers, missing managers, impossible dates, and unrecognized statuses", () => {
  const report = buildReport(csv([
    ["Alex Demo", "alex@example.test", "Installer", "", "Assessment Completed", "2026-11-15"],
    ["Blake Demo", "", "Installer", "Jamie Lead", "Offer Sent", "31 Nov 2026"],
    ["Casey Demo", "casey@example.test", "Installer", "Jamie Lead", "On hold", "2026-11-12"],
    ["Dana Demo", "dana@example.test", "Installer", "Jamie Lead", "Offer Sent", ""],
    ["Ellis Demo", "ellis@example.test", "Installer", "Jamie Lead", "Offer Sent", "2026-12-02"],
    ["Frankie Demo", "frankie@example.test", "", "Jamie Lead", "Offer Sent", "2026-11-11"],
  ]), reportDate);

  assert.equal(report.stuckCount, 0);
  assert.deepEqual(report.review.map(({ record }) => record), [2, 3, 4, 5, 6, 7]);
  const reasons = report.review.map((entry) => entry.reasons.join(" "));
  assert.match(reasons[0], /Missing Hiring Manager/);
  assert.match(reasons[1], /Missing Email.*Unusable Status Date/);
  assert.match(reasons[2], /Unrecognized Status/);
  assert.match(reasons[3], /Missing Status Date/);
  assert.match(reasons[4], /after the report date/);
  assert.match(reasons[5], /Missing Job Title/);
});

test("does not fall back to an older manager when the latest record needs review", () => {
  const report = buildReport(csv([
    ["Alex Demo", "alex@example.test", "Installer", "Jamie Lead", "Interview Requested", "2026-11-17"],
    ["Alex Demo", "alex@example.test", "Installer", "", "Interview Requested", "2026-11-20"],
  ]), reportDate);
  assert.equal(report.stuckCount, 0);
  assert.deepEqual(report.review.map(({ record }) => record), [3]);
});

test("withholds outreach when a newer rejection is missing email but matches name and job", () => {
  const report = buildReport(csv([
    ["Alex Demo", "alex@example.test", "Installer", "Jamie Lead", "Interview Requested", "2026-11-17"],
    ["Alex Demo", "alex@example.test", "Dispatcher", "Jamie Lead", "Interview Requested", "2026-11-17"],
    [" ALEX DEMO ", "", " installer ", "Jamie Lead", "Rejected", "2026-11-20"],
  ]), reportDate);

  assert.deepEqual(report.drafts[0].candidates.map(({ job }) => job), ["Dispatcher"]);
  assert.deepEqual(report.review.map(({ record }) => record), [2, 4]);
  assert.match(report.review[0].reasons.join(" "), /Record 4.*missing Email/);
  assert.match(report.review[1].reasons.join(" "), /Missing Email/);
});

test("a matching partial record with no job title only withholds outreach if not provably older", () => {
  for (const [partialDate, withhold] of [
    ["2026-11-16", false],
    ["2026-11-17", true],
    ["2026-11-20", true],
    ["", true],
    ["31 Nov 2026", true],
  ]) {
    const report = buildReport(csv([
      ["Alex Demo", "alex@example.test", "Installer", "Jamie Lead", "Interview Requested", "2026-11-17"],
      ["Sam Demo", "sam@example.test", "Dispatcher", "Jamie Lead", "Interview Requested", "2026-11-17"],
      ["Alex Demo", "alex@example.test", "", "Jamie Lead", "Rejected", "2026-11-13"],
      ["Alex Demo", " ALEX@example.test ", "", "Jamie Lead", "Rejected", partialDate],
      ["Sam Demo", "", "", "Jamie Lead", "Rejected", "2026-11-28"],
    ]), reportDate);

    assert.equal(report.stuckCount, withhold ? 1 : 2, partialDate);
    assert.deepEqual(report.review.map(({ record }) => record), withhold ? [2, 4, 5, 6] : [4, 5, 6]);
    if (withhold) {
      assert.match(report.review[0].reasons.join(" "), /Record 5.*missing Job Title/);
      assert.doesNotMatch(report.review[0].reasons.join(" "), /Record 4/);
    }
  }
});

test("reads shuffled columns, a UTF-8 BOM, quotes, multiline fields, and extra columns", () => {
  const exportText = "\uFEFF" + csv([
    ["Ignored", "Lee, Alex", "99", "22 Nov 2026", "Jamie Lead", 'Lead "A"\nInstaller', "alex@example.test", "Offer Sent"],
    ["Ignored", "Sam Demo", "15", "11/21/2026", "Jamie Lead", "Dispatcher", "sam@example.test", "Send Assessment"],
  ], ["Unknown Column", "Candidate Name", "Assessment Score", "STATUS DATE", "Hiring Manager", "Job Title", "Email", "Status"]);
  const report = buildReport(exportText, reportDate);

  assert.equal(report.recordsRead, 2);
  assert.equal(report.drafts[0].candidates.length, 2);
  assert.deepEqual(report.drafts[0].candidates.map(({ name, job, days }) => [name, job, days]), [
    ["Sam Demo", "Dispatcher", 9], ["Lee, Alex", 'Lead "A" Installer', 8],
  ]);
  assert.doesNotMatch(report.drafts[0].body, /Ignored|Score/);
  assert.deepEqual(report.importDetails, {
    columnsReordered: true,
    ignoredColumns: ["Unknown Column", "Assessment Score"],
    dateFormats: ["D Mon YYYY", "M/D/YYYY"],
    applicationsWithHistory: 0,
  });
});

test("empty, whitespace-only, and header-only inputs return zero records", () => {
  for (const input of ["", "\uFEFF\r\n   \r\n", csv([])]) {
    const report = buildReport(input, reportDate);
    assert.equal(report.recordsRead, 0);
    assert.deepEqual(report.drafts, []);
    assert.deepEqual(report.review, []);
  }
});

test("malformed CSV or missing and repeated required headers give actionable errors", () => {
  assert.throws(() => buildReport("Candidate Name,Email\nAlex Demo,alex@example.test", reportDate), /missing columns.*Job Title/);
  assert.throws(() => buildReport(csv([], [...header, "Email"]), reportDate), /repeated columns \(Email\)/);
  assert.throws(() => buildReport(csv([]) + '\n"Broken value', reportDate), /could not be read.*Re-export/);
  assert.throws(() => buildReport(csv([]) + "\nA,B,C,D,E,F,G", reportDate), /Record 2 has more fields/);
  assert.throws(() => buildReport(csv([]), "2026-11-31"), /valid report date/);
});

test("public demo has a fixed outcome for the README walkthrough", () => {
  const demo = readFileSync(join(__dirname, "../examples/demo.csv"), "utf8");
  const report = buildReport(demo, reportDate);
  assert.equal(report.recordsRead, 8);
  assert.equal(report.stuckCount, 3);
  assert.equal(report.duplicates, 1);
  assert.equal(report.multiJobPeople, 1);
  assert.deepEqual(report.drafts.map((draft) => [draft.name, draft.candidates.length]), [
    ["Jamie Lead", 2], ["Terry Lead", 1],
  ]);
  assert.deepEqual(report.review.map(({ record }) => record), [7, 9]);
});

test("accounts for 12,000 records and groups every qualifying application into a draft", () => {
  const rows = Array.from({ length: 12_000 }, (_, index) => [
    `Candidate ${index}`, `candidate-${index}@example.test`, "Installer", `Manager ${index % 12}`,
    "Assessment Completed", "2026-11-12",
  ]);
  const report = buildReport(csv(rows), reportDate);
  assert.equal(report.recordsRead, 12_000);
  assert.equal(report.stuckCount, 12_000);
  assert.equal(report.drafts.length, 12);
  assert.equal(report.drafts.reduce((count, draft) => count + draft.candidates.length, 0), 12_000);
  assert.equal(report.review.length + report.duplicates, 0);
});
