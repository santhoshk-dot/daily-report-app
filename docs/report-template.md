# Evening report template

The user shares this short report with their team.

## Layout

```
EOD Status Update: <date, such as 29 December 2026>

<topic>

<heading 1>: <facts>.

<heading 2>: <facts>.

Pending: <planned tasks that are not completed>.

Key Takeaways: <lessons>.
```

- The app writes the date, the labels, the commas and the full stops. The AI only returns the topic, headings, facts and lessons.
- Join facts with commas, with "and" before the last one. Join lessons with semicolons. Start each line with a capital letter.
- The two headings change with the work of the day.
- Take **Pending** from the task statuses after the user has checked them. List "in progress" and "not mentioned" tasks, each with its status. Leave the line out when every planned task is completed.
- Leave **Key Takeaways** out when there are no lessons.

## Example from the user

```
EOD Status Update: 29 December 2026

Kiro IDE Learning

Features & Tests: Finished all labs in the 4-day guide two days early—built delete task and change task title from Specs, fixed a broken-URL bug (now returns 400), and reached 50 passing tests (up from 22).

Automation & Fixes: Added 3 hooks (type checks, secret/missing-test checks, dangerous-command blocks), a Spec-prompt skill, a read-only code reviewer agent, and live docs (MCP); ran parallel review/README sessions and fixed hook trigger/format issues.

Key Takeaways: Hooks enforce what steering only guides; passing tests and AI reviews still need verification; checkpoints undo recent edits while Git handles permanent saves.
```

The user's example has no Pending line, because nothing was left unfinished that day.
