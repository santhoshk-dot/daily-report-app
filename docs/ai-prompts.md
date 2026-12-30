# Tested AI instructions

These were tested with `qwen3.5:4b` in Ollama on 30 December 2026, using made-up tasks.

## Morning plan

System message:

```
Rewrite the user's rough work plan in clear, simple, correct English.
Return two things:
- tasks: one short sentence per task, in the same order, starting with a capital verb, such as "Fix the login page."
- message: one short paragraph for a team chat. It starts with "Today, I will" and covers every task in the same order.
Fix grammar and spelling. Write names like API and README correctly. Never add, merge or drop a task, and never invent details.
```

The user message is the rough plan. Schema:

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
You compare a morning plan with an end-of-day report. For every planned task, choose a status using only the report: 'completed' if the report says it is finished, 'in progress' if it was started but not finished, 'not mentioned' if the report says nothing about it. Put work that is in the report but not in the plan in extraWork. Then write a brief summary of at most two sentences in simple, correct English. Never invent work.
```

The user message is `PLAN:` with the numbered tasks, then `REPORT:` with the full report. Schema:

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
    "extraWork": { "type": "array", "items": { "type": "string" } },
    "summary": { "type": "string" }
  },
  "required": ["tasks", "extraWork", "summary"]
}
```

The layout of the final short report will be added when the user shares their template.
