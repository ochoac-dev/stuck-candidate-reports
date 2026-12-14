/* global CandidateReports, SavedImports */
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
const importStats = document.getElementById("import-stats");
const summaryHeading = document.getElementById("summary-heading");
const summaryDate = document.getElementById("summary-date");
const importNotes = document.getElementById("import-notes");
const importNoteList = document.getElementById("import-note-list");
const draftPanel = document.getElementById("draft-panel");
const draftHeading = document.getElementById("draft-heading");
const draftDate = document.getElementById("draft-date");
const managerList = document.getElementById("manager-list");
const selectedManager = document.getElementById("selected-manager");
const copyProgress = document.getElementById("copy-progress");
const draftSubject = document.getElementById("draft-subject");
const draftBody = document.getElementById("draft-body");
const copyStatus = document.getElementById("copy-status");
const reviewPanel = document.getElementById("review-panel");
const reviewHeading = document.getElementById("review-heading");
const reviewList = document.getElementById("review-list");
const moreReview = document.getElementById("more-review");
const savedHeading = document.getElementById("saved-imports-heading");
const savedEmpty = document.getElementById("saved-imports-empty");
const savedList = document.getElementById("saved-import-list");
const savedStatus = document.getElementById("saved-imports-status");
const formatNumber = new Intl.NumberFormat("en");
const formatDate = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" });
const formatSavedAt = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" });

const localDate = new Date();
dateInput.value = [
  localDate.getFullYear(),
  String(localDate.getMonth() + 1).padStart(2, "0"),
  String(localDate.getDate()).padStart(2, "0"),
].join("-");

let report;
let renderedReviews = 0;
let selectedDraftIndex = -1;
let managerItems = [];
let copiedDrafts = 0;
let currentSource = null;
let busy = false;

function resetResults() {
  report = undefined;
  results.hidden = true;
  emptyState.hidden = false;
  errorMessage.hidden = true;
  errorMessage.textContent = "";
  statusMessage.textContent = "";
  copyStatus.textContent = "";
  managerList.replaceChildren();
  managerItems = [];
  selectedDraftIndex = -1;
  copiedDrafts = 0;
  importStats.open = false;
  draftSubject.value = "";
  draftBody.value = "";
  reviewList.replaceChildren();
  reviewPanel.open = false;
  renderedReviews = 0;
}

function showDraft(index) {
  if (index === selectedDraftIndex) return;
  managerItems[selectedDraftIndex]?.button.setAttribute("aria-pressed", "false");
  selectedDraftIndex = index;
  managerItems[index].button.setAttribute("aria-pressed", "true");

  const draft = report.drafts[index];
  selectedManager.textContent = draft.name;
  draftSubject.value = draft.subject;
  draftBody.value = draft.body;
  draftBody.scrollTop = 0;
  copyStatus.textContent = "";
}

function updateCopyProgress() {
  copyProgress.textContent = `${formatNumber.format(copiedDrafts)} of ${formatNumber.format(managerItems.length)} drafts copied`;
}

function readableDate(value) {
  return formatDate.format(new Date(`${value}T00:00:00Z`));
}

function showManagers() {
  const items = document.createDocumentFragment();
  managerItems = report.drafts.map((draft, index) => {
    const row = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "manager-option";
    button.setAttribute("aria-pressed", "false");
    button.setAttribute("aria-controls", "draft-content");
    button.addEventListener("click", () => showDraft(index));

    const name = document.createElement("span");
    name.className = "manager-name";
    name.textContent = draft.name;

    const count = document.createElement("span");
    count.className = "manager-count";
    const total = draft.candidates.length;
    count.textContent = `${formatNumber.format(total)} ${total === 1 ? "application" : "applications"}`;

    const status = document.createElement("span");
    status.className = "manager-status";
    status.dataset.copyState = "empty";
    status.textContent = "Not copied";

    button.append(name, count, status);
    row.append(button);
    items.append(row);
    return { button, status, copiedFields: new Set() };
  });

  managerList.replaceChildren(items);
  updateCopyProgress();
  showDraft(0);
}

function markFieldCopied(activeReport, index, target) {
  const item = report === activeReport ? managerItems[index] : undefined;
  if (!item) return;
  const label = target === draftSubject ? "Subject" : "Message";
  if (!item.copiedFields.has(target.id)) {
    item.copiedFields.add(target.id);
    if (item.copiedFields.size === 2) {
      item.status.textContent = "Copied";
      item.status.dataset.copyState = "complete";
      copiedDrafts += 1;
      updateCopyProgress();
    } else {
      item.status.textContent = `${label} copied`;
      item.status.dataset.copyState = "partial";
    }
  }
  if (index === selectedDraftIndex) copyStatus.textContent = `${label} copied.`;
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
  const dateLabel = `As of ${readableDate(reportDate)}`;
  draftDate.textContent = dateLabel;
  summaryDate.textContent = dateLabel;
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
  if (!draftPanel.hidden) showManagers();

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
  const start = draftPanel.hidden ? (reviewPanel.hidden ? summaryHeading : reviewHeading) : draftHeading;
  start.focus();
}

function setBusy(value) {
  busy = value;
  for (const control of [fileInput, dateInput, generate, ...savedList.querySelectorAll("button")]) {
    control.disabled = value;
  }
}

function selectSource(source) {
  currentSource = source;
  selectedFile.textContent = source?.name || "Choose a CSV file";
  selectedFile.title = source?.name || "";
  fileInput.required = !source;

  for (const button of savedList.querySelectorAll(".saved-open")) {
    if (Number(button.dataset.importId) === source?.id) button.setAttribute("aria-current", "true");
    else button.removeAttribute("aria-current");
  }
}

async function refreshSavedImports() {
  let imports;
  try {
    imports = await SavedImports.list();
  } catch {
    savedEmpty.hidden = true;
    savedStatus.textContent = "Saved imports are unavailable in this browser. You can still generate drafts from a CSV.";
    return;
  }

  const labelKey = ({ name, reportDate }) => JSON.stringify([name, reportDate]);
  const labelCounts = new Map();
  for (const entry of imports) {
    const key = labelKey(entry);
    labelCounts.set(key, (labelCounts.get(key) ?? 0) + 1);
  }

  const rows = document.createDocumentFragment();
  for (const entry of imports) {
    const row = document.createElement("li");
    row.className = "saved-import-row";

    const open = document.createElement("button");
    open.className = "saved-open";
    open.type = "button";
    open.disabled = busy;
    open.dataset.importId = entry.id;
    if (entry.id === currentSource?.id) open.setAttribute("aria-current", "true");
    open.addEventListener("click", () => openSavedImport(entry.id));

    const name = document.createElement("span");
    name.className = "saved-filename";
    name.textContent = entry.name;
    const date = document.createElement("span");
    date.className = "saved-date";
    date.textContent = readableDate(entry.reportDate);
    open.append(name, date);

    let removalLabel = `Remove ${entry.name} for ${date.textContent} from saved imports`;
    if (labelCounts.get(labelKey(entry)) > 1) {
      const version = `Saved ${formatSavedAt.format(entry.savedAt)} · Import ${entry.id}`;
      const savedAt = document.createElement("span");
      savedAt.className = "saved-date";
      savedAt.textContent = version;
      open.append(savedAt);
      removalLabel += `. ${version}`;
    }

    const remove = document.createElement("button");
    remove.className = "saved-remove";
    remove.type = "button";
    remove.disabled = busy;
    remove.textContent = "Remove";
    remove.setAttribute("aria-label", removalLabel);
    remove.addEventListener("click", () => removeSavedImport(entry.id));

    row.append(open, remove);
    rows.append(row);
  }
  savedEmpty.hidden = imports.length > 0;
  savedList.replaceChildren(rows);
}

async function generateReport(source, reportDate) {
  resetResults();
  emptyState.hidden = true;
  statusMessage.textContent = "Reading the CSV…";
  try {
    report = CandidateReports.buildReport(await source.file.text(), reportDate);
    showReport(reportDate);
  } catch (error) {
    statusMessage.textContent = "";
    errorMessage.textContent = error instanceof Error ? error.message : "The export could not be read.";
    errorMessage.hidden = false;
    emptyState.hidden = false;
    errorMessage.focus();
    return;
  }

  if (source.id) return;
  try {
    const id = await SavedImports.save({ name: source.name, reportDate, file: source.file });
    selectSource({ ...source, id });
    savedStatus.textContent = "CSV saved in this browser.";
    await refreshSavedImports();
  } catch {
    savedStatus.textContent = "This report is available for this visit. The browser could not save the CSV.";
  }
}

async function openSavedImport(id) {
  if (busy) return;
  setBusy(true);
  savedStatus.textContent = "";
  try {
    const source = await SavedImports.get(id);
    if (!source) {
      savedStatus.textContent = "This saved import has already been removed.";
      await refreshSavedImports();
      return;
    }
    fileInput.value = "";
    selectSource(source);
    dateInput.value = source.reportDate;
    await generateReport(source, source.reportDate);
  } catch {
    savedStatus.textContent = "The saved CSV could not be opened.";
  } finally {
    setBusy(false);
  }
}

async function removeSavedImport(id) {
  if (busy) return;
  setBusy(true);
  try {
    await SavedImports.remove(id);
    if (currentSource?.id === id) {
      fileInput.value = "";
      selectSource(null);
      resetResults();
    }
    savedStatus.textContent = "Saved import removed.";
    await refreshSavedImports();
    savedHeading.focus();
  } catch {
    savedStatus.textContent = "The saved import could not be removed.";
  } finally {
    setBusy(false);
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!currentSource || !dateInput.value || busy) return;

  setBusy(true);
  try {
    await generateReport(currentSource, dateInput.value);
  } finally {
    setBusy(false);
  }
});

fileInput.addEventListener("change", () => {
  const file = fileInput.files[0];
  selectSource(file ? { name: file.name, file } : null);
  savedStatus.textContent = "";
  resetResults();
});
dateInput.addEventListener("input", resetResults);
moreReview.addEventListener("click", () => showMoreReview(true));
refreshSavedImports();

for (const target of [draftSubject, draftBody]) {
  target.addEventListener("copy", (event) => {
    if (event.isTrusted && target.value && target.selectionStart === 0
      && target.selectionEnd === target.value.length) {
      markFieldCopied(report, selectedDraftIndex, target);
    }
  });
}

for (const button of document.querySelectorAll("[data-copy]")) {
  button.addEventListener("click", async () => {
    const activeReport = report;
    const index = selectedDraftIndex;
    const target = document.getElementById(button.dataset.copy);
    try {
      await navigator.clipboard.writeText(target.value);
      markFieldCopied(activeReport, index, target);
    } catch {
      if (activeReport !== report || index !== selectedDraftIndex) return;
      target.focus();
      target.select();
      const label = target === draftSubject ? "Subject" : "Message";
      copyStatus.textContent = `${label} selected. Press Ctrl+C (Windows) or Command+C (Mac) to copy.`;
    }
  });
}
