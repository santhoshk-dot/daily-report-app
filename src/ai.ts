const OLLAMA_URL = "http://127.0.0.1:11434/api/chat";
const MODEL = "qwen3.5:4b";

// ---------------------------------------------------------------------------
// Shared low-level helper (private)
// ---------------------------------------------------------------------------

async function ollamaRequest(
  messages: Array<{ role: string; content: string }>,
  format: unknown,
  timeoutMs: number,
): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    let response: Response;
    try {
      response = await fetch(OLLAMA_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: MODEL,
          stream: false,
          think: false,
          options: { temperature: 0 },
          format,
          messages,
        }),
        signal: controller.signal,
      });
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        throw new Error(`Ollama request timed out after ${timeoutMs / 1000} seconds`);
      }
      throw new Error(`Ollama is not reachable: ${(err as Error).message}`);
    }

    if (!response.ok) {
      throw new Error(`Ollama returned error status ${response.status}`);
    }

    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new Error("Ollama returned a response that is not valid JSON");
    }

    const ollamaBody = body as { message?: { content?: unknown } };
    const content = ollamaBody?.message?.content;
    if (typeof content !== "string") {
      throw new Error("Ollama response is missing message.content");
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(content);
    } catch {
      throw new Error("Ollama message.content is not valid JSON");
    }

    return parsed;
  } finally {
    clearTimeout(timer);
  }
}

// ---------------------------------------------------------------------------
// Morning plan
// ---------------------------------------------------------------------------

const MORNING_SYSTEM_MESSAGE = [
  "Rewrite the user's rough work plan in clear, simple, correct English. The plan comes as numbered lines.",
  "Return two things:",
  '- tasks: go through the lines in order. Write one short sentence for every line, starting with a capital verb, such as "Fix the login page." If one line has several different tasks, write one sentence for each. Never skip a line, even a general one such as "Continue the website."',
  '- message: one short paragraph for a team chat. It starts with "Today, I will" and covers every task in the same order.',
  `Fix grammar and spelling. Write names like API and README correctly. Keep the user's own verbs, so "set up" stays "set up". Never add, merge or drop a task, and never invent details.`,
].join("\n");

const MORNING_RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    tasks: { type: "array", items: { type: "string" } },
    message: { type: "string" },
  },
  required: ["tasks", "message"],
};

export interface MorningPlanResponse {
  tasks: string[];
  message: string;
}

export function isValidMorningPlanResponse(value: unknown): value is MorningPlanResponse {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;

  if (!Array.isArray(candidate.tasks)) return false;
  const hasNonEmptyTask = candidate.tasks.some(
    (task) => typeof task === "string" && task.trim().length > 0,
  );
  if (!hasNonEmptyTask) return false;

  if (typeof candidate.message !== "string") return false;
  if (!candidate.message.startsWith("Today, I will")) return false;

  return true;
}

const LIST_MARK = /^\s*(?:[-*•–]|\d+[.)])\s+/;
// The end of a sentence, but not a short form such as "e.g."
const SENTENCE_END = /(?<=[.!?])(?<!\b[a-z]\.)\s+/i;

// The AI can drop a task from plain text. Numbered lines help it cover them all.
export function numberPlanLines(rawPlan: string): string {
  return rawPlan
    .split("\n")
    .flatMap((line) => line.replace(LIST_MARK, "").split(SENTENCE_END))
    .map((line) => line.trim())
    .filter((line) => line !== "")
    .map((line, index) => `${index + 1}. ${line}`)
    .join("\n");
}

export async function createMorningPlan(rawPlan: string): Promise<MorningPlanResponse> {
  const parsed = await ollamaRequest(
    [
      { role: "system", content: MORNING_SYSTEM_MESSAGE },
      { role: "user", content: numberPlanLines(rawPlan) },
    ],
    MORNING_RESPONSE_SCHEMA,
    120_000,
  );

  if (!isValidMorningPlanResponse(parsed)) {
    throw new Error(
      "Ollama response does not contain a valid morning plan: " +
        'tasks must have at least one non-empty string and message must start with "Today, I will"',
    );
  }

  return parsed;
}

// ---------------------------------------------------------------------------
// Evening check
// ---------------------------------------------------------------------------

const EVENING_CHECK_SYSTEM_MESSAGE =
  "You compare a morning plan with an end-of-day report. For every planned task, choose a status using only the report: 'completed' if the report says it is finished, 'in progress' if it was started but not finished, 'not mentioned' if the report says nothing about it. Put work that is in the report but not in the plan in extraWork. Never invent work.";

export interface EveningCheckResponse {
  tasks: Array<{
    task: string;
    evidence: string;
    status: "completed" | "in progress" | "not mentioned";
  }>;
  extraWork: string[];
}

export function isValidEveningCheckResponse(
  value: unknown,
  expectedTaskCount: number,
): value is EveningCheckResponse {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;

  if (!Array.isArray(candidate.tasks)) return false;
  if (candidate.tasks.length !== expectedTaskCount) return false;

  const validStatuses = new Set(["completed", "in progress", "not mentioned"]);
  for (const entry of candidate.tasks) {
    if (typeof entry !== "object" || entry === null) return false;
    const item = entry as Record<string, unknown>;
    if (!validStatuses.has(item.status as string)) return false;
  }

  if (!Array.isArray(candidate.extraWork)) return false;
  for (const item of candidate.extraWork) {
    if (typeof item !== "string") return false;
  }

  return true;
}

export async function checkEveningTasks(
  planTasks: string[],
  report: string,
): Promise<EveningCheckResponse> {
  const numberedTasks = planTasks.map((task, index) => `${index + 1}. ${task}`).join("\n");
  const userMessage = `PLAN:\n${numberedTasks}\n\nREPORT:\n${report}`;

  const schema = {
    type: "object",
    properties: {
      tasks: {
        type: "array",
        minItems: planTasks.length,
        maxItems: planTasks.length,
        items: {
          type: "object",
          properties: {
            task: { type: "string" },
            evidence: { type: "string" },
            status: {
              type: "string",
              enum: ["completed", "in progress", "not mentioned"],
            },
          },
          required: ["task", "evidence", "status"],
        },
      },
      extraWork: { type: "array", items: { type: "string" } },
    },
    required: ["tasks", "extraWork"],
  };

  const parsed = await ollamaRequest(
    [
      { role: "system", content: EVENING_CHECK_SYSTEM_MESSAGE },
      { role: "user", content: userMessage },
    ],
    schema,
    240_000,
  );

  if (!isValidEveningCheckResponse(parsed, planTasks.length)) {
    throw new Error("Ollama response does not contain a valid evening check response");
  }

  return parsed;
}

// ---------------------------------------------------------------------------
// Evening short report
// ---------------------------------------------------------------------------

const EVENING_SHORT_REPORT_SYSTEM_MESSAGE = [
  "Turn a long end-of-day work report into short facts in clear, simple, correct English.",
  "Return:",
  "- topic: the project or subject of the day, two to five words.",
  "- sections: exactly two groups of work. Each has a heading of two or three words that fits its facts, and one to five facts.",
  '- takeaways: only lessons the report itself lists as learned, such as under "What I learned". One takeaway for each lesson, at most three, each 4 to 12 words. Never turn work, progress or results into a lesson. Return an empty list if the report lists no lessons.',
  "Rules for facts:",
  "- Go through the report line by line. Every piece of work must appear once, in one section only. This includes unplanned work, and work that is started, blocked or waiting. If there are more than ten, combine related work into one fact.",
  '- Each fact is 4 to 14 words and starts with a past-tense verb. No full stop at the end. Do not use "I" or "we".',
  "- The main results and numbers in the report's summary come first and must never be dropped, such as test counts, before and after values, and early or late dates.",
  '- Keep every other number too, such as "wrote 3 of 8 tests".',
  '- Keep the same meaning. If the report says "agreed", "started" or "waiting", do not write "finished".',
  "- Leave out plans for tomorrow. Never invent anything.",
  "Example of the style only. Never copy its facts:",
  "heading: Features & Tests",
  'facts: ["finished all labs in the 4-day guide two days early", "fixed a broken-URL bug (now returns 400)", "reached 50 passing tests (up from 22)"]',
  'takeaways: ["hooks enforce what steering only guides", "AI reviews still need checking"]',
].join("\n");

const EVENING_SHORT_REPORT_SCHEMA = {
  type: "object",
  properties: {
    topic: { type: "string" },
    sections: {
      type: "array",
      minItems: 2,
      maxItems: 2,
      items: {
        type: "object",
        properties: {
          heading: { type: "string" },
          facts: {
            type: "array",
            minItems: 1,
            maxItems: 5,
            items: { type: "string" },
          },
        },
        required: ["heading", "facts"],
      },
    },
    takeaways: { type: "array", maxItems: 3, items: { type: "string" } },
  },
  required: ["topic", "sections", "takeaways"],
};

export interface EveningShortReportResponse {
  topic: string;
  sections: Array<{ heading: string; facts: string[] }>;
  takeaways: string[];
}

export function isValidEveningShortReportResponse(
  value: unknown,
): value is EveningShortReportResponse {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;

  if (typeof candidate.topic !== "string" || candidate.topic.trim().length === 0) return false;

  if (!Array.isArray(candidate.sections) || candidate.sections.length !== 2) return false;
  for (const section of candidate.sections) {
    if (typeof section !== "object" || section === null) return false;
    const sec = section as Record<string, unknown>;
    if (typeof sec.heading !== "string" || sec.heading.trim().length === 0) return false;
    if (!Array.isArray(sec.facts) || sec.facts.length === 0) return false;
    for (const fact of sec.facts) {
      if (typeof fact !== "string" || fact.trim().length === 0) return false;
    }
  }

  if (!Array.isArray(candidate.takeaways)) return false;
  for (const lesson of candidate.takeaways) {
    if (typeof lesson !== "string") return false;
  }

  return true;
}

export async function createEveningReport(report: string): Promise<EveningShortReportResponse> {
  const parsed = await ollamaRequest(
    [
      { role: "system", content: EVENING_SHORT_REPORT_SYSTEM_MESSAGE },
      { role: "user", content: report },
    ],
    EVENING_SHORT_REPORT_SCHEMA,
    240_000,
  );

  if (!isValidEveningShortReportResponse(parsed)) {
    throw new Error("Ollama response does not contain a valid evening report response");
  }

  return parsed;
}
