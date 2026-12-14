/* global Papa */
(function exposeReports() {
  "use strict";

  const parser = typeof module === "object" ? require("./vendor/papaparse.min.js") : Papa;
  const millisecondsPerDay = 86_400_000;
  const months = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
  const columns = [
    "Candidate Name", "Email", "Job Title", "Hiring Manager", "Status", "Status Date",
  ];
  const rules = new Map([
    ["assessment completed", {
      businessDays: 2,
      reason: "Assessment complete; outreach may still be pending",
      action: "Check for prior outreach and call the candidate if needed.",
    }],
    ["interview requested", {
      businessDays: 2,
      reason: "Interview requested; booking may still be pending",
      action: "Check whether the candidate booked and resend the scheduling link if needed.",
    }],
    ["new candidate", {
      reason: "In New candidate for more than 7 days",
      action: "Review the application and decide the next step.",
    }],
    ["send assessment", {
      reason: "In Send Assessment for more than 7 days",
      action: "Check whether the assessment was sent and send it if needed.",
    }],
    ["interview scheduled", {
      reason: "In Interview Scheduled for more than 7 days",
      action: "Verify the interview booking and confirm the next step.",
    }],
    ["offer sent", {
      reason: "In Offer Sent for more than 7 days",
      action: "Check for an offer reply and follow up if needed.",
    }],
  ]);
  const textOrder = new Intl.Collator("en", { sensitivity: "base", numeric: true });

  function clean(value = "") {
    return value.trim().replace(/\s+/g, " ");
  }

  function normalize(value) {
    return clean(value).toLowerCase();
  }

  function nameAndJobKey(record) {
    return JSON.stringify([normalize(record.name), normalize(record.job)]);
  }

  function rememberPartialRecord(index, key, record) {
    const previous = index.get(key);
    // An undated record could be newer than any dated snapshot.
    if (!previous || (record.day ?? Infinity) > (previous.day ?? Infinity)) {
      index.set(key, record);
    }
  }

  function calendarDay(year, month, day) {
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1
      || date.getUTCDate() !== day) {
      return null;
    }
    return date.getTime() / millisecondsPerDay;
  }

  function parseStatusDate(value) {
    const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (iso) return { day: calendarDay(Number(iso[1]), Number(iso[2]), Number(iso[3])), format: "YYYY-MM-DD" };

    const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
    if (us) return { day: calendarDay(Number(us[3]), Number(us[1]), Number(us[2])), format: "M/D/YYYY" };

    const namedMonth = /^(\d{1,2}) ([a-z]{3}) (\d{4})$/i.exec(value);
    if (!namedMonth) return { day: null, format: null };

    const month = months.indexOf(namedMonth[2].toLowerCase()) + 1;
    return { day: calendarDay(Number(namedMonth[3]), month, Number(namedMonth[1])), format: "D Mon YYYY" };
  }

  function businessDaysBetween(start, end) {
    const elapsed = end - start;
    let weekdays = 5 * Math.floor(elapsed / 7);

    for (let extra = 1; extra <= elapsed % 7; extra += 1) {
      const weekday = new Date((start + extra) * millisecondsPerDay).getUTCDay();
      if (weekday >= 1 && weekday <= 5) weekdays += 1;
    }
    return weekdays;
  }

  function isBlankLine(row) {
    return row.length === 1 && !clean(row[0]);
  }

  function readRecords(csv) {
    const parsed = parser.parse(csv, { delimiter: "," });
    if (parsed.errors.length > 0) {
      const error = parsed.errors[0];
      const location = Number.isInteger(error.row) ? ` near record ${error.row + 1}` : "";
      throw new Error(`The CSV could not be read${location}. ${error.message} Re-export it and try again.`);
    }

    const headerIndex = parsed.data.findIndex((row) => !isBlankLine(row));
    if (headerIndex === -1) return { records: [], columnsReordered: false, ignoredColumns: [] };

    const columnNames = parsed.data[headerIndex].map(clean);
    const headers = columnNames.map(normalize);
    const required = columns.map(normalize);
    const positions = required.map((column) => headers.indexOf(column));
    const missing = columns.filter((_, index) => positions[index] === -1);
    const repeated = columns.filter((_, index) =>
      positions[index] !== -1 && positions[index] !== headers.lastIndexOf(required[index]));
    if (missing.length || repeated.length) {
      const problems = [];
      if (missing.length) problems.push(`missing columns (${missing.join(", ")})`);
      if (repeated.length) problems.push(`repeated columns (${repeated.join(", ")})`);
      throw new Error(`Check the header row for ${problems.join(" and ")}. Use the full applicant export.`);
    }

    const records = [];
    for (let index = headerIndex + 1; index < parsed.data.length; index += 1) {
      const row = parsed.data[index];
      if (isBlankLine(row)) continue;
      if (row.length > headers.length) {
        throw new Error(`Record ${index + 1} has more fields than the header. Check its CSV quoting or re-export the file.`);
      }

      const [name, email, job, manager, status, date] = positions.map((position) => clean(row[position]));
      const parsedDate = parseStatusDate(date);
      records.push({
        number: index + 1,
        name, email, job, manager, status, date,
        managerKey: normalize(manager),
        statusKey: normalize(status),
        day: parsedDate.day,
        dateFormat: parsedDate.format,
      });
    }
    return {
      records,
      columnsReordered: positions.some((position, index) => index > 0 && position < positions[index - 1]),
      ignoredColumns: columnNames
        .map((name, index) => name || `Unnamed column ${index + 1}`)
        .filter((_, index) => !required.includes(headers[index])),
    };
  }

  function recordProblems(record, reportDay) {
    const problems = [];
    if (!record.name) problems.push("Missing Candidate Name.");
    if (!record.email) problems.push("Missing Email. This application cannot be matched to other records.");
    if (!record.job) problems.push("Missing Job Title. This application cannot be matched to other records.");
    if (!record.manager) problems.push("Missing Hiring Manager. Confirm who should receive the follow-up.");
    if (!record.status) problems.push("Missing Status.");
    else if (record.statusKey !== "rejected" && !rules.has(record.statusKey)) {
      problems.push(`Unrecognized Status “${record.status}”. Confirm how to handle it.`);
    }
    if (!record.date) problems.push("Missing Status Date.");
    else if (record.day === null) {
      problems.push(`Unusable Status Date “${record.date}”. Use YYYY-MM-DD, M/D/YYYY, or D Mon YYYY.`);
    } else if (record.day > reportDay) {
      problems.push("Status Date is after the report date. Confirm the date before following up.");
    }
    return problems;
  }

  function currentRecord(records, addReview) {
    const latestDay = records.reduce((latest, record) =>
      record.day === null ? latest : Math.max(latest, record.day), -Infinity);
    if (latestDay === -Infinity) return null;

    const latest = records.filter((record) => record.day === latestDay);
    const states = new Set(latest.map((record) => record.state));
    if (states.size > 1) {
      const reason = `Records ${latest.map((record) => record.number).join(", ")} disagree on the latest date. Confirm the current application details.`;
      for (const record of latest) addReview(record, [reason]);
      return null;
    }

    const current = latest[0];
    const undatedConflicts = records.filter((record) => record.day === null && record.state !== current.state);
    if (undatedConflicts.length) {
      const numbers = undatedConflicts.map((record) => record.number).join(", ");
      const reason = `The latest dated record (${current.number}) disagrees with an undated record (${numbers}). Confirm which is current.`;
      addReview(current, [reason]);
      for (const record of undatedConflicts) addReview(record, [reason]);
      return null;
    }
    return current;
  }

  function draftText(manager, reportDate, candidates) {
    const subject = `Weekly candidate follow-ups | ${reportDate}`;
    const noun = candidates.length === 1 ? "application needs" : "applications need";
    const entries = candidates.map((candidate) => {
      const days = candidate.days === 1 ? "day" : "days";
      return [
        `- ${candidate.name} — ${candidate.job}`,
        `  Reason: ${candidate.reason} (${candidate.days} calendar ${days} in status)`,
        `  Next action: ${candidate.action}`,
      ].join("\n");
    });

    return {
      subject,
      body: [
        `Hi ${manager},`,
        `As of ${reportDate}, ${candidates.length} ${noun} a follow-up check.`,
        entries.join("\n\n"),
        "Thanks!",
      ].join("\n\n"),
    };
  }

  function buildReport(csv, reportDate) {
    const parsedReportDate = parseStatusDate(reportDate);
    const reportDay = parsedReportDate.day;
    if (reportDay === null || parsedReportDate.format !== "YYYY-MM-DD") {
      throw new Error("Choose a valid report date.");
    }

    const { records, columnsReordered, ignoredColumns } = readRecords(csv);
    const dateFormats = new Set();
    const groups = new Map();
    const jobsByPerson = new Map();
    const missingJobsByEmail = new Map();
    const missingEmailsByNameAndJob = new Map();
    const review = new Map();
    const managers = new Map();
    let duplicates = 0;
    let applicationsWithHistory = 0;
    let stuckCount = 0;

    function addReview(record, reasons) {
      if (!reasons.length) return;
      const entry = review.get(record.number) || {
        record: record.number,
        candidate: record.name || record.email,
        job: record.job,
        reasons: [],
      };
      entry.reasons.push(...reasons);
      review.set(record.number, entry);
    }

    for (const record of records) {
      if (record.day !== null) dateFormats.add(record.dateFormat);
      addReview(record, recordProblems(record, reportDay));
      if (!record.email || !record.job) {
        if (record.email) rememberPartialRecord(missingJobsByEmail, normalize(record.email), record);
        else if (record.name && record.job) {
          rememberPartialRecord(missingEmailsByNameAndJob, nameAndJobKey(record), record);
        }
        continue;
      }

      const personKey = normalize(record.email);
      const jobKey = normalize(record.job);
      const jobs = jobsByPerson.get(personKey) || new Set();
      jobs.add(jobKey);
      jobsByPerson.set(personKey, jobs);

      const applicationKey = JSON.stringify([personKey, jobKey]);
      const snapshots = groups.get(applicationKey) || new Map();
      record.state = JSON.stringify([normalize(record.name), record.managerKey, record.statusKey]);
      const snapshotKey = JSON.stringify([record.state, record.day ?? normalize(record.date)]);
      if (snapshots.has(snapshotKey)) duplicates += 1;
      else snapshots.set(snapshotKey, record);
      groups.set(applicationKey, snapshots);
    }

    for (const snapshots of groups.values()) {
      const applicationRecords = [...snapshots.values()];
      const current = currentRecord(applicationRecords, addReview);
      if (!current || review.has(current.number)) continue;
      if (applicationRecords.some((record) => record.day !== null && record.day < current.day)) {
        applicationsWithHistory += 1;
      }
      if (current.statusKey === "rejected") continue;

      const rule = rules.get(current.statusKey);
      const days = reportDay - current.day;
      const stuck = rule.businessDays
        ? businessDaysBetween(current.day, reportDay) >= rule.businessDays
        : days > 7;
      if (!stuck) continue;

      const possibleUpdates = [
        missingJobsByEmail.get(normalize(current.email)),
        missingEmailsByNameAndJob.get(nameAndJobKey(current)),
      ].filter((record) => record && (record.day === null || record.day >= current.day));
      if (possibleUpdates.length) {
        addReview(current, possibleUpdates.map((record) => {
          const missing = record.email ? "Job Title" : "Email";
          return `Record ${record.number} may update this application and is missing ${missing}. Verify the match before following up.`;
        }));
        continue;
      }

      const manager = managers.get(current.managerKey) || { name: current.manager, candidates: [] };
      manager.candidates.push({
        name: current.name, job: current.job, days, reason: rule.reason, action: rule.action,
      });
      managers.set(current.managerKey, manager);
      stuckCount += 1;
    }

    const drafts = [...managers.values()].sort((a, b) => textOrder.compare(a.name, b.name));
    for (const draft of drafts) {
      draft.candidates.sort((a, b) =>
        b.days - a.days || textOrder.compare(a.name, b.name) || textOrder.compare(a.job, b.job));
      Object.assign(draft, draftText(draft.name, reportDate, draft.candidates));
    }
    return {
      drafts,
      review: [...review.values()].sort((a, b) => a.record - b.record),
      recordsRead: records.length,
      duplicates,
      multiJobPeople: [...jobsByPerson.values()].filter((jobs) => jobs.size > 1).length,
      stuckCount,
      importDetails: {
        columnsReordered,
        ignoredColumns,
        dateFormats: [...dateFormats],
        applicationsWithHistory,
      },
    };
  }

  if (typeof module === "object") module.exports = { buildReport };
  else globalThis.CandidateReports = { buildReport };
})();
