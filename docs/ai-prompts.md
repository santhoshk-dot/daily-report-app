# Tested AI instructions

These were tested with `qwen3.5:4b` in Ollama on 30 December 2026, using made-up tasks.

## Morning plan

System message:

```
Rewrite the user's rough work plan in clear, simple, correct English. The plan comes as numbered lines.
Return two things:
- tasks: go through the lines in order. Write one short sentence for every line, starting with a capital verb, such as "Fix the login page." If one line has several different tasks, write one sentence for each. Never skip a line, even a general one such as "Continue the website."
- message: one short paragraph for a team chat. It starts with "Today, I will" and covers every task in the same order.
Fix grammar and spelling. Write names like API and README correctly. Keep the user's own verbs, so "set up" stays "set up". Never add, merge or drop a task, and never invent details.
```

The user message is the rough plan with every line or sentence numbered, such as `1. fix login bug`. Without the numbers, the AI sometimes dropped a task. Schema:

```json
{
  "type": "object",
  "properties": {
    "tasks": { "type": "array", "items": { "type": "string" } },
    "message": { "type": "string" }
  },
  "required": ["tasks", "message"]
}
```

## Evening check

System message:

```
You compare a morning plan with an end-of-day report. For every planned task, choose a status using only the report: 'completed' if the report says it is finished, 'in progress' if it was started but not finished, 'not mentioned' if the report says nothing about it. Put work that is in the report but not in the plan in extraWork. Never invent work.
```

The user message is `PLAN:` with the numbered tasks, one per line, then an empty line and `REPORT:` with the full report, starting on the next line. Before sending the schema, set `minItems` and `maxItems` of `tasks` to the number of planned tasks, so the AI returns one status for each task in the same order. Schema:

```json
{
  "type": "object",
  "properties": {
    "tasks": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "task": { "type": "string" },
          "evidence": { "type": "string" },
          "status": { "type": "string", "enum": ["completed", "in progress", "not mentioned"] }
        },
        "required": ["task", "evidence", "status"]
      }
    },
    "extraWork": { "type": "array", "items": { "type": "string" } }
  },
  "required": ["tasks", "extraWork"]
}
```

## Evening short report

This is a second, separate AI call. It uses only the report, not the task statuses.

System message:

```
Turn a long end-of-day work report into short facts in clear, simple, correct English.
Return:
- topic: the project or subject of the day, two to five words.
- sections: exactly two groups of work. Each has a heading of two or three words that fits its facts, and one to five facts.
- takeaways: only lessons the report itself lists as learned, such as under "What I learned". One takeaway for each lesson, at most three, each 4 to 12 words. Never turn work, progress or results into a lesson. Return an empty list if the report lists no lessons.
Rules for facts:
- Go through the report line by line. Every piece of work must appear once, in one section only. This includes unplanned work, and work that is started, blocked or waiting. If there are more than ten, combine related work into one fact.
- Each fact is 4 to 14 words and starts with a past-tense verb. No full stop at the end. Do not use "I" or "we".
- The main results and numbers in the report's summary come first and must never be dropped, such as test counts, before and after values, and early or late dates.
- Keep every other number too, such as "wrote 3 of 8 tests".
- Keep the same meaning. If the report says "agreed", "started" or "waiting", do not write "finished".
- Leave out plans for tomorrow. Never invent anything.
Example of the style only. Never copy its facts:
heading: Features & Tests
facts: ["finished all labs in the 4-day guide two days early", "fixed a broken-URL bug (now returns 400)", "reached 50 passing tests (up from 22)"]
takeaways: ["hooks enforce what steering only guides", "AI reviews still need checking"]
```

The user message is the full report. Schema:

```json
{
  "type": "object",
  "properties": {
    "topic": { "type": "string" },
    "sections": {
      "type": "array",
      "minItems": 2,
      "maxItems": 2,
      "items": {
        "type": "object",
        "properties": {
          "heading": { "type": "string" },
          "facts": { "type": "array", "minItems": 1, "maxItems": 5, "items": { "type": "string" } }
        },
        "required": ["heading", "facts"]
      }
    },
    "takeaways": { "type": "array", "maxItems": 3, "items": { "type": "string" } }
  },
  "required": ["topic", "sections", "takeaways"]
}
```

Ask for short facts, not full sentences. In tests, full sentences lost details such as "3 of 8 tests". The app joins the facts with normal code, using the layout in `docs/report-template.md`.
