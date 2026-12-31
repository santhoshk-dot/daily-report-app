# Tech Stack

- **Node.js 22** and **TypeScript** in strict mode, run with **tsx**
- **Express 5** for the API. It also serves the web page.
- **Vitest** and **supertest** for tests
- **Prettier** for formatting. The `format-on-save` hook runs it on each `.ts` file in `src/` that Kiro saves.
- One plain HTML page with CSS and JavaScript. No front-end framework.
- One JSON file per date for the plan and one for the report in `data/`, such as `data/2026-12-30.json` and `data/2026-12-30-report.json`. No database.

Do not add packages unless the user agrees.

## AI model

- The app uses **Ollama**, a free AI program on the user's computer, at `http://127.0.0.1:11434`. The model is `qwen3.5:4b`.
- Call `POST /api/chat` with the built-in `fetch`. Send `stream: false`, `think: false`, `options: { "temperature": 0 }` and a JSON schema in `format`.
- Use the tested instructions and schemas in `docs/ai-prompts.md`.
- Each answer can take 15 to 60 seconds, and the evening report needs two answers. Show a "please wait" message on the page and stop waiting after 120 seconds for the morning message and 240 seconds for each evening answer.
- Check that the answer is valid before using it. If Ollama is not running or the answer is not valid, return 502 with a clear message.
- Keep all AI calls in one file, so the model can be changed later.
- Automated tests must use a fake AI, never the real one.

## Commands

```bash
npm start           # run the app at http://localhost:3000
npm test            # run all tests once
npm run typecheck   # check the types
npm run format      # format all TypeScript files
```
