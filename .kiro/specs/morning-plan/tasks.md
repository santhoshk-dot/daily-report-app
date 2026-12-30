# Implementation Plan

## Overview

Seven tasks build the feature in four waves, and task 8 improves it after the first real use. The Plans module (task 1), the AI module (task 3) and the web page (task 5) do not depend on each other. The module tests (tasks 2 and 4) come next. The routes (task 6) need both modules and the page. The route tests (task 7) come last, because they test everything together.

## Tasks

- [x] 1. Create `src/plans.ts` with `savePlan` and `loadPlan`
  - Implement the `Plan` interface with `date`, `rawPlan`, `tasks`, and `message` fields
  - Implement `savePlan(plan, dataDir)` to create `dataDir` if it does not exist, then write `<dataDir>/<date>.json`, overwriting any existing file
  - Implement `loadPlan(date, dataDir)` to read and parse `<dataDir>/<date>.json`, throwing `"no plan saved for this date"` when absent
  - Accept `dataDir` as a parameter on both functions; never hard-code the data path
  - _Requirements: 5.1, 5.2, 5.3, 5.5_

- [x] 2. Write tests for `src/plans.ts`
  - Use `os.tmpdir()` with a unique subfolder; delete the folder in `afterEach`
  - Test `savePlan` saves the correct file and content
  - Test `savePlan` overwrites an existing file for the same date
  - Test `savePlan` creates the data folder when it does not exist
  - Test `loadPlan` returns the saved plan unchanged (round-trip, covers Property 6)
  - Test `loadPlan` throws with message `"no plan saved for this date"` when the file is absent
  - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5_

- [x] 3. Create `src/ai.ts` with `createMorningPlan` and `isValidMorningPlanResponse`
  - Implement `isValidMorningPlanResponse(value)`: returns `true` only when `tasks` is an array with at least one non-empty string and `message` starts with `"Today, I will"`
  - Implement `createMorningPlan(rawPlan)` using the system prompt, user message, and schema from `docs/ai-prompts.md` "Morning plan" section exactly as written
  - Send `POST http://127.0.0.1:11434/api/chat` with `stream: false`, `think: false`, `options: { temperature: 0 }`, and the schema in `format`
  - Wrap the fetch and the reading of its body in an `AbortController` with a 120-second timeout, and clear the timer at the end
  - Check `response.ok`, because `fetch` does not throw on an error status
  - Validate the parsed response with `isValidMorningPlanResponse`; throw on mismatch
  - Throw a descriptive error on network failure, timeout, error status, invalid JSON, or invalid response
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5_

- [x] 4. Write tests for `src/ai.ts`
  - Mock `fetch` for all tests; never call real Ollama
  - Test happy path: valid Ollama response returns `{ tasks, message }`
  - Test timeout: with fake timers, the request is stopped after 120 s and the function throws
  - Test network error: `fetch` rejects and the function throws
  - Test Ollama error status, such as 404 for a missing model: function throws
  - Test an answer that is not valid JSON: function throws
  - Test invalid response — `tasks` empty: function throws
  - Test invalid response — `message` does not start with `"Today, I will"`: function throws
  - Test `isValidMorningPlanResponse` directly (covers Property 5): valid, tasks empty, message wrong prefix, non-object inputs
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 2.6_

- [x] 5. Create `public/index.html`
  - Date picker (`<input type="date" id="datePicker">`), rough plan textarea, "Create message" button, status paragraph, editable message textarea, "Copy" button
  - On `DOMContentLoaded`: set date picker to today using local-time methods (`getFullYear`, `getMonth`, `getDate`), then load that date's plan in the same way as a date change
  - On date change: fetch `GET /plans/:date`; populate both textareas, clear them on 404, or show an error for any other failure; ignore a response if the selected date has changed
  - On "Create message": disable the button and the date picker, show "Please wait" in status, and POST to `/plans`
  - On success, populate the message textarea and clear the status; on failure, show the error text and keep the raw plan
  - Enable the button and the date picker again in a `finally` block, after both success and failure
  - Set all text via `textContent` or `.value`, never `innerHTML`
  - On "Copy": call `navigator.clipboard.writeText(messageTextarea.value)`
  - _Requirements: 1.2, 1.3, 6.1, 6.2, 6.3, 6.4, 6.5, 6.7_

- [x] 6. Add `createApp`, the `isRealDate` helper and the routes to `src/app.ts`
  - Export `createApp(options)` with optional `dataDir` and `createPlan`, and keep `export const app = createApp()` for `server.ts` and the existing tests
  - Implement `isRealDate(value)` returning `true` only for strings matching `/^\d{4}-\d{2}-\d{2}$/` that parse to a valid date whose ISO string starts with the input
  - Add `GET /` route: serve `public/index.html` using `express.static` or `res.sendFile`
  - Add `POST /plans` route: read the values with `req.body?.`, validate `date` first and then `rawPlan`, call `createPlan`, call `savePlan`, return 201 with the full plan object; map AI errors to 502
  - Add `GET /plans/:date` route: validate the date param, call `loadPlan`, return 200; map not-found to 404
  - Insert all three routes above the existing 404 handler; keep both error handlers intact
  - Use `path.join(__dirname, '..', 'data')` as the default `dataDir`, and `createMorningPlan` as the default `createPlan`
  - _Requirements: 1.1, 2.1, 2.2, 2.3, 2.4, 2.5, 2.7, 3.1, 3.2, 3.3_

- [x] 7. Write route tests in `src/app.test.ts`
  - Pass a fake AI function and a temporary data folder to `createApp`; never call real Ollama or touch `data/`
  - Keep the two existing tests
  - `POST /plans` — success: status 201, body has `date`, `rawPlan`, `tasks`, `message`
  - `POST /plans` — overwrite: second POST for same date returns 201 with new data (covers Property 2)
  - `POST /plans` — missing `rawPlan`: 400, exact error body (covers Property 3)
  - `POST /plans` — empty `rawPlan`: 400, exact error body
  - `POST /plans` — whitespace `rawPlan`: 400, exact error body
  - `POST /plans` — `rawPlan` is not text, such as a number: 400, exact error body
  - `POST /plans` — no request body, and both fields invalid: 400 with the `date` error
  - `POST /plans` — missing `date`: 400, exact error body
  - `POST /plans` — wrong-format date: 400, exact error body (covers Property 4)
  - `POST /plans` — impossible date `2026-02-30`: 400, exact error body
  - `POST /plans` — AI throws: 502, exact error body; prior saved plan is unchanged
  - `GET /plans/:date` — found: 200 with full plan (covers Property 6 integration)
  - `GET /plans/:date` — not found: 404, exact error body (covers Property 8)
  - `GET /plans/:date` — invalid date: 400, exact error body (covers Property 7)
  - `GET /` — returns 200 with HTML content
  - _Requirements: 1.1, 2.1, 2.2, 2.3, 2.4, 2.5, 2.7, 3.1, 3.2, 3.3_

- [x] 8. Improve the page and the AI instructions after the first real use
  - Redesign `public/index.html`: date heading, Morning and Evening tabs, two panes, typing dots, "Copied", light and dark mode
  - Ask before unsaved text is lost when the date changes
  - Add `numberPlanLines` to `src/ai.ts`, because the AI dropped a task from a real plan
  - Add the missing tests: exact 120-second limit, instructions identical to `docs/ai-prompts.md`, and an old plan kept when the AI fails
  - _Requirements: 1.3, 1.4, 1.5, 2.5, 4.2, 4.3, 6.1, 6.3, 6.4, 6.6_

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1", "3", "5"] },
    { "id": 1, "tasks": ["2", "4"] },
    { "id": 2, "tasks": ["6"] },
    { "id": 3, "tasks": ["7"] },
    { "id": 4, "tasks": ["8"] }
  ]
}
```

## Notes

- Test the properties in the design with hand-picked examples. Do not add a property-testing package.
- Route tests pass a temporary folder and a fake AI to `createApp(options)`. Do not use module-level mocks for them.
- Git ignores `data/`, so do not add files to it. `savePlan` creates the folder when it is needed.
- `isRealDate` must reject strings like `"2026-02-30"` — use `parsedDate.toISOString().startsWith(value)` to catch impossible dates that `new Date()` silently rolls over.
- Never log `rawPlan`, `message`, or any plan text to the console.
