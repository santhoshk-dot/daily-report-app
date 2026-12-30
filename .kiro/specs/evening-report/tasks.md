# Implementation Plan

## Overview

Three tasks build the feature in three sequential waves. The AI functions and reports module (task 1) have no dependencies. The routes (task 2) depend on task 1. The Evening tab (task 3) comes last, because it needs the routes.

## Tasks

- [x] 1. AI functions and src/reports.ts, with tests
  - In `src/ai.ts`: extract the shared `ollamaRequest` helper, which returns `unknown` and takes the time limit as a parameter (120 seconds for the morning, 240 seconds for each evening call), that wraps `fetch`, the `AbortController` timeout, the `response.ok` check, JSON parsing, and `message.content` extraction. Refactor `createMorningPlan` to call it; its public signature and behaviour must stay identical.
  - Add `isValidEveningCheckResponse(value, expectedTaskCount)`: returns `true` only when `tasks` has exactly `expectedTaskCount` entries, each with a `status` that is `"completed"`, `"in progress"`, or `"not mentioned"`, and `extraWork` is an array of strings.
  - Add `checkEveningTasks(planTasks, report)`: sends the Evening Check system message, user message (`PLAN:` + numbered tasks + blank line + `REPORT:` + report), and schema from `docs/ai-prompts.md` with `minItems`/`maxItems` set to `planTasks.length`; validates with `isValidEveningCheckResponse`.
  - Add `isValidEveningShortReportResponse(value)`: returns `true` only when `topic` is a non-empty string, `sections` has exactly 2 entries each with a non-empty `heading` and at least one fact, every fact is a non-empty string, and `takeaways` is an array of strings.
  - Add `createEveningReport(report)`: sends the Evening Short Report system message, user message (the full report), and schema from `docs/ai-prompts.md`; validates with `isValidEveningShortReportResponse`.
  - Create `src/reports.ts` with the `Report` and `TaskResult` interfaces.
  - Implement `buildMessage(date, aiReport)` per the specification in the design: format the date as "D Month YYYY" using `new Date(year, month-1, day)` and `toLocaleDateString('en-GB', { day:'numeric', month:'long', year:'numeric' })`; strip trailing dots from facts and lessons before joining; join facts as `A.`, `A and b.` or `A, b, and c.`; capitalise the topic, headings, first fact of each section and first lesson; join takeaways with `; ` / `.`; omit Key Takeaways when the array is empty.
  - Implement `saveReport(report, dataDir)` and `loadReport(date, dataDir)` mirroring `savePlan`/`loadPlan` but using `<date>-report.json`; `loadReport` throws `"no report saved for this date"` on ENOENT.
  - In `src/ai.test.ts`: add tests for `checkEveningTasks` — valid response, response with wrong task count (throws), invalid status value (throws), `extraWork` not an array of strings (throws), network error, the exact 240-second limit with fake timers, Ollama error status.
  - In `src/ai.test.ts`: add tests for `createEveningReport` — valid response, missing `topic` (throws), `sections` with wrong count (throws), a fact that is not text (throws), network error.
  - In `src/ai.test.ts`: for both evening functions, compare the system message and schema that are sent with `docs/ai-prompts.md`, like the existing Morning test. Check that `minItems` and `maxItems` equal the number of planned tasks, and check the exact `PLAN:` and `REPORT:` user message.
  - In `src/ai.test.ts`: verify `createMorningPlan` still passes all existing tests (no regression).
  - Create `src/reports.test.ts`: test `buildMessage` with two sections + takeaways (covers Property 2 and 4), two sections without takeaways (Key Takeaways line absent, covers Property 4), one, two and three facts in a section, capital letters, trailing-dot stripping in facts and takeaways. Compare the whole message with the exact expected text.
  - In `src/reports.test.ts`: test `saveReport`/`loadReport` round-trip in a temp folder; test `loadReport` throws `"no report saved for this date"` when absent; test `saveReport` overwrites an existing file.
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 4.1, 4.2, 4.3, 4.4, 4.5_

- [x] 2. Routes, with tests for every status code
  - In `src/app.ts`: add `checkTasks` and `createReport` to `AppOptions`; default to `checkEveningTasks` and `createEveningReport` from `src/ai.ts`.
  - Add `POST /reports` route: validate `date` first (400), then `report` (400), including the 8,000-character limit; try `loadPlan` — only for the error "no plan saved for this date", skip the check and set `tasks` and `extraWork` to `[]`; pass any other error to `next`; if found, call `checkTasks` and merge AI statuses with plan task texts (covers Property 1); call `createReport`; call `buildMessage`; call `saveReport`; return 201. Run the two AI calls one after the other. If either throws, catch before `saveReport` and return 502 (covers Property 3).
  - Add `GET /reports/:date` route: validate date (400); call `loadReport`; return 200 or 404.
  - Insert both routes above the existing 404 handler.
  - In `src/app.test.ts`: for `POST /reports` — success with plan (201, body has `date`, `report`, `tasks`, `extraWork`, `message`); success without plan (201, `tasks: []`, `extraWork: []`, and the check is never called); a damaged plan file (500); task text comes from the plan even when the AI returns other text; overwrite returns 201 with new data; invalid date (400, exact error); missing `report` (400, exact error); empty `report` and a `report` of only spaces (400, exact error); non-string `report` (400, exact error); a `report` of 8,000 characters is accepted and one of 8,001 is refused (400, exact error, AI never called); both fields invalid returns date error first; Evening Check AI throws (502, exact error, prior file unchanged — covers Property 3); Evening Short Report AI throws (502, exact error, prior file unchanged); `message` equals the exact text built from the fake short report (covers Property 2).
  - In `src/app.test.ts`: for `GET /reports/:date` — found (200, full object); not found (404, exact error); invalid date (400, exact error).
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 1.10, 2.1, 2.2, 2.3_

- [x] 3. The Evening tab
  - In `public/index.html`: replace the entire `<section id="eveningPanel">` contents with a two-pane layout matching the Morning tab's structure; use the same CSS classes (`panes`, `pane notes`, `pane chat`, `bubble`, `typing`, `actions`, `note`, `button`).
  - Do not set `maxlength` on `eodReport`, because it would silently cut pasted text. Show the server's error instead.
  - Left pane: `<label for="eodReport">End-of-day report</label>`, `<textarea id="eodReport">`, "Create report" button (`id="createReportBtn"`), status paragraph (`id="eveningStatus"`).
  - Right pane: "Report to share" label, typing dots (`id="eveningTyping"`), bubble (`id="eveningBubble"`) with editable textarea (`id="reportMessage"`), "Copy report" button (`id="copyReportBtn"`), copy status paragraph (`id="copyReportStatus"`).
  - Below the panes: a `<section class="plan-summary">` with a `<h2>How your plan went</h2>` and a `<p class="private-note">Only you can see this.</p>`, then a `<div id="planSummary">` populated by JavaScript. Hide the whole section until the date has a report.
  - Add CSS for `.plan-summary`, `.task-list`, `.task-item`, `.task-status` (with modifier classes `is-completed`, `is-in-progress`, `is-not-mentioned`) and `.extra-work` using the existing CSS variables; no new colours.
  - In the page script: describe each tab with one object (`morning`, `evening`) that holds its elements and texts, and use the same functions for both tabs.
  - `loadSaved(writer, date, keepText)`: for the evening, fetch `GET /reports/:date`; on 200 populate `eodReport.value`, `reportMessage.value` and call `showPlanSummary`; on 404 clear all and hide the summary; ignore a response for a date that is no longer shown; on other error show error in `eveningStatus`.
  - `showPlanSummary(report)`: when `tasks` is empty show "There was no plan to compare with this report." in `planSummary`; otherwise list each planned task with its status, then the extra work, using `textContent`. When a task is "not mentioned", suggest adding it to the report and creating it again. Never use `innerHTML` with dynamic content.
  - `create(writer)`: use one waiting state for both tabs that disables both create buttons and the date picker, show typing dots, set `eveningStatus` to "Please wait. This usually takes 2 to 3 minutes."; POST to `/reports`; on success populate `reportMessage`, call `showPlanSummary` and set the status to "Saved. Check the report before you share it."; on failure show the error and keep the long report text; always re-enable in `finally`.
  - `hasUnsavedText(writer)`: compare each tab's text with its saved values, and treat a copied report as saved, like the Morning message. Ask once for both tabs. "Keep my text" keeps text only in a tab that has unsaved text and loads the other tab normally.
  - On page load and on every date change: load both the plan and the report, whichever tab is open. Selecting a tab loads nothing.
  - Copy button: same pattern as Morning — `navigator.clipboard.writeText`, "Copied" on success, fallback message on failure.
  - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7_

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2"] },
    { "id": 2, "tasks": ["3"] }
  ]
}
```

## Notes

- Never call the real Ollama or write to the real `data/` folder in tests.
- `buildMessage` is pure: it takes a date string and an AI response object and returns a string. Test it without file I/O.
- Use plan task texts (`plan.tasks[i]`) for `TaskResult.task`, not the AI's returned text.
- The 502 guard: call `saveReport` only after both AI calls succeed.
- Format the date in `buildMessage` using local-time construction (`new Date(year, month-1, day)`) to avoid timezone shifts, the same way `readableDate` works in the existing page script.
- Validate the date in the routes with the existing `isRealDate` in `src/app.ts`. `reports.ts` does not validate it again.
- Never log the long report or the short report text to the console.
