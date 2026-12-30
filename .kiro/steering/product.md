# Product

**Daily Report App** is a small web page for one person, used on their own computer. It helps them write two messages for their team each day.

## Morning plan

- The user types a rough plan for a date.
- The app returns one short paragraph in good English that starts with "Today, I will".
- The app saves the plan and its list of tasks for that date.

## Evening report

- The user pastes the long end-of-day report for the same date. It usually comes from an AI assistant.
- The app compares the report with that morning's plan and gives every planned task one status:
  - **completed**: the report says it is finished.
  - **in progress**: the report says it was started but is not finished.
  - **not mentioned**: the report says nothing about it.
- The app lists extra work that is in the report but was not planned.
- The status of each planned task and the extra work appear on the page for the user only. They are never part of the report to share.
- The app also writes a short report in good English, in the layout from `docs/report-template.md`, ready to copy and share.

## Rules

- Never invent work, results or numbers. Use only what the user wrote.
- "Not mentioned" does not mean "not done". Show it to the user, so they can add it to their long report and create the short one again.
- The user can edit every message before copying it. The app never sends anything itself.

## Not in this project

Accounts, sign-in, sending to WhatsApp or email, and use by more than one person.
