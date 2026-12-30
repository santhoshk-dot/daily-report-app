# Conventions

- Use clear, descriptive names. No single-letter variables.
- Every function must handle invalid input with a clear error message.
- Every new function and route needs tests for success and failure. Failure tests must check the exact error.
- Treat plans, reports and AI answers as plain text. Show them with `textContent` or a form field, never as HTML.
- Accept only real dates in the form `YYYY-MM-DD` before using a date in a file name.
- Never write plan or report text to the logs.
