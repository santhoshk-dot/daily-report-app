# Requirements Document

## Introduction

The Evening Report feature extends the Daily Report App so the user can paste a long end-of-day report and receive two things: a short, shareable report built from AI-extracted facts, and a private view of how each morning task went. The feature adds two routes (`POST /reports` and `GET /reports/:date`), two AI functions in `src/ai.ts`, a new `src/reports.ts` module, and replaces the "Coming soon" placeholder in the Evening tab.

## Glossary

- **App**: the Daily Report App Express server.
- **Evening report**: the data object saved to `data/<date>-report.json`, containing the shareable message and the private task comparison.
- **Long report**: the raw end-of-day text the user pastes into the page.
- **Morning plan**: the saved plan from `data/<date>.json`, produced by the morning-plan feature.
- **Short report**: the formatted, shareable text built by the app from the AI's extracted facts, following `docs/report-template.md`.
- **Task status**: one of `completed`, `in progress`, or `not mentioned`, assigned to each planned task by the Evening Check AI call.
- **Extra work**: work that appears in the long report but was not in the morning plan.
- **Evening Check**: the first AI call, which compares the morning plan with the long report and returns a status for every planned task plus any extra work.
- **Evening Short Report**: the second AI call, which extracts facts and takeaways from the long report to populate the short report.
- **Ollama**: the local AI service at `http://127.0.0.1:11434`.

## Requirements

### Requirement 1: POST /reports — create or replace an evening report

**User Story:** As the user, I want to submit my long end-of-day report for a date so that the app saves a comparison with my morning plan and gives me a short report to share.

#### Acceptance Criteria

1.1 WHEN the App receives `POST /reports` with a valid `date` and a non-empty string `report`, THEN the App SHALL respond 201 with `{ date, report, tasks, extraWork, message }`.

1.2 WHEN the App receives `POST /reports` with an invalid or missing `date`, THEN the App SHALL respond 400 with `{ "error": "date must be a real date in the form YYYY-MM-DD" }` before validating any other field.

1.3 WHEN the App receives `POST /reports` with a `report` that is missing, not a string, empty, or only spaces, THEN the App SHALL respond 400 with `{ "error": "report must be a non-empty string" }`.

1.4 WHEN the App successfully saves an evening report and a report already exists for that date, THEN the App SHALL overwrite the existing file and respond 201.

1.5 WHEN the App processes `POST /reports` and no morning plan exists for that date, THEN the App SHALL skip the Evening Check call, set `tasks` to `[]` and `extraWork` to `[]`, and still run the Evening Short Report call. Only the "no plan saved for this date" error means there is no plan; any other error while loading the plan SHALL give status 500.

1.6 WHEN the App processes `POST /reports` and a morning plan exists, THEN the App SHALL run the Evening Check call and then the Evening Short Report call, one after the other, because the local AI handles one request at a time.

1.7 WHEN either AI call fails or returns an invalid response, THEN the App SHALL respond 502 with `{ "error": "The AI could not create the report. Check that Ollama is running and try again." }` and SHALL NOT overwrite any previously saved report for that date.

1.8 WHEN the App receives a valid Evening Check response, THEN the App SHALL use the task text from the saved morning plan rather than the text the AI returns.

1.9 THE App SHALL build `message` using normal code according to `docs/report-template.md`; `message` SHALL be built only from the date and the Evening Short Report answer, never from the task statuses or `extraWork`.

1.10 WHEN `report` has more than 8,000 characters, THEN the App SHALL respond 400 with `{ "error": "report must be 8,000 characters or fewer" }` without calling the AI. The local AI can read only about 4,000 tokens at once, and a longer report takes too long.

### Requirement 2: GET /reports/:date — retrieve a saved report

**User Story:** As the user, I want to load a previously created evening report by date so that I can view or copy the short report again.

#### Acceptance Criteria

2.1 WHEN the App receives `GET /reports/:date` with a valid date that has a saved report, THEN the App SHALL respond 200 with the saved report object.

2.2 WHEN the App receives `GET /reports/:date` with a valid date that has no saved report, THEN the App SHALL respond 404 with `{ "error": "no report saved for this date" }`.

2.3 WHEN the App receives `GET /reports/:date` with an invalid date, THEN the App SHALL respond 400 with `{ "error": "date must be a real date in the form YYYY-MM-DD" }`.

### Requirement 3: AI functions

**User Story:** As the developer, I want two AI functions that follow the tested prompts in `docs/ai-prompts.md` exactly so that the results are reliable and the model can be swapped later.

#### Acceptance Criteria

3.1 WHEN `checkEveningTasks` is called with a plan and a long report, THEN the App SHALL send the Evening Check prompt and schema from `docs/ai-prompts.md` to Ollama, with `minItems` and `maxItems` of `tasks` set to the number of planned tasks.

3.2 WHEN `createEveningReport` is called with a long report, THEN the App SHALL send the Evening Short Report prompt and schema from `docs/ai-prompts.md` to Ollama.

3.3 WHEN a valid Evening Check response is received, THEN it SHALL be considered valid only if `tasks` contains exactly one entry per planned task each entry has a `status` that is `completed`, `in progress`, or `not mentioned`, and `extraWork` is an array of strings.

3.4 WHEN a valid Evening Short Report response is received, THEN it SHALL be considered valid only if `topic` is a non-empty string, `sections` has exactly two entries each with a non-empty `heading` and at least one fact, every fact is a non-empty string, and `takeaways` is an array of strings.

3.5 THE App SHALL use a shared internal Ollama helper that takes the time limit as a parameter: 120 seconds for the morning message and 240 seconds for each evening call. `createMorningPlan` SHALL continue to work unchanged.

### Requirement 4: src/reports.ts — save, load and build message

**User Story:** As the developer, I want all report file I/O and message assembly in one module so that the routes stay short and the formatting rules are tested in isolation.

#### Acceptance Criteria

4.1 THE App SHALL save each evening report to `data/<date>-report.json` and load it from the same path.

4.2 WHEN loading a report for a date that has no saved file, THEN the App SHALL throw `"no report saved for this date"`.

4.3 THE App SHALL format `message` by: prefixing `EOD Status Update: <readable date>\n\n`, then `<topic>\n\n`, then each section as `<Heading>: <Facts>.\n\n`, then `Key Takeaways: <lesson1>; <lesson2>; <lastLesson>.` only when takeaways are non-empty. Full stops at the end of a fact or lesson SHALL be stripped before joining. The topic, each heading, the first fact of each section and the first lesson SHALL start with a capital letter. The message SHALL NOT end with an empty line.

4.4 WHEN joining facts, THE App SHALL write one fact as `A.`, two as `A and b.`, and three or more as `A, b, and c.`

4.5 WHEN joining takeaways, THE App SHALL join with `; ` and append `.`, and SHALL omit the Key Takeaways line entirely when the list is empty.

### Requirement 5: Evening tab on the page

**User Story:** As the user, I want a full Evening tab on the page so that I can paste my long report, see the short version to share, and check how each planned task went, all without leaving the app.

#### Acceptance Criteria

5.1 THE page SHALL show a "End-of-day report" textarea and a "Create report" button on the left, and a "Report to share" editable bubble with a "Copy report" button on the right.

5.2 WHILE a report is being created, THE page SHALL disable the "Create report" button and the date picker, show typing dots in the bubble, and display "Please wait. This usually takes 2 to 3 minutes." WHILE either tab waits for the AI, THE page SHALL keep both create buttons and the date picker disabled.

5.3 WHEN a report is successfully created, THE page SHALL populate the "Report to share" bubble with `message` and show a "How your plan went" section below both panes, marked "Only you can see this", with each planned task and its status, then any extra work. THE page SHALL hide this section until the date has a report.

5.4 WHEN a report has an empty `tasks` list, THE page SHALL show "There was no plan to compare with this report." in the "How your plan went" section.

5.5 WHEN the date changes, THE page SHALL load the saved plan and the saved report for the new date, whichever tab is open. It SHALL fill the textarea, the bubble and the "How your plan went" section, or clear them on 404. It SHALL ignore a response for a date that is no longer shown.

5.6 WHEN the user changes the date while either tab has unsaved text, THE page SHALL ask once, with the existing dialog. "Keep my text" SHALL keep the text only in a tab that has unsaved text and load the other tab normally.

5.7 THE page SHALL show "Copied" after a successful clipboard copy and handle the same error states as the Morning tab (network error, AI error, invalid date). An error SHALL never remove the long report the user typed.
