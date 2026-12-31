import { describe, it, expect, afterEach } from "vitest";
import request from "supertest";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { app, createApp } from "./app";
import { Plan } from "./plans";
import type { EveningCheckResponse, EveningShortReportResponse } from "./ai";

// ── Helpers ────────────────────────────────────────────────────────────────

let tmpDir: string;

afterEach(async () => {
  if (tmpDir) {
    await fs.rm(tmpDir, { recursive: true, force: true });
    tmpDir = "";
  }
});

function uniqueTmpDir(): string {
  tmpDir = path.join(os.tmpdir(), `app-test-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  return tmpDir;
}

const fakeAiSuccess = async (_rawPlan: string) => ({
  tasks: ["Fix the login bug", "Review the PR"],
  message: "Today, I will fix the login bug and review the PR.",
});

const fakeAiFailure = async (_rawPlan: string): Promise<{ tasks: string[]; message: string }> => {
  throw new Error("Ollama is not reachable");
};

// ── Existing tests (unchanged behaviour) ─────────────────────────────────

describe("app", () => {
  it("returns 404 for an unknown address", async () => {
    const response = await request(app).get("/unknown");
    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: "not found" });
  });

  it("returns 400 for malformed JSON", async () => {
    const response = await request(app)
      .post("/unknown")
      .set("Content-Type", "application/json")
      .send("{ broken");
    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "bad request" });
  });
});

// ── GET / ─────────────────────────────────────────────────────────────────

describe("GET /", () => {
  it("responds with 200 and serves the HTML page", async () => {
    const response = await request(app).get("/");
    expect(response.status).toBe(200);
    expect(response.headers["content-type"]).toMatch(/text\/html/);
  });
});

// ── POST /plans ───────────────────────────────────────────────────────────

describe("POST /plans", () => {
  it("returns 201 with all four fields on a valid request", async () => {
    const dataDir = uniqueTmpDir();
    const testApp = createApp({ dataDir, createPlan: fakeAiSuccess });

    const response = await request(testApp)
      .post("/plans")
      .send({ date: "2026-06-15", rawPlan: "Fix the login bug and review the PR" });

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      date: "2026-06-15",
      rawPlan: "Fix the login bug and review the PR",
      tasks: ["Fix the login bug", "Review the PR"],
      message: "Today, I will fix the login bug and review the PR.",
    });
    expect(Object.keys(response.body)).toEqual(
      expect.arrayContaining(["date", "rawPlan", "tasks", "message"]),
    );
  });

  it("overwrites an existing plan for the same date and returns 201", async () => {
    const dataDir = uniqueTmpDir();
    const testApp = createApp({ dataDir, createPlan: fakeAiSuccess });

    await request(testApp).post("/plans").send({ date: "2026-06-15", rawPlan: "First plan" });

    const response = await request(testApp)
      .post("/plans")
      .send({ date: "2026-06-15", rawPlan: "Second plan" });

    expect(response.status).toBe(201);
    expect(response.body.rawPlan).toBe("Second plan");

    const getResponse = await request(testApp).get("/plans/2026-06-15");
    expect(getResponse.body.rawPlan).toBe("Second plan");
  });

  it("returns 400 with exact error when rawPlan is missing", async () => {
    const dataDir = uniqueTmpDir();
    const testApp = createApp({ dataDir, createPlan: fakeAiSuccess });

    const response = await request(testApp).post("/plans").send({ date: "2026-06-15" });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "rawPlan must be a non-empty string" });
  });

  it("returns 400 with exact error when rawPlan is empty", async () => {
    const dataDir = uniqueTmpDir();
    const testApp = createApp({ dataDir, createPlan: fakeAiSuccess });

    const response = await request(testApp)
      .post("/plans")
      .send({ date: "2026-06-15", rawPlan: "" });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "rawPlan must be a non-empty string" });
  });

  it("returns 400 with exact error when rawPlan is whitespace-only", async () => {
    const dataDir = uniqueTmpDir();
    const testApp = createApp({ dataDir, createPlan: fakeAiSuccess });

    const response = await request(testApp)
      .post("/plans")
      .send({ date: "2026-06-15", rawPlan: "   " });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "rawPlan must be a non-empty string" });
  });

  it("returns 400 with exact error when rawPlan is not a string", async () => {
    const dataDir = uniqueTmpDir();
    const testApp = createApp({ dataDir, createPlan: fakeAiSuccess });

    const response = await request(testApp)
      .post("/plans")
      .send({ date: "2026-06-15", rawPlan: 42 });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "rawPlan must be a non-empty string" });
  });

  it("accepts a rawPlan of exactly 1,000 characters", async () => {
    const dataDir = uniqueTmpDir();
    const testApp = createApp({ dataDir, createPlan: fakeAiSuccess });
    const longPlan = "a".repeat(1000);

    const response = await request(testApp)
      .post("/plans")
      .send({ date: "2026-06-15", rawPlan: longPlan });

    expect(response.status).toBe(201);
  });

  it("returns 400 with exact error when rawPlan is 1,001 characters, AI never called, no file written", async () => {
    const dataDir = uniqueTmpDir();
    const testApp = createApp({ dataDir, createPlan: fakeAiFailure });
    const tooLong = "a".repeat(1001);

    const response = await request(testApp)
      .post("/plans")
      .send({ date: "2026-06-15", rawPlan: tooLong });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "rawPlan must be 1,000 characters or fewer" });

    const getResponse = await request(testApp).get("/plans/2026-06-15");
    expect(getResponse.status).toBe(404);
  });

  it("returns 400 with exact error when date is missing", async () => {
    const dataDir = uniqueTmpDir();
    const testApp = createApp({ dataDir, createPlan: fakeAiSuccess });

    const response = await request(testApp).post("/plans").send({ rawPlan: "Do some work" });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "date must be a real date in the form YYYY-MM-DD" });
  });

  it("returns 400 with exact error when date has wrong format", async () => {
    const dataDir = uniqueTmpDir();
    const testApp = createApp({ dataDir, createPlan: fakeAiSuccess });

    const response = await request(testApp)
      .post("/plans")
      .send({ date: "15-06-2026", rawPlan: "Do some work" });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "date must be a real date in the form YYYY-MM-DD" });
  });

  it("returns 400 with exact error when date is an impossible date", async () => {
    const dataDir = uniqueTmpDir();
    const testApp = createApp({ dataDir, createPlan: fakeAiSuccess });

    const response = await request(testApp)
      .post("/plans")
      .send({ date: "2026-02-30", rawPlan: "Do some work" });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "date must be a real date in the form YYYY-MM-DD" });
  });

  it("returns 400 with date error when both date and rawPlan are invalid", async () => {
    const dataDir = uniqueTmpDir();
    const testApp = createApp({ dataDir, createPlan: fakeAiSuccess });

    const response = await request(testApp)
      .post("/plans")
      .send({ date: "not-a-date", rawPlan: "" });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "date must be a real date in the form YYYY-MM-DD" });
  });

  it("returns 400 with date error when request has no body", async () => {
    const dataDir = uniqueTmpDir();
    const testApp = createApp({ dataDir, createPlan: fakeAiSuccess });

    const response = await request(testApp)
      .post("/plans")
      .set("Content-Type", "application/json")
      .send();

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "date must be a real date in the form YYYY-MM-DD" });
  });

  it("returns 502 with exact error when the AI fails", async () => {
    const dataDir = uniqueTmpDir();
    const testApp = createApp({ dataDir, createPlan: fakeAiFailure });

    const response = await request(testApp)
      .post("/plans")
      .send({ date: "2026-06-15", rawPlan: "Do some work" });

    expect(response.status).toBe(502);
    expect(response.body).toEqual({
      error: "The AI could not create the message. Check that Ollama is running and try again.",
    });
  });

  it("keeps the old plan when the AI fails for a date that already has one", async () => {
    const dataDir = uniqueTmpDir();
    const workingApp = createApp({ dataDir, createPlan: fakeAiSuccess });
    const failingApp = createApp({ dataDir, createPlan: fakeAiFailure });
    const saved = await request(workingApp)
      .post("/plans")
      .send({ date: "2026-06-15", rawPlan: "First plan" });

    const failed = await request(failingApp)
      .post("/plans")
      .send({ date: "2026-06-15", rawPlan: "Second plan" });
    expect(failed.status).toBe(502);

    const afterFailure = await request(failingApp).get("/plans/2026-06-15");
    expect(afterFailure.status).toBe(200);
    expect(afterFailure.body).toEqual(saved.body);
  });

  it("does not save a plan when the AI fails", async () => {
    const dataDir = uniqueTmpDir();
    const testApp = createApp({ dataDir, createPlan: fakeAiFailure });

    await request(testApp).post("/plans").send({ date: "2026-06-15", rawPlan: "Do some work" });

    const getResponse = await request(testApp).get("/plans/2026-06-15");
    expect(getResponse.status).toBe(404);
  });
});

// ── GET /plans/:date ──────────────────────────────────────────────────────

describe("GET /plans/:date", () => {
  it("returns 200 with the saved plan for a valid date", async () => {
    const dataDir = uniqueTmpDir();
    const testApp = createApp({ dataDir, createPlan: fakeAiSuccess });

    await request(testApp)
      .post("/plans")
      .send({ date: "2026-06-15", rawPlan: "Fix the login bug and review the PR" });

    const response = await request(testApp).get("/plans/2026-06-15");

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      date: "2026-06-15",
      rawPlan: "Fix the login bug and review the PR",
      tasks: ["Fix the login bug", "Review the PR"],
      message: "Today, I will fix the login bug and review the PR.",
    });
  });

  it("returns 400 with exact error when date format is wrong", async () => {
    const response = await request(app).get("/plans/15-06-2026");
    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "date must be a real date in the form YYYY-MM-DD" });
  });

  it("returns 400 with exact error when date is an impossible date", async () => {
    const response = await request(app).get("/plans/2026-02-30");
    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "date must be a real date in the form YYYY-MM-DD" });
  });

  it("returns 404 with exact error when no plan is saved for the date", async () => {
    const dataDir = uniqueTmpDir();
    await fs.mkdir(dataDir, { recursive: true });
    const testApp = createApp({ dataDir, createPlan: fakeAiSuccess });

    const response = await request(testApp).get("/plans/2026-06-15");
    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: "no plan saved for this date" });
  });
});

// ── Evening report fakes ──────────────────────────────────────────────────

const FAKE_CHECK_RESPONSE: EveningCheckResponse = {
  tasks: [
    { task: "AI task text 1", evidence: "Done.", status: "completed" },
    { task: "AI task text 2", evidence: "Started.", status: "in progress" },
  ],
  extraWork: ["Wrote documentation"],
};

const FAKE_SHORT_REPORT: EveningShortReportResponse = {
  topic: "Daily Work",
  sections: [
    { heading: "Features", facts: ["Fixed the main bug", "Reviewed the PR"] },
    { heading: "Testing", facts: ["Wrote unit tests"] },
  ],
  takeaways: ["Always test before merging"],
};

const fakeCheckSuccess = async (_planTasks: string[], _report: string) => FAKE_CHECK_RESPONSE;
const fakeCheckNeverCalled = async (
  _planTasks: string[],
  _report: string,
): Promise<EveningCheckResponse> => {
  throw new Error("checkTasks should not have been called");
};
const fakeCheckFailure = async (
  _planTasks: string[],
  _report: string,
): Promise<EveningCheckResponse> => {
  throw new Error("Ollama is not reachable");
};
const fakeCreateReportSuccess = async (_report: string) => FAKE_SHORT_REPORT;
const fakeCreateReportFailure = async (_report: string): Promise<EveningShortReportResponse> => {
  throw new Error("Ollama is not reachable");
};

async function createPlanInDir(dataDir: string, date: string): Promise<void> {
  const testApp = createApp({ dataDir, createPlan: fakeAiSuccess });
  await request(testApp).post("/plans").send({ date, rawPlan: "Fix the main bug\nReview the PR" });
}

// ── POST /reports ─────────────────────────────────────────────────────────

describe("POST /reports", () => {
  it("returns 201 with all fields when a plan exists", async () => {
    const dataDir = uniqueTmpDir();
    await createPlanInDir(dataDir, "2026-06-15");
    const testApp = createApp({
      dataDir,
      checkTasks: fakeCheckSuccess,
      createReport: fakeCreateReportSuccess,
    });

    const response = await request(testApp)
      .post("/reports")
      .send({ date: "2026-06-15", report: "Had a productive day." });

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      date: "2026-06-15",
      report: "Had a productive day.",
      extraWork: ["Wrote documentation"],
    });
    // task text comes from the plan, not from the AI response
    expect(response.body.tasks[0].task).toBe("Fix the login bug");
    expect(response.body.tasks[0].task).not.toBe("AI task text 1");
    expect(response.body.tasks[0].status).toBe("completed");
    expect(response.body.tasks[1].status).toBe("in progress");
    expect(typeof response.body.message).toBe("string");
  });

  it("returns 201 with tasks:[] and extraWork:[] when no plan exists, without calling checkTasks", async () => {
    const dataDir = uniqueTmpDir();
    await fs.mkdir(dataDir, { recursive: true });
    const testApp = createApp({
      dataDir,
      checkTasks: fakeCheckNeverCalled,
      createReport: fakeCreateReportSuccess,
    });

    const response = await request(testApp)
      .post("/reports")
      .send({ date: "2026-06-15", report: "Had a productive day." });

    expect(response.status).toBe(201);
    expect(response.body.tasks).toEqual([]);
    expect(response.body.extraWork).toEqual([]);
  });

  it("returns 500 when the plan file is damaged", async () => {
    const dataDir = uniqueTmpDir();
    await fs.mkdir(dataDir, { recursive: true });
    await fs.writeFile(path.join(dataDir, "2026-06-15.json"), "{ not valid json }", "utf-8");
    const testApp = createApp({
      dataDir,
      checkTasks: fakeCheckSuccess,
      createReport: fakeCreateReportSuccess,
    });

    const response = await request(testApp)
      .post("/reports")
      .send({ date: "2026-06-15", report: "Had a productive day." });

    expect(response.status).toBe(500);
    expect(response.body).toEqual({ error: "internal server error" });
  });

  it("sends the saved tasks and the full report to the AI, one call after the other", async () => {
    const dataDir = uniqueTmpDir();
    await createPlanInDir(dataDir, "2026-06-15");
    const savedPlan = await request(createApp({ dataDir })).get("/plans/2026-06-15");
    const calls: unknown[] = [];
    const testApp = createApp({
      dataDir,
      checkTasks: async (planTasks, report) => {
        await new Promise((resolve) => setTimeout(resolve, 20));
        calls.push(["check finished", planTasks, report]);
        return FAKE_CHECK_RESPONSE;
      },
      createReport: async (report) => {
        calls.push(["short report started", report]);
        return FAKE_SHORT_REPORT;
      },
    });

    await request(testApp)
      .post("/reports")
      .send({ date: "2026-06-15", report: "Had a productive day." });

    expect(calls).toEqual([
      ["check finished", savedPlan.body.tasks, "Had a productive day."],
      ["short report started", "Had a productive day."],
    ]);
  });

  it("returns 500, not an AI error, when the report cannot be built", async () => {
    const dataDir = uniqueTmpDir();
    const brokenShortReport = { topic: "Daily Work" } as unknown as EveningShortReportResponse;
    const testApp = createApp({ dataDir, createReport: async () => brokenShortReport });

    const response = await request(testApp)
      .post("/reports")
      .send({ date: "2026-06-15", report: "Had a productive day." });

    expect(response.status).toBe(500);
    expect(response.body).toEqual({ error: "internal server error" });
  });

  it("returns 201 with new data when overwriting an existing report", async () => {
    const dataDir = uniqueTmpDir();
    await fs.mkdir(dataDir, { recursive: true });
    const testApp = createApp({
      dataDir,
      checkTasks: fakeCheckNeverCalled,
      createReport: fakeCreateReportSuccess,
    });

    await request(testApp).post("/reports").send({ date: "2026-06-15", report: "First report." });

    const response = await request(testApp)
      .post("/reports")
      .send({ date: "2026-06-15", report: "Second report." });

    expect(response.status).toBe(201);
    expect(response.body.report).toBe("Second report.");

    const getResponse = await request(testApp).get("/reports/2026-06-15");
    expect(getResponse.status).toBe(200);
    expect(getResponse.body.report).toBe("Second report.");
  });

  it("returns 400 with exact error when date is invalid", async () => {
    const dataDir = uniqueTmpDir();
    const testApp = createApp({
      dataDir,
      checkTasks: fakeCheckSuccess,
      createReport: fakeCreateReportSuccess,
    });

    const response = await request(testApp)
      .post("/reports")
      .send({ date: "15-06-2026", report: "Had a productive day." });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "date must be a real date in the form YYYY-MM-DD" });
  });

  it("returns 400 with exact error when report field is missing", async () => {
    const dataDir = uniqueTmpDir();
    const testApp = createApp({
      dataDir,
      checkTasks: fakeCheckSuccess,
      createReport: fakeCreateReportSuccess,
    });

    const response = await request(testApp).post("/reports").send({ date: "2026-06-15" });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "report must be a non-empty string" });
  });

  it("returns 400 with exact error when report is empty", async () => {
    const dataDir = uniqueTmpDir();
    const testApp = createApp({
      dataDir,
      checkTasks: fakeCheckSuccess,
      createReport: fakeCreateReportSuccess,
    });

    const response = await request(testApp)
      .post("/reports")
      .send({ date: "2026-06-15", report: "" });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "report must be a non-empty string" });
  });

  it("returns 400 with exact error when report is whitespace-only", async () => {
    const dataDir = uniqueTmpDir();
    const testApp = createApp({
      dataDir,
      checkTasks: fakeCheckSuccess,
      createReport: fakeCreateReportSuccess,
    });

    const response = await request(testApp)
      .post("/reports")
      .send({ date: "2026-06-15", report: "   " });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "report must be a non-empty string" });
  });

  it("returns 400 with exact error when report is not a string", async () => {
    const dataDir = uniqueTmpDir();
    const testApp = createApp({
      dataDir,
      checkTasks: fakeCheckSuccess,
      createReport: fakeCreateReportSuccess,
    });

    const response = await request(testApp)
      .post("/reports")
      .send({ date: "2026-06-15", report: 42 });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "report must be a non-empty string" });
  });

  it("accepts a report of exactly 8,000 characters", async () => {
    const dataDir = uniqueTmpDir();
    await fs.mkdir(dataDir, { recursive: true });
    const testApp = createApp({
      dataDir,
      checkTasks: fakeCheckNeverCalled,
      createReport: fakeCreateReportSuccess,
    });
    const longReport = "a".repeat(8000);

    const response = await request(testApp)
      .post("/reports")
      .send({ date: "2026-06-15", report: longReport });

    expect(response.status).toBe(201);
  });

  it("returns 400 with exact error when report is 8,001 characters, AI never called", async () => {
    const dataDir = uniqueTmpDir();
    const testApp = createApp({
      dataDir,
      checkTasks: fakeCheckNeverCalled,
      createReport: fakeCreateReportFailure,
    });
    const tooLong = "a".repeat(8001);

    const response = await request(testApp)
      .post("/reports")
      .send({ date: "2026-06-15", report: tooLong });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "report must be 8,000 characters or fewer" });
  });

  it("returns date error first when both date and report are invalid", async () => {
    const dataDir = uniqueTmpDir();
    const testApp = createApp({
      dataDir,
      checkTasks: fakeCheckSuccess,
      createReport: fakeCreateReportSuccess,
    });

    const response = await request(testApp)
      .post("/reports")
      .send({ date: "not-a-date", report: "" });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "date must be a real date in the form YYYY-MM-DD" });
  });

  it("returns 502 when Evening Check AI throws, and does not save the report", async () => {
    const dataDir = uniqueTmpDir();
    await createPlanInDir(dataDir, "2026-06-15");
    const testApp = createApp({
      dataDir,
      checkTasks: fakeCheckFailure,
      createReport: fakeCreateReportSuccess,
    });

    const response = await request(testApp)
      .post("/reports")
      .send({ date: "2026-06-15", report: "Had a productive day." });

    expect(response.status).toBe(502);
    expect(response.body).toEqual({
      error: "The AI could not create the report. Check that Ollama is running and try again.",
    });

    const getResponse = await request(testApp).get("/reports/2026-06-15");
    expect(getResponse.status).toBe(404);
  });

  it("keeps prior saved report intact when Evening Check AI throws", async () => {
    const dataDir = uniqueTmpDir();
    await fs.mkdir(dataDir, { recursive: true });
    const workingApp = createApp({
      dataDir,
      checkTasks: fakeCheckNeverCalled,
      createReport: fakeCreateReportSuccess,
    });
    const saved = await request(workingApp)
      .post("/reports")
      .send({ date: "2026-06-15", report: "First report." });
    expect(saved.status).toBe(201);

    await createPlanInDir(dataDir, "2026-06-15");
    const failingApp = createApp({
      dataDir,
      checkTasks: fakeCheckFailure,
      createReport: fakeCreateReportSuccess,
    });
    const failed = await request(failingApp)
      .post("/reports")
      .send({ date: "2026-06-15", report: "Second report." });
    expect(failed.status).toBe(502);

    const afterFailure = await request(workingApp).get("/reports/2026-06-15");
    expect(afterFailure.status).toBe(200);
    expect(afterFailure.body.report).toBe("First report.");
  });

  it("keeps prior saved report intact when Evening Short Report AI throws", async () => {
    const dataDir = uniqueTmpDir();
    await createPlanInDir(dataDir, "2026-06-15");
    const workingApp = createApp({
      dataDir,
      checkTasks: fakeCheckSuccess,
      createReport: fakeCreateReportSuccess,
    });
    const saved = await request(workingApp)
      .post("/reports")
      .send({ date: "2026-06-15", report: "First report." });
    expect(saved.status).toBe(201);

    const failingApp = createApp({
      dataDir,
      checkTasks: fakeCheckSuccess,
      createReport: fakeCreateReportFailure,
    });
    const failed = await request(failingApp)
      .post("/reports")
      .send({ date: "2026-06-15", report: "Second report." });
    expect(failed.status).toBe(502);

    const afterFailure = await request(workingApp).get("/reports/2026-06-15");
    expect(afterFailure.body).toEqual(saved.body);
  });

  it("returns 502 when Evening Short Report AI throws, and does not save the report", async () => {
    const dataDir = uniqueTmpDir();
    await fs.mkdir(dataDir, { recursive: true });
    const testApp = createApp({
      dataDir,
      checkTasks: fakeCheckNeverCalled,
      createReport: fakeCreateReportFailure,
    });

    const response = await request(testApp)
      .post("/reports")
      .send({ date: "2026-06-15", report: "Had a productive day." });

    expect(response.status).toBe(502);
    expect(response.body).toEqual({
      error: "The AI could not create the report. Check that Ollama is running and try again.",
    });

    const getResponse = await request(testApp).get("/reports/2026-06-15");
    expect(getResponse.status).toBe(404);
  });

  it("message has only the short report, without task statuses or extra work", async () => {
    const dataDir = uniqueTmpDir();
    await createPlanInDir(dataDir, "2026-06-15");
    const testApp = createApp({
      dataDir,
      checkTasks: fakeCheckSuccess,
      createReport: fakeCreateReportSuccess,
    });
    const date = "2026-06-15";

    const response = await request(testApp)
      .post("/reports")
      .send({ date, report: "Had a productive day." });

    expect(response.status).toBe(201);
    expect(response.body.tasks).toHaveLength(2);
    expect(response.body.message).toBe(
      "EOD Status Update: 15 June 2026\n\n" +
        "Daily Work\n\n" +
        "Features: Fixed the main bug and Reviewed the PR.\n\n" +
        "Testing: Wrote unit tests.\n\n" +
        "Key Takeaways: Always test before merging.",
    );
  });
});

// ── GET /reports/:date ────────────────────────────────────────────────────

describe("GET /reports/:date", () => {
  it("returns 200 with the full saved report object", async () => {
    const dataDir = uniqueTmpDir();
    await fs.mkdir(dataDir, { recursive: true });
    const testApp = createApp({
      dataDir,
      checkTasks: fakeCheckNeverCalled,
      createReport: fakeCreateReportSuccess,
    });
    const date = "2026-06-15";

    const created = await request(testApp)
      .post("/reports")
      .send({ date, report: "Had a productive day." });
    expect(created.status).toBe(201);

    const response = await request(testApp).get(`/reports/${date}`);
    expect(response.status).toBe(200);
    expect(response.body).toEqual(created.body);
  });

  it("returns 500 when the report file is damaged", async () => {
    const dataDir = uniqueTmpDir();
    await fs.mkdir(dataDir, { recursive: true });
    await fs.writeFile(path.join(dataDir, "2026-06-15-report.json"), "{ not valid json }", "utf-8");

    const response = await request(createApp({ dataDir })).get("/reports/2026-06-15");

    expect(response.status).toBe(500);
    expect(response.body).toEqual({ error: "internal server error" });
  });

  it("returns 404 with exact error when no report is saved for the date", async () => {
    const dataDir = uniqueTmpDir();
    await fs.mkdir(dataDir, { recursive: true });
    const testApp = createApp({
      dataDir,
      checkTasks: fakeCheckSuccess,
      createReport: fakeCreateReportSuccess,
    });

    const response = await request(testApp).get("/reports/2026-06-15");
    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: "no report saved for this date" });
  });

  it("returns 400 with exact error when date is invalid", async () => {
    const response = await request(app).get("/reports/15-06-2026");
    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "date must be a real date in the form YYYY-MM-DD" });
  });
});
