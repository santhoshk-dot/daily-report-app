# Design Document — Morning Plan

## Overview

The Morning Plan feature adds three routes to the existing Express app, a static HTML page, and two new source modules. The user enters a rough daily plan on the page; the app sends it to a local Ollama model and returns a polished "Today, I will" paragraph they can edit and copy. No new npm packages are needed.

**Key decisions:**

- All Ollama calls live in `src/ai.ts` so the model can be swapped by editing one file.
- All file I/O lives in `src/plans.ts` so date-to-path logic is never duplicated.
- Routes in `src/app.ts` stay thin: they validate input, call the two modules, and return responses.
- The data folder path is passed into the Plans module as a parameter.
- `src/app.ts` exports `createApp(options)`, so tests can pass a temporary folder and a fake AI. No module mocking is needed for route tests.

---

## Architecture

```mermaid
flowchart TD
    Browser -->|GET /| App
    Browser -->|POST /plans| App
    Browser -->|GET /plans/:date| App
    App -->|createMorningPlan| AI[src/ai.ts]
    App -->|savePlan / loadPlan| Plans[src/plans.ts]
    AI -->|POST /api/chat| Ollama[(Ollama\n127.0.0.1:11434)]
    Plans -->|read/write JSON| DataDir[data/<date>.json]
```

---

## Components and interfaces

### `src/ai.ts`

Exports the function the route uses:

```typescript
export async function createMorningPlan(rawPlan: string): Promise<{ tasks: string[]; message: string }>
```

- Sends a `POST` to `http://127.0.0.1:11434/api/chat` with `model`, `stream: false`, `think: false`, `options: { temperature: 0 }`, the system prompt from `docs/ai-prompts.md` ("Morning plan"), and `format` set to the schema from that same section.
- Sends the rough plan through `numberPlanLines(rawPlan)` first. It puts each line or sentence on its own numbered line and removes the user's own numbers and bullets. In tests with the real AI, plain text sometimes lost a task and numbered lines did not.
- Wraps the request in an `AbortController` with a 120-second timeout that also covers reading the response body. Clears the timer when the request ends.
- Checks `response.ok`, because `fetch` does not throw when Ollama returns an error status.
- Parses `message.content` from the response body as JSON and runs `isValidMorningPlanResponse` before returning.
- Throws a descriptive error on network failure, timeout, error status, invalid JSON, or invalid response; the route handler maps any thrown error to 502.

```typescript
function isValidMorningPlanResponse(value: unknown): value is { tasks: string[]; message: string }
```

Returns `true` only when `tasks` is an array with at least one non-empty string and `message` is a string starting with `"Today, I will"`.

---

### `src/plans.ts`

Exports two functions and a type:

```typescript
export interface Plan {
  date: string;
  rawPlan: string;
  tasks: string[];
  message: string;
}

export async function savePlan(plan: Plan, dataDir: string): Promise<void>
export async function loadPlan(date: string, dataDir: string): Promise<Plan>
```

- `savePlan` creates `dataDir` if it does not exist, then writes `<dataDir>/<date>.json` (overwrites if present).
- `loadPlan` reads and parses `<dataDir>/<date>.json`; throws a not-found error with message `"no plan saved for this date"` if the file is absent.
- Neither function validates the date string; validation happens in the route before these are called.

---

### `src/app.ts` — new routes

Added above the existing 404 handler:

```
GET  /                  → serve public/index.html
POST /plans             → validate → AI → save → 201
GET  /plans/:date       → validate → load → 200
```

The app is built by a function, so tests can replace the AI and the data folder:

```typescript
export interface AppOptions {
  dataDir?: string; // default: path.join(__dirname, "..", "data")
  createPlan?: (rawPlan: string) => Promise<{ tasks: string[]; message: string }>; // default: createMorningPlan
}

export function createApp(options: AppOptions = {}): Express
export const app = createApp(); // used by server.ts and the existing tests
```

`POST /plans` checks `date` first, then `rawPlan`. It reads them with `req.body?.date` and `req.body?.rawPlan`, because Express 5 leaves `req.body` undefined when the request has no body. The 502 error body is `{ "error": "The AI could not create the message. Check that Ollama is running and try again." }`.

---

### `public/index.html`

A single HTML file with inline CSS and a `<script>` block. No front-end framework.

**Elements:**
- `#morningTab`, `#eveningTab` — tabs for the two parts of the day. The arrow keys also switch them. The Evening panel says "Coming soon".
- `<h1 id="dayHeading">` — the date being shown, in words.
- `<input type="date" id="datePicker">` — starts at today's local date.
- `<textarea id="rawPlan">` — the user's rough plan.
- `<button id="createBtn">Create message</button>`
- `<p id="status">` — "Please wait", a short note, or error text.
- `#typing` — three moving dots shown while the AI works.
- `<textarea id="message">` — editable AI output, inside a chat bubble.
- `<button id="copyBtn">Copy message</button>` and `<p id="copyStatus">`
- `<dialog id="unsavedDialog">` — asks what to do with unsaved text.

**Behaviour:**
- On load: set `datePicker.value` to today's local date using `new Date()` with `.getFullYear()`, `.getMonth()`, `.getDate()` (not UTC methods). Then load the saved plan for that date.
- On date change: wait 400 ms, because typing a date changes it one part at a time. If there is unsaved text, open the dialog. "Keep my text" and "Clear my text" move to the new date; "Don't change the date" and Esc go back to the old one. Listen for the dialog's `cancel` and `submit` events, not `close`, which can arrive late.
- Then fetch `GET /plans/:date`; populate both textareas, clear them on 404, or show an error in the status for any other failure. If the user kept their text, leave it in place and warn when the date already has a plan. Ignore a response if the date has changed since the request started.
- On "Create message": disable the button and the date picker, show "Please wait" and the typing dots, and POST to `/plans`. On success, populate the message textarea and ask the user to check every task. On failure, show the error and keep the rough plan. Enable the button and the date picker again in a `finally` block, so this happens after success and failure. Never set `innerHTML` on user-supplied text.
- On "Copy message": call `navigator.clipboard.writeText(messageEl.value)` and show "Copied". If that fails, select the text and tell the user to press Ctrl + C.

**Look:** two panes side by side, stacked below 46rem. Colours are CSS variables with a light and a dark set. System fonts only, so nothing is loaded from the internet.

---

## Data Models

```typescript
// Written to data/<date>.json
interface Plan {
  date: string;    // "YYYY-MM-DD"
  rawPlan: string; // raw user input
  tasks: string[]; // AI-extracted task sentences
  message: string; // AI-generated "Today, I will …" paragraph
}
```

Date validation shared between both routes:

```typescript
function isRealDate(value: unknown): value is string {
  if (typeof value !== "string") return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsedDate = new Date(value);
  return !isNaN(parsedDate.getTime()) && parsedDate.toISOString().startsWith(value);
}
```

---

## Error handling

| Condition | HTTP status | Body |
|---|---|---|
| `rawPlan` missing, empty, whitespace, or non-string | 400 | `{ "error": "rawPlan must be a non-empty string" }` |
| `rawPlan` longer than 1,000 characters | 400 | `{ "error": "rawPlan must be 1,000 characters or fewer" }` |
| `date` missing, wrong format, or impossible | 400 | `{ "error": "date must be a real date in the form YYYY-MM-DD" }` |
| Ollama unreachable, timeout, error status, or invalid response | 502 | `{ "error": "The AI could not create the message. Check that Ollama is running and try again." }` |
| Plan file not found | 404 | `{ "error": "no plan saved for this date" }` |
| Any unhandled exception | 500 | `{ "error": "internal server error" }` (existing handler) |

The route catches errors from `createMorningPlan` and maps all of them to 502. It does **not** save the plan until the AI returns a valid response, so a 502 path never overwrites a prior save.

---

## Testing strategy

Tests live in `src/app.test.ts`, `src/ai.test.ts`, and `src/plans.test.ts`, using **Vitest** and **supertest**.

- **Route tests** (`app.test.ts`): pass a fake AI and a temporary folder to `createApp`. Cover every status code for each route.
- **AI module tests** (`ai.test.ts`): mock `fetch` to return controlled responses. Test the happy path, timeout, network error, Ollama error status, an answer that is not JSON, and each invalid-response shape. Use fake timers for the timeout test.
- **Plans module tests** (`plans.test.ts`): use `os.tmpdir()` + a unique subfolder. Test save, overwrite, saving to a folder that does not exist yet, load, and load-not-found.
- Never call the real Ollama in tests.
- Never read from or write to the real `data/` folder in tests.
- Never log plan or report text.

---

## Correctness properties

Test these properties with a small set of hand-picked examples. Do not add a property-testing package.

### Property 1: Valid POST always returns 201 with all four fields

For any non-empty string `rawPlan` and any real `YYYY-MM-DD` date string `date`, `POST /plans` with a fake AI that returns a valid response always returns status 201 with a JSON body whose keys include exactly `date`, `rawPlan`, `tasks`, and `message`.

**Validates: Requirements 2.1**

### Property 2: Overwrite idempotence

For any two valid plans `(date, rawPlan1)` and `(date, rawPlan2)` posted to the same date, `GET /plans/:date` after both POSTs always returns the data from the second POST.

**Validates: Requirements 2.2, 3.1**

### Property 3: Invalid rawPlan always returns 400 with exact error

For any value in the class {missing field, empty string, whitespace-only string, number, null, boolean, object}, `POST /plans` always returns status 400 with body `{ "error": "rawPlan must be a non-empty string" }`.

**Validates: Requirements 2.3**

### Property 4: Invalid date always returns 400 with exact error (POST)

For any string not matching a real `YYYY-MM-DD` date (including strings that match the pattern but represent impossible dates like `2026-02-30`), `POST /plans` always returns status 400 with body `{ "error": "date must be a real date in the form YYYY-MM-DD" }`.

**Validates: Requirements 2.4**

### Property 5: AI response validity rule is consistent

For any object value, `isValidMorningPlanResponse(value)` returns `true` if and only if `value.tasks` is an array containing at least one non-empty string AND `value.message` is a string starting with `"Today, I will"`.

**Validates: Requirements 2.6**

### Property 6: Save–load round trip

For any valid `Plan` object, `savePlan(plan, tmpDir)` followed by `loadPlan(plan.date, tmpDir)` always returns an object deeply equal to the original plan.

**Validates: Requirements 5.1, 5.2, 5.3**

### Property 7: Invalid date always returns 400 with exact error (GET)

For any string not representing a real `YYYY-MM-DD` date, `GET /plans/:date` always returns status 400 with body `{ "error": "date must be a real date in the form YYYY-MM-DD" }`.

**Validates: Requirements 3.2**

### Property 8: Unsaved valid date always returns 404

For any real `YYYY-MM-DD` date that has not been POSTed in the current test run, `GET /plans/:date` always returns status 404 with body `{ "error": "no plan saved for this date" }`.

**Validates: Requirements 3.3**
