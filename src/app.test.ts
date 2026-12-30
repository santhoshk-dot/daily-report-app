import { describe, it, expect, afterEach } from "vitest";
import request from "supertest";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { app, createApp } from "./app";
import { Plan } from "./plans";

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
      expect.arrayContaining(["date", "rawPlan", "tasks", "message"])
    );
  });

  it("overwrites an existing plan for the same date and returns 201", async () => {
    const dataDir = uniqueTmpDir();
    const testApp = createApp({ dataDir, createPlan: fakeAiSuccess });

    await request(testApp)
      .post("/plans")
      .send({ date: "2026-06-15", rawPlan: "First plan" });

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

    const response = await request(testApp)
      .post("/plans")
      .send({ date: "2026-06-15" });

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

  it("returns 400 with exact error when date is missing", async () => {
    const dataDir = uniqueTmpDir();
    const testApp = createApp({ dataDir, createPlan: fakeAiSuccess });

    const response = await request(testApp)
      .post("/plans")
      .send({ rawPlan: "Do some work" });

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

    await request(testApp)
      .post("/plans")
      .send({ date: "2026-06-15", rawPlan: "Do some work" });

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
