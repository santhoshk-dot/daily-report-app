import { describe, it, expect, afterEach } from "vitest";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { savePlan, loadPlan, Plan } from "./plans";

const samplePlan: Plan = {
  date: "2026-06-15",
  rawPlan: "Fix the login bug and review the PR",
  tasks: ["Fix the login bug", "Review the PR"],
  message: "Today, I will fix the login bug and review the PR.",
};

let tmpDir: string;

afterEach(async () => {
  if (tmpDir) {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

function uniqueTmpDir(): string {
  tmpDir = path.join(os.tmpdir(), `plans-test-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  return tmpDir;
}

describe("savePlan", () => {
  it("saves the correct file and content", async () => {
    const dataDir = uniqueTmpDir();
    await fs.mkdir(dataDir, { recursive: true });

    await savePlan(samplePlan, dataDir);

    const filePath = path.join(dataDir, `${samplePlan.date}.json`);
    const raw = await fs.readFile(filePath, "utf-8");
    const saved = JSON.parse(raw) as Plan;

    expect(saved).toEqual(samplePlan);
  });

  it("overwrites an existing file for the same date", async () => {
    const dataDir = uniqueTmpDir();
    await fs.mkdir(dataDir, { recursive: true });

    await savePlan(samplePlan, dataDir);

    const updatedPlan: Plan = {
      ...samplePlan,
      rawPlan: "Write tests and deploy",
      tasks: ["Write tests", "Deploy"],
      message: "Today, I will write tests and deploy.",
    };
    await savePlan(updatedPlan, dataDir);

    const filePath = path.join(dataDir, `${samplePlan.date}.json`);
    const raw = await fs.readFile(filePath, "utf-8");
    const saved = JSON.parse(raw) as Plan;

    expect(saved).toEqual(updatedPlan);
    expect(saved.rawPlan).toBe("Write tests and deploy");
  });

  it("creates the data folder when it does not exist", async () => {
    const dataDir = uniqueTmpDir();
    // Do not mkdir — savePlan must create it

    await savePlan(samplePlan, dataDir);

    const filePath = path.join(dataDir, `${samplePlan.date}.json`);
    const raw = await fs.readFile(filePath, "utf-8");
    const saved = JSON.parse(raw) as Plan;

    expect(saved).toEqual(samplePlan);
  });
});

describe("loadPlan", () => {
  it("returns the saved plan unchanged (round-trip)", async () => {
    const dataDir = uniqueTmpDir();

    await savePlan(samplePlan, dataDir);
    const loaded = await loadPlan(samplePlan.date, dataDir);

    expect(loaded).toEqual(samplePlan);
  });

  it("preserves all four fields exactly after a round-trip", async () => {
    const dataDir = uniqueTmpDir();
    const plan: Plan = {
      date: "2026-01-01",
      rawPlan: "Plan for the new year",
      tasks: ["Task one", "Task two", "Task three"],
      message: "Today, I will work on the new year plan.",
    };

    await savePlan(plan, dataDir);
    const loaded = await loadPlan(plan.date, dataDir);

    expect(loaded.date).toBe(plan.date);
    expect(loaded.rawPlan).toBe(plan.rawPlan);
    expect(loaded.tasks).toEqual(plan.tasks);
    expect(loaded.message).toBe(plan.message);
  });

  it("throws with message \"no plan saved for this date\" when the file is absent", async () => {
    const dataDir = uniqueTmpDir();
    await fs.mkdir(dataDir, { recursive: true });

    await expect(loadPlan("2026-06-15", dataDir)).rejects.toThrow(
      "no plan saved for this date"
    );
  });
});
