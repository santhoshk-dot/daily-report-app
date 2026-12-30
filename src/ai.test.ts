import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync } from "fs";
import path from "path";
import { createMorningPlan, isValidMorningPlanResponse, numberPlanLines } from "./ai";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeOllamaResponse(content: unknown): Response {
  const body = JSON.stringify({ message: { content: JSON.stringify(content) } });
  return new Response(body, { status: 200, headers: { "Content-Type": "application/json" } });
}

function makeOllamaResponseRaw(body: string, status = 200): Response {
  return new Response(body, { status, headers: { "Content-Type": "application/json" } });
}

const VALID_AI_ANSWER = {
  tasks: ["Fix the login bug.", "Review the PR."],
  message: "Today, I will fix the login bug and review the PR.",
};

// ---------------------------------------------------------------------------
// isValidMorningPlanResponse
// ---------------------------------------------------------------------------

describe("isValidMorningPlanResponse", () => {
  it("returns true for a valid response", () => {
    expect(isValidMorningPlanResponse(VALID_AI_ANSWER)).toBe(true);
  });

  it("returns true when tasks has one non-empty string", () => {
    expect(
      isValidMorningPlanResponse({ tasks: ["Do something."], message: "Today, I will do something." })
    ).toBe(true);
  });

  it("returns false when value is null", () => {
    expect(isValidMorningPlanResponse(null)).toBe(false);
  });

  it("returns false when value is not an object", () => {
    expect(isValidMorningPlanResponse("string")).toBe(false);
    expect(isValidMorningPlanResponse(42)).toBe(false);
  });

  it("returns false when tasks is missing", () => {
    expect(isValidMorningPlanResponse({ message: "Today, I will do something." })).toBe(false);
  });

  it("returns false when tasks is not an array", () => {
    expect(isValidMorningPlanResponse({ tasks: "Fix it.", message: "Today, I will fix it." })).toBe(false);
  });

  it("returns false when tasks is an empty array", () => {
    expect(isValidMorningPlanResponse({ tasks: [], message: "Today, I will do something." })).toBe(false);
  });

  it("returns false when tasks contains only empty strings", () => {
    expect(isValidMorningPlanResponse({ tasks: ["", "   "], message: "Today, I will do something." })).toBe(false);
  });

  it("returns false when message is missing", () => {
    expect(isValidMorningPlanResponse({ tasks: ["Fix it."] })).toBe(false);
  });

  it("returns false when message does not start with \"Today, I will\"", () => {
    expect(
      isValidMorningPlanResponse({ tasks: ["Fix it."], message: "I will fix the bug today." })
    ).toBe(false);
  });

  it("returns false when message is not a string", () => {
    expect(isValidMorningPlanResponse({ tasks: ["Fix it."], message: 42 })).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// numberPlanLines
// ---------------------------------------------------------------------------

describe("numberPlanLines", () => {
  it("numbers every line and skips empty ones", () => {
    expect(numberPlanLines("fix login bug\r\n\n  review the pr  \n")).toBe("1. fix login bug\n2. review the pr");
  });

  it("gives each sentence on one line its own number", () => {
    expect(numberPlanLines("Fix login bug. Continue the shop website.")).toBe(
      "1. Fix login bug.\n2. Continue the shop website."
    );
  });

  it("does not split file names, version numbers or short forms", () => {
    expect(numberPlanLines("update README.md for v1.2, e.g. the setup part")).toBe(
      "1. update README.md for v1.2, e.g. the setup part"
    );
  });

  it("replaces the user's own numbers and bullets", () => {
    expect(numberPlanLines("1. fix login bug\n2) review the pr\n- call the client\n• update docs")).toBe(
      "1. fix login bug\n2. review the pr\n3. call the client\n4. update docs"
    );
  });
});

// ---------------------------------------------------------------------------
// createMorningPlan
// ---------------------------------------------------------------------------

describe("createMorningPlan", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("returns tasks and message on a valid Ollama response", async () => {
    vi.mocked(fetch).mockResolvedValue(makeOllamaResponse(VALID_AI_ANSWER));

    const result = await createMorningPlan("fix login bug and review pr");

    expect(result.tasks).toEqual(VALID_AI_ANSWER.tasks);
    expect(result.message).toBe(VALID_AI_ANSWER.message);
  });

  it("sends the correct request body to Ollama", async () => {
    vi.mocked(fetch).mockResolvedValue(makeOllamaResponse(VALID_AI_ANSWER));

    await createMorningPlan("fix login bug\nreview the pr");

    expect(fetch).toHaveBeenCalledOnce();
    const [url, init] = vi.mocked(fetch).mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://127.0.0.1:11434/api/chat");

    const body = JSON.parse(init.body as string);
    expect(body.stream).toBe(false);
    expect(body.think).toBe(false);
    expect(body.options).toEqual({ temperature: 0 });
    expect(body.format).toBeDefined();
    expect(body.messages[0].role).toBe("system");
    expect(body.messages[1].role).toBe("user");
    expect(body.messages[1].content).toBe("1. fix login bug\n2. review the pr");
  });

  it("sends the tested instructions and schema from docs/ai-prompts.md", async () => {
    vi.mocked(fetch).mockResolvedValue(makeOllamaResponse(VALID_AI_ANSWER));
    const promptFile = readFileSync(path.join(__dirname, "..", "docs", "ai-prompts.md"), "utf-8").replace(/\r\n/g, "\n");
    const morningSection = promptFile.split("## Morning plan")[1].split("\n## ")[0];
    const testedInstructions = morningSection.match(/```\n([\s\S]*?)\n```/)?.[1];
    const testedSchema = morningSection.match(/```json\n([\s\S]*?)```/)?.[1];

    await createMorningPlan("fix login bug");

    const [, init] = vi.mocked(fetch).mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string);
    expect(testedInstructions).toBeTruthy();
    expect(body.messages[0].content).toBe(testedInstructions);
    expect(body.format).toEqual(JSON.parse(testedSchema ?? ""));
  });

  it("throws when Ollama returns a non-ok status", async () => {
    vi.mocked(fetch).mockResolvedValue(makeOllamaResponseRaw('{"error":"model not found"}', 404));

    await expect(createMorningPlan("fix login bug")).rejects.toThrow(
      "Ollama returned error status 404"
    );
  });

  it("throws when the response body is not valid JSON", async () => {
    vi.mocked(fetch).mockResolvedValue(new Response("not-json", { status: 200 }));

    await expect(createMorningPlan("fix login bug")).rejects.toThrow(
      "Ollama returned a response that is not valid JSON"
    );
  });

  it("throws when message.content is not valid JSON", async () => {
    const body = JSON.stringify({ message: { content: "not-json" } });
    vi.mocked(fetch).mockResolvedValue(new Response(body, { status: 200 }));

    await expect(createMorningPlan("fix login bug")).rejects.toThrow(
      "Ollama message.content is not valid JSON"
    );
  });

  it("throws when message.content is missing", async () => {
    const body = JSON.stringify({ message: {} });
    vi.mocked(fetch).mockResolvedValue(new Response(body, { status: 200 }));

    await expect(createMorningPlan("fix login bug")).rejects.toThrow(
      "Ollama response is missing message.content"
    );
  });

  it("throws when the parsed response does not pass validation (empty tasks)", async () => {
    vi.mocked(fetch).mockResolvedValue(
      makeOllamaResponse({ tasks: [], message: "Today, I will do something." })
    );

    await expect(createMorningPlan("fix login bug")).rejects.toThrow(
      "Ollama response does not contain a valid morning plan"
    );
  });

  it("throws when the parsed response does not pass validation (bad message prefix)", async () => {
    vi.mocked(fetch).mockResolvedValue(
      makeOllamaResponse({ tasks: ["Fix it."], message: "I will fix it." })
    );

    await expect(createMorningPlan("fix login bug")).rejects.toThrow(
      "Ollama response does not contain a valid morning plan"
    );
  });

  it("throws when fetch rejects (network error)", async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError("Failed to fetch"));

    await expect(createMorningPlan("fix login bug")).rejects.toThrow(
      "Ollama is not reachable: Failed to fetch"
    );
  });

  it("stops waiting after exactly 120 seconds", async () => {
    vi.useFakeTimers();
    vi.mocked(fetch).mockImplementation((_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () =>
          reject(Object.assign(new Error("The operation was aborted"), { name: "AbortError" }))
        );
      })
    );

    let failure: Error | undefined;
    const request = createMorningPlan("fix login bug").catch((error: Error) => {
      failure = error;
    });

    await vi.advanceTimersByTimeAsync(119_999);
    expect(failure).toBeUndefined();

    await vi.advanceTimersByTimeAsync(1);
    await request;
    expect(failure?.message).toBe("Ollama request timed out after 120 seconds");
  });
});
