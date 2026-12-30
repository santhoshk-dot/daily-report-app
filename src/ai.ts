const OLLAMA_URL = "http://127.0.0.1:11434/api/chat";
const MODEL = "qwen3.5:4b";
const TIMEOUT_MS = 120_000;

const SYSTEM_MESSAGE = [
  "Rewrite the user's rough work plan in clear, simple, correct English. The plan comes as numbered lines.",
  "Return two things:",
  '- tasks: go through the lines in order. Write one short sentence for every line, starting with a capital verb, such as "Fix the login page." If one line has several different tasks, write one sentence for each. Never skip a line, even a general one such as "Continue the website."',
  '- message: one short paragraph for a team chat. It starts with "Today, I will" and covers every task in the same order.',
  `Fix grammar and spelling. Write names like API and README correctly. Keep the user's own verbs, so "set up" stays "set up". Never add, merge or drop a task, and never invent details.`,
].join("\n");

const RESPONSE_SCHEMA = {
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
    (task) => typeof task === "string" && task.trim().length > 0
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
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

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
          format: RESPONSE_SCHEMA,
          messages: [
            { role: "system", content: SYSTEM_MESSAGE },
            { role: "user", content: numberPlanLines(rawPlan) },
          ],
        }),
        signal: controller.signal,
      });
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        throw new Error("Ollama request timed out after 120 seconds");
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

    if (!isValidMorningPlanResponse(parsed)) {
      throw new Error(
        "Ollama response does not contain a valid morning plan: " +
          "tasks must have at least one non-empty string and message must start with \"Today, I will\""
      );
    }

    return parsed;
  } finally {
    clearTimeout(timer);
  }
}
