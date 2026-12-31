# Requirements Document

## Introduction

The Morning Plan feature lets a user type a rough daily plan into a web page and receive a polished "Today, I will" paragraph they can edit and copy. The app calls a local Ollama AI model, saves the plan to a JSON file in `data/`, and exposes three routes: a static page, a creation endpoint, and a retrieval endpoint. Everything runs on the user's own computer for a single user; there is no sign-in or multi-user support.

## Glossary

| Term | Definition |
|---|---|
| **App** | The Express 5 server defined in `src/app.ts` |
| **Page** | The single HTML file served from `public/index.html` |
| **Plan** | The data object saved for one date, containing the raw user input, the extracted task list, and the polished message |
| **rawPlan** | The unedited text the user types describing their day |
| **tasks** | An array of short, well-written sentences extracted by the AI, one per task, in the same order as the raw plan |
| **message** | A single paragraph starting with "Today, I will" that the AI generates from the tasks |
| **date** | A calendar date string in `YYYY-MM-DD` format that must represent a real date |
| **Ollama** | The local AI server running at `http://127.0.0.1:11434`, using the model `qwen3.5:4b` |
| **AI module** | `src/ai.ts`, the only file that calls Ollama |
| **Plans module** | `src/plans.ts`, the only file that reads and writes `data/<date>.json` |
| **Fake AI** | A test double used in automated tests in place of the real Ollama call |
| **Temporary folder** | A folder created and deleted within a test run; never the real `data/` folder |

## Requirements

### Requirement 1: Serve the web page

**User Story:** As a user, I want to open the app in my browser and see the planning page so that I can start entering my day's work.

#### Acceptance Criteria

1.1 WHEN the browser requests `GET /`, THE App SHALL respond with the contents of `public/index.html` and status 200.

1.2 THE Page SHALL contain a date picker, a text area for the rough plan, a "Create message" button, an editable text area for the AI message, and a "Copy message" button.

1.3 WHEN the Page loads, THE Page SHALL set the date picker to today's date in the computer's local time and show that date as the page heading.

1.4 THE Page SHALL have a Morning tab and an Evening tab. Until the evening report is built, the Evening tab SHALL say "Coming soon".

1.5 THE Page SHALL place the rough plan and the message side by side, or one above the other on a narrow screen, and SHALL follow the computer's light or dark mode.

---

### Requirement 2: Create a morning plan

**User Story:** As a user, I want to submit my rough plan for a date and get back a polished "Today, I will" message so that I can share it with my team.

#### Acceptance Criteria

2.1 WHEN the browser sends `POST /plans` with a valid `date` and a non-empty `rawPlan`, THE App SHALL call the AI module, save the Plan via the Plans module, and respond with status 201 and a JSON body containing `date`, `rawPlan`, `tasks`, and `message`.

2.2 WHEN `POST /plans` is called for a date that already has a saved plan, THE App SHALL replace the saved plan with the new one and respond with status 201.

2.3 IF the `rawPlan` field is missing, empty, whitespace-only, or not a string, THEN THE App SHALL respond with status 400 and body `{ "error": "rawPlan must be a non-empty string" }` without calling the AI or writing any file.

2.4 IF the `date` field is missing, not in `YYYY-MM-DD` format, or represents an impossible date such as `2026-02-30`, THEN THE App SHALL respond with status 400 and body `{ "error": "date must be a real date in the form YYYY-MM-DD" }` without calling the AI or writing any file.

2.5 IF Ollama is not reachable, takes longer than 120 seconds to respond, or returns a response where `tasks` has no non-empty strings or `message` does not start with `"Today, I will"`, THEN THE App SHALL respond with status 502 and body `{ "error": "The AI could not create the message. Check that Ollama is running and try again." }` and THE Plans module SHALL leave any previously saved plan for that date unchanged.

2.6 THE App SHALL consider an AI response valid only if `tasks` contains at least one non-empty string and `message` starts with `"Today, I will"`.

2.7 IF both `date` and `rawPlan` are invalid, or the request has no body, THEN THE App SHALL respond with status 400 and the `date` error from 2.4.

2.8 IF `rawPlan` has more than 1,000 characters, THEN THE App SHALL respond with status 400 and body `{ "error": "rawPlan must be 1,000 characters or fewer" }` without calling the AI or writing any file.

---

### Requirement 3: Retrieve a saved plan

**User Story:** As a user, I want the page to reload a saved plan when I pick a date that I already planned, so that I can review what I wrote earlier.

#### Acceptance Criteria

3.1 WHEN the browser sends `GET /plans/:date` with a valid date that has a saved plan, THE App SHALL respond with status 200 and a JSON body containing `date`, `rawPlan`, `tasks`, and `message`.

3.2 IF the `date` path parameter is not in `YYYY-MM-DD` format, or represents an impossible date, THEN THE App SHALL respond with status 400 and body `{ "error": "date must be a real date in the form YYYY-MM-DD" }`.

3.3 IF the `date` path parameter is a valid date but no plan has been saved for it, THEN THE App SHALL respond with status 404 and body `{ "error": "no plan saved for this date" }`.

---

### Requirement 4: AI integration

**User Story:** As a developer, I want all Ollama calls isolated in one file so that the model can be swapped later without touching routes or business logic.

#### Acceptance Criteria

4.1 THE AI module SHALL send a `POST` request to `http://127.0.0.1:11434/api/chat` with `stream: false`, `think: false`, `options: { "temperature": 0 }`, and the JSON schema from `docs/ai-prompts.md` in the `format` field.

4.2 THE AI module SHALL use the system message and user-message format defined under "Morning plan" in `docs/ai-prompts.md` exactly as written. It SHALL number every line or sentence of the rough plan before sending it, because the AI sometimes drops a task from plain text.

4.3 THE AI module SHALL enforce a 120-second timeout on every Ollama request using `AbortController`.

4.4 IF the Ollama request times out, the network is unreachable, Ollama returns an error status, or the answer is not valid JSON, THEN THE AI module SHALL throw an error that the route handler catches and converts to a 502 response.

4.5 THE AI module SHALL validate the parsed response against the schema before returning it; IF the response does not match, THEN THE AI module SHALL throw an error.

4.6 THE App SHALL use a Fake AI in all automated tests and SHALL never call the real Ollama during a test run.

---

### Requirement 5: Plan persistence

**User Story:** As a developer, I want plan files written and read by one module so that file-path logic and date validation are never duplicated.

#### Acceptance Criteria

5.1 THE Plans module SHALL save each plan as `data/<date>.json`, where `<date>` is the validated `YYYY-MM-DD` string.

5.2 WHEN saving a plan, THE Plans module SHALL accept only a date string that has already been validated as a real `YYYY-MM-DD` date before constructing the file path.

5.3 WHEN reading a plan, THE Plans module SHALL return the parsed JSON object if the file exists, or throw a not-found error if it does not.

5.4 THE Plans module SHALL never read from or write to the real `data/` folder during automated tests; tests SHALL use a Temporary folder instead.

5.5 WHEN saving a plan, THE Plans module SHALL create the data folder if it does not exist.

---

### Requirement 6: Page behaviour

**User Story:** As a user, I want clear feedback while the AI is working and a simple way to copy the finished message so that I can use the app without confusion.

#### Acceptance Criteria

6.1 WHEN the user clicks "Create message", THE Page SHALL disable the button and the date picker and show the text "Please wait" and a small typing animation until the request finishes. WHEN the request finishes, whether it succeeds or fails, THE Page SHALL enable both again and remove "Please wait". THE Page SHALL NOT play the animation when the computer is set to reduce motion.

6.2 IF the `POST /plans` request fails, or the server cannot be reached, THE Page SHALL display a clear error message, using the server's message when there is one, and keep the rough plan text the user entered.

6.3 WHEN a successful response arrives, THE Page SHALL populate the editable message text area with the `message` field from the response and ask the user to check that every task is in it.

6.4 WHEN the user clicks "Copy message", THE Page SHALL copy the current text in the message text area to the clipboard, including any edits the user has made, and show "Copied". IF copying fails, THE Page SHALL select the text and explain how to copy it with the keyboard. THE Page SHALL disable the button while the message is empty.

6.5 WHEN the user changes the date picker value, THE Page SHALL send `GET /plans/:date` and populate the rough plan and message text areas with the saved values, or clear both text areas if the response is 404. For any other error, THE Page SHALL display an error message. THE Page SHALL ignore a response for a date that is no longer selected.

6.6 WHEN the user changes the date while the page has unsaved text, THE Page SHALL ask whether to keep the text for the new date, clear it, or not change the date. Pressing Esc SHALL mean "Don't change the date". IF the user keeps the text and the new date already has a saved plan, THE Page SHALL warn that creating a message will replace it.

6.7 THE Page SHALL display all AI-generated and server-returned text using `textContent` or a form field value, never as HTML, to prevent injection.
