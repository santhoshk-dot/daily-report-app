---
inclusion: fileMatch
fileMatchPattern: "src/**/*.ts"
---

# API Standards

- Return errors as JSON in the form `{ "error": "message" }`.
- Use 400 for invalid input, 404 for a missing date, 201 for something created, and 502 when the AI fails.
- Never show stack traces or internal error details.
- Every endpoint needs tests for success and for each error status it returns.
