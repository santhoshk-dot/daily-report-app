# Project Structure

```
daily-report-app/
├── .kiro/           # steering, hooks, scripts and the code-reviewer agent
├── docs/            # tested AI instructions
├── data/            # saved plans and reports (private, not in Git)
├── public/          # the web page (one HTML file)
└── src/
    ├── server.ts    # starts the app on this computer only
    ├── app.ts       # Express setup, routes and error handlers
    ├── ai.ts        # the only file that calls Ollama
    ├── plans.ts     # the only file that reads and writes saved plans
    ├── reports.ts   # reads and writes saved reports and builds the report to share
    └── *.test.ts    # tests, next to the files they test
```

- `app.ts` exports the app without starting a server, so tests can import it.
- Routes stay short. Put saving, AI calls and business rules in their own files in `src/`.
- Tests must not read or write the real `data/` folder. Use a temporary folder.
