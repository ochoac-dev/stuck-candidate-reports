/* global CandidateReports */
"use strict";

const form = document.getElementById("report-form");
const fileInput = document.getElementById("csv");
const selectedFile = document.getElementById("selected-file");
const dateInput = document.getElementById("report-date");
const generate = document.getElementById("generate");
const errorMessage = document.getElementById("error");
const statusMessage = document.getElementById("run-status");
const emptyState = document.getElementById("empty-state");
const results = document.getElementById("results");
const summaryHeading = document.getElementById("summary-heading");
const summaryDate = document.getElementById("summary-date");
const importNotes = document.getElementById("import-notes");
const importNoteList = document.getElementById("import-note-list");
const draftPanel = document.getElementById("draft-panel");
const managerInput = document.getElementById("manager");
const draftSubject = document.getElementById("draft-subject");
const draftBody = document.getElementById("draft-body");
const copyStatus = document.getElementById("copy-status");
const reviewPanel = document.getElementById("review-panel");
const reviewHeading = document.getElementById("review-heading");
const reviewList = document.getElementById("review-list");
const moreReview = document.getElementById("more-review");
const formatNumber = new Intl.NumberFormat("en");
const formatDate = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" });

const localDate = new Date();
dateInput.value = [
  localDate.getFullYear(),
  String(localDate.getMonth() + 1).padStart(2, "0"),
  String(localDate.getDate()).padStart(2, "0"),
].join("-");

let report;
let renderedReviews = 0;

function resetResults() {
  report = undefined;
  results.hidden = true;
  emptyState.hidden = false;
  errorMessage.hidden = true;
  errorMessage.textContent = "";
  statusMessage.textContent = "";
  copyStatus.textContent = "";
  managerInput.replaceChildren();
  draftSubject.value = "";
  draftBody.value = "";
  reviewList.replaceChildren();
  reviewPanel.open = false;
  renderedReviews = 0;
}

function showDraft() {
  const draft = report.drafts[managerInput.value];
  draftSubject.value = draft.subject;
  draftBody.value = draft.body;
  draftBody.scrollTop = 0;
  copyStatus.textContent = "";
}

function showMoreReview(focusNextRecord = false) {
  const next = report.review.slice(renderedReviews, renderedReviews + 50);
  const listItems = document.createDocumentFragment();
  for (const record of next) {
    const item = document.createElement("li");
    const label = document.createElement("strong");
    const context = [record.candidate, record.job].filter(Boolean).join(" — ");
    label.textContent = context ? `Record ${record.record} · ${context}` : `Record ${record.record}`;
    const reasons = document.createElement("p");
    reasons.textContent = record.reasons.join(" ");
    item.append(label, reasons);
    listItems.append(item);
  }
  const firstNewRecord = listItems.firstElementChild;
  reviewList.append(listItems);
  renderedReviews += next.length;
  if (focusNextRecord && firstNewRecord) {
    firstNewRecord.tabIndex = -1;
    firstNewRecord.focus();
  }
  moreReview.hidden = renderedReviews >= report.review.length;
}

function showImportNotes({ columnsReordered, ignoredColumns, dateFormats, applicationsWithHistory }) {
  const notes = [];
  if (dateFormats.length > 1) notes.push(`Read ${dateFormats.length} date formats (${dateFormats.join(", ")}).`);
  if (columnsReordered) notes.push("Matched reordered columns by header name.");
  if (ignoredColumns.length) notes.push(`Ignored extra columns (${ignoredColumns.join(", ")}).`);
  if (applicationsWithHistory) {
    const total = formatNumber.format(applicationsWithHistory);
    const noun = applicationsWithHistory === 1 ? "application" : "applications";
    notes.push(`Used the latest dated record for ${total} ${noun} with older records.`);
  }

  importNoteList.replaceChildren(...notes.map((note) => {
    const item = document.createElement("li");
    item.textContent = note;
    return item;
  }));
  importNotes.hidden = notes.length === 0;
}

function showReport(reportDate) {
  summaryDate.textContent = `As of ${formatDate.format(new Date(`${reportDate}T00:00:00Z`))}`;
  const counts = {
    "records-read": report.recordsRead,
    "stuck-count": report.stuckCount,
    "draft-count": report.drafts.length,
    "review-count": report.review.length,
    "duplicate-count": report.duplicates,
    "multi-job-count": report.multiJobPeople,
  };
  for (const [id, count] of Object.entries(counts)) {
    document.getElementById(id).textContent = formatNumber.format(count);
  }
  showImportNotes(report.importDetails);

  draftPanel.hidden = report.drafts.length === 0;
  for (const [index, draft] of report.drafts.entries()) {
    const total = formatNumber.format(draft.candidates.length);
    managerInput.add(new Option(`${draft.name} (${total})`, index));
  }
  if (report.drafts.length) showDraft();

  reviewPanel.hidden = report.review.length === 0;
  reviewHeading.textContent = `Records to review (${formatNumber.format(report.review.length)})`;
  if (report.review.length) showMoreReview();

  if (!report.recordsRead) statusMessage.textContent = "The export contains no applicant records.";
  else if (!report.drafts.length) statusMessage.textContent = "No stuck applications qualified for an email draft.";
  else {
    const total = formatNumber.format(report.drafts.length);
    statusMessage.textContent = `${total} email ${report.drafts.length === 1 ? "draft" : "drafts"} ready.`;
  }
  emptyState.hidden = true;
  results.hidden = false;
  summaryHeading.focus();
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const file = fileInput.files[0];
  const reportDate = dateInput.value;
  resetResults();
  if (!file || !reportDate) return;

  for (const control of [fileInput, dateInput, generate]) control.disabled = true;
  emptyState.hidden = true;
  statusMessage.textContent = "Reading the CSV…";
  try {
    report = CandidateReports.buildReport(await file.text(), reportDate);
    showReport(reportDate);
  } catch (error) {
    statusMessage.textContent = "";
    errorMessage.textContent = error instanceof Error ? error.message : "The export could not be read.";
    errorMessage.hidden = false;
    emptyState.hidden = false;
    errorMessage.focus();
  } finally {
    for (const control of [fileInput, dateInput, generate]) control.disabled = false;
  }
});

fileInput.addEventListener("change", () => {
  const filename = fileInput.files[0]?.name;
  selectedFile.textContent = filename || "Choose a CSV file";
  selectedFile.title = filename || "";
  resetResults();
});
dateInput.addEventListener("input", resetResults);
managerInput.addEventListener("change", showDraft);
moreReview.addEventListener("click", () => showMoreReview(true));

for (const button of document.querySelectorAll("[data-copy]")) {
  button.addEventListener("click", async () => {
    const target = document.getElementById(button.dataset.copy);
    const label = target === draftSubject ? "Subject" : "Message";
    const draftValue = target.value;
    try {
      await navigator.clipboard.writeText(draftValue);
      if (draftValue === target.value) copyStatus.textContent = `${label} copied.`;
    } catch {
      if (draftValue !== target.value) return;
      target.focus();
      target.select();
      copyStatus.textContent = `${label} selected. Press Ctrl+C (Windows) or Command+C (Mac) to copy.`;
    }
  });
}
