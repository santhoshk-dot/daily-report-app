# Design Document

## Overview

The evening-report feature adds a complete end-of-day workflow on top of the existing morning-plan feature. The two new routes (`POST /reports`, `GET /reports/:date`) follow the same shape as the plan routes. Two new AI functions in `src/ai.ts` share the existing internal Ollama helper. A new `src/reports.ts` module handles file I/O and message formatting. The Evening tab in `public/index.html` mirrors the Morning tab's behaviour.

**Key decisions**

- The shared Ollama helper (extracted from `createMorningPlan`) carries the time limit and error handling so every AI call gets them. The morning call keeps 120 seconds. Each evening call gets 240 seconds, because reading a long report took 73 seconds in a test.
- `message` is assembled by normal TypeScript code, not by the AI, so its layout is deterministic and testable.
- `createApp` gains two optional AI-function parameters (like `createPlan`) so tests can inject fakes without module-level mocks.
- The Evening Check result is merged with the original plan task texts before saving, so the stored object never contains AI-generated task names.

## Architecture

```mermaid
flowchart TD
  Browser -->|POST /reports| AppTS
  Browser -->|GET /reports/:date| AppTS
  AppTS -->|loadPlan| PlansTS
  AppTS -->|checkEveningTasks| AiTS
  AppTS -->|createEveningReport| AiTS
  AppTS -->|saveReport / buildMessage| ReportsTS
  AppTS -->|loadReport| ReportsTS
  AiTS -->|POST /api/chat| Ollama
  ReportsTS -->|data/<date>-report.json| Disk
  PlansTS -->|data/<date>.json| Disk
```

## Components and interfaces

### src/ai.ts additions

```typescript
// Extracted shared helper — used by all three AI functions
async function ollamaRequest(
  messages: { role: string; content: string }[],
  format: object,
  timeoutMs: number
): Promise<unknown> // each caller checks the answer with its own isValid... function

export interface EveningCheckResponse {
  tasks: Array<{ task: string; evidence: string; status: "completed" | "in progress" | "not mentioned" }>;
  extraWork: string[];
}

export function isValidEveningCheckResponse(
  value: unknown,
  expectedTaskCount: number
): value is EveningCheckResponse

export async function checkEveningTasks(
  planTasks: string[],
  report: string
): Promise<EveningCheckResponse>

export interface EveningShortReportResponse {
  topic: string;
  sections: Array<{ heading: string; facts: string[] }>;
  takeaways: string[];
}

export function isValidEveningShortReportResponse(
  value: unknown
): value is EveningShortReportResponse

export async function createEveningReport(
  report: string
): Promise<EveningShortReportResponse>
```

`createMorningPlan` is refactored to call `ollamaRequest` internally. Its public signature and behaviour are unchanged.

### src/reports.ts

```typescript
export interface TaskResult {
  task: string;        // text from the saved plan, never the AI's copy
  status: "completed" | "in progress" | "not mentioned";
}

export interface Report {
  date: string;
  report: string;      // the original long report text
  tasks: TaskResult[];
  extraWork: string[];
  message: string;
}

export function buildMessage(
  date: string,
  aiReport: EveningShortReportResponse
): string

export async function saveReport(report: Report, dataDir: string): Promise<void>

export async function loadReport(date: string, dataDir: string): Promise<Report>
```

### src/app.ts additions

`AppOptions` gains two optional fields:

```typescript
checkTasks?: (planTasks: string[], report: string) => Promise<EveningCheckResponse>;
createReport?: (report: string) => Promise<EveningShortReportResponse>;
```

Two new routes are inserted before the existing 404 handler.

## Data models

**`data/<date>-report.json`** (the `Report` interface above):

```json
{
  "date": "2026-12-30",
  "report": "<long report text>",
  "tasks": [
    { "task": "Fix the login bug", "status": "completed" }
  ],
  "extraWork": ["Reviewed three pull requests"],
  "message": "EOD Status Update: 30 December 2026\n\n..."
}
```

**Route response for `POST /reports` and `GET /reports/:date`**: the full `Report` object (same shape as the saved file).

## Error handling

| Condition | Status | Body |
|---|---|---|
| Invalid or missing `date` | 400 | `{ "error": "date must be a real date in the form YYYY-MM-DD" }` |
| Missing, non-string, or empty `report` | 400 | `{ "error": "report must be a non-empty string" }` |
| `report` longer than 8,000 characters | 400 | `{ "error": "report must be 8,000 characters or fewer" }` |
| Either AI call fails or returns invalid response | 502 | `{ "error": "The AI could not create the report. Check that Ollama is running and try again." }` |
| `GET /reports/:date` with no saved file | 404 | `{ "error": "no report saved for this date" }` |
| Unexpected server error | 500 | `{ "error": "internal server error" }` |

On a 502, the route catches the error before calling `saveReport`, so any previously saved report is left untouched.

## Page rules

- One date controls both tabs. A date change loads the plan and the report, whichever tab is open. Selecting a tab loads nothing.
- Both tabs use the same functions. One object for each tab holds its elements, texts and saved values.
- The unsaved-text question covers both tabs, appears once and names the tab with unsaved text.
- One shared waiting state disables both create buttons and the date picker, so a slow answer can never appear under another date.

## `buildMessage` specification

```
EOD Status Update: <date formatted as "D Month YYYY">\n
\n
<topic>\n
\n
<Heading 1>: <fact>, <fact>, and <last fact>.\n
\n
<Heading 2>: <fact>, <fact>, and <last fact>.\n
\n
Key Takeaways: <lesson>; <lesson>; <last lesson>.   ← omitted when takeaways is empty
```

Rules encoded in TypeScript:
- Strip a trailing `.` from each fact or lesson before joining.
- Join facts: single fact → `"<fact>."`, two → `"<f1> and <f2>."`, three+ → `"<f1>, <f2>, and <fN>."`.
- Join takeaways with `"; "` and append `"."`.
- Capitalise the first character of the topic, each heading, the first fact of each section and the first lesson. The AI returns facts and lessons in lower case.
- Do not end the message with an empty line.
- Sections always appear in the order the AI returns them (index 0 then index 1).

## Testing strategy

Property-based testing does not add value here: the inputs are validated AI responses with fixed schemas and the output is a deterministic string transformation. Example-based tests cover every branch.

- **`src/ai.test.ts`**: extend with evening-function tests. Mock `fetch` for all calls. Test valid responses, invalid structures, the exact 240-second limit, network error, and wrong status. Compare the instructions and schemas that are sent with `docs/ai-prompts.md`.
- **`src/reports.test.ts`**: unit-test `buildMessage` with multiple examples (two sections, with and without takeaways, single-fact section, trailing-dot stripping). Test `saveReport`/`loadReport` round-trip and not-found error in a temporary folder.
- **`src/app.test.ts`**: extend with route tests for every status code listed in the error table, plus the no-plan path, the overwrite path, and the GET happy path. Inject fake AI functions via `createApp`.

## Correctness properties

### Property 1: Task texts come from the plan, not the AI

For any valid `EveningCheckResponse` and saved `Plan`, the `tasks` array in the saved `Report` uses `plan.tasks[i]` as `task`, not `aiResponse.tasks[i].task`.

**Validates: Requirements 1.8**

### Property 2: `message` does not depend on the task statuses or extra work

`buildMessage` receives only the date and the `EveningShortReportResponse`, so the check result cannot reach it. Never filter words such as "completed" out of the message, because a real fact can use them.

**Validates: Requirements 1.9**

### Property 3: A 502 leaves the prior saved report intact

When either AI call throws, the report file on disk is unchanged from before the request.

**Validates: Requirements 1.7**

### Property 4: `buildMessage` omits Key Takeaways for empty takeaway list

When `takeaways` is `[]`, the string returned by `buildMessage` does not contain `"Key Takeaways"`.

**Validates: Requirements 4.5**
