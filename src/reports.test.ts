import { describe, it, expect, afterEach } from "vitest";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { buildMessage, saveReport, loadReport, type Report } from "./reports";
import { savePlan, loadPlan } from "./plans";
import type { EveningShortReportResponse } from "./ai";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const DATE = "2026-12-30";

function makeAiReport(
  overrides: Partial<EveningShortReportResponse> = {},
): EveningShortReportResponse {
  return {
    topic: "Daily Work",
    sections: [
      { heading: "Features", facts: ["Fixed the main bug", "Reviewed the PR"] },
      { heading: "Testing", facts: ["Wrote unit tests"] },
    ],
    takeaways: ["Always test before merging"],
    ...overrides,
  };
}

const sampleReport: Report = {
  date: DATE,
  report: "Long end-of-day report text.",
  tasks: [
    { task: "Fix the main bug", status: "completed" },
    { task: "Review the PR", status: "in progress" },
  ],
  extraWork: ["Wrote documentation"],
  message:
    "EOD Status Update: 30 December 2026\n\nDaily Work\n\nFeatures: Fixed the main bug and Reviewed the PR.\n\nTesting: Wrote unit tests.\n\nKey Takeaways: Always test before merging.",
};

let tmpDir: string;

afterEach(async () => {
  if (tmpDir) {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

function uniqueTmpDir(): string {
  tmpDir = path.join(
    os.tmpdir(),
    `reports-test-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  );
  return tmpDir;
}

// ---------------------------------------------------------------------------
// buildMessage
// ---------------------------------------------------------------------------

describe("buildMessage", () => {
  it("produces full output with two sections and Key Takeaways", () => {
    const aiReport = makeAiReport();
    const result = buildMessage(DATE, aiReport);

    expect(result).toBe(
      "EOD Status Update: 30 December 2026\n\n" +
        "Daily Work\n\n" +
        "Features: Fixed the main bug and Reviewed the PR.\n\n" +
        "Testing: Wrote unit tests.\n\n" +
        "Key Takeaways: Always test before merging.",
    );
  });

  it("omits Key Takeaways line when takeaways is empty", () => {
    const aiReport = makeAiReport({ takeaways: [] });
    const result = buildMessage(DATE, aiReport);

    expect(result).toBe(
      "EOD Status Update: 30 December 2026\n\n" +
        "Daily Work\n\n" +
        "Features: Fixed the main bug and Reviewed the PR.\n\n" +
        "Testing: Wrote unit tests.",
    );
    expect(result).not.toContain("Key Takeaways");
  });

  it("ignores blank lessons", () => {
    const withoutLessons = buildMessage(DATE, makeAiReport({ takeaways: [] }));

    expect(buildMessage(DATE, makeAiReport({ takeaways: ["", " . "] }))).toBe(withoutLessons);
    expect(buildMessage(DATE, makeAiReport({ takeaways: ["", "test before merging"] }))).toBe(
      withoutLessons + "\n\nKey Takeaways: Test before merging.",
    );
  });

  it("formats one fact as 'Fact.'", () => {
    const aiReport = makeAiReport({
      sections: [
        { heading: "Features", facts: ["Deployed the app"] },
        { heading: "Testing", facts: ["Wrote unit tests"] },
      ],
    });
    const result = buildMessage(DATE, aiReport);

    expect(result).toContain("Features: Deployed the app.");
  });

  it("formats two facts as 'Fact1 and Fact2.'", () => {
    const aiReport = makeAiReport({
      sections: [
        { heading: "Features", facts: ["Deployed the app", "fixed the bug"] },
        { heading: "Testing", facts: ["Wrote unit tests"] },
      ],
    });
    const result = buildMessage(DATE, aiReport);

    expect(result).toContain("Features: Deployed the app and fixed the bug.");
  });

  it("formats three facts as 'Fact1, Fact2, and Fact3.'", () => {
    const aiReport = makeAiReport({
      sections: [
        { heading: "Features", facts: ["Deployed the app", "fixed the bug", "wrote docs"] },
        { heading: "Testing", facts: ["Wrote unit tests"] },
      ],
    });
    const result = buildMessage(DATE, aiReport);

    expect(result).toContain("Features: Deployed the app, fixed the bug, and wrote docs.");
  });

  it("capitalises the first fact of each section, leaves others as-is", () => {
    const aiReport = makeAiReport({
      sections: [
        { heading: "Features", facts: ["deployed the app", "fixed the bug"] },
        { heading: "Testing", facts: ["wrote unit tests"] },
      ],
    });
    const result = buildMessage(DATE, aiReport);

    // First fact of each section gets capitalised
    expect(result).toContain("Features: Deployed the app and fixed the bug.");
    expect(result).toContain("Testing: Wrote unit tests.");
  });

  it("strips trailing dot from a fact before joining", () => {
    const aiReport = makeAiReport({
      sections: [
        { heading: "Features", facts: ["Deployed the app.", "fixed the bug."] },
        { heading: "Testing", facts: ["Wrote unit tests."] },
      ],
    });
    const result = buildMessage(DATE, aiReport);

    // No double dots, no missing dot at end
    expect(result).toContain("Features: Deployed the app and fixed the bug.");
    expect(result).toContain("Testing: Wrote unit tests.");
    expect(result).not.toContain("..");
  });

  it("strips trailing dot from a takeaway before joining", () => {
    const aiReport = makeAiReport({
      takeaways: ["Always test before merging.", "code review saves time."],
    });
    const result = buildMessage(DATE, aiReport);

    expect(result).toContain("Key Takeaways: Always test before merging; code review saves time.");
    expect(result).not.toContain("..");
  });

  it("capitalises topic, headings and first lesson", () => {
    const aiReport = makeAiReport({
      topic: "daily work",
      sections: [
        { heading: "features & tests", facts: ["deployed the app"] },
        { heading: "automation & fixes", facts: ["added hooks"] },
      ],
      takeaways: ["hooks enforce what steering guides", "tests need checking"],
    });
    const result = buildMessage(DATE, aiReport);

    expect(result).toContain("\nDaily work\n");
    expect(result).toContain("Features & tests:");
    expect(result).toContain("Automation & fixes:");
    expect(result).toContain(
      "Key Takeaways: Hooks enforce what steering guides; tests need checking.",
    );
  });
});

// ---------------------------------------------------------------------------
// saveReport / loadReport
// ---------------------------------------------------------------------------

describe("saveReport and loadReport", () => {
  it("round-trip: save then load returns an identical object", async () => {
    const dataDir = uniqueTmpDir();

    await saveReport(sampleReport, dataDir);
    const loaded = await loadReport(sampleReport.date, dataDir);

    expect(loaded).toEqual(sampleReport);
  });

  it("never replaces the morning plan for the same date", async () => {
    const dataDir = uniqueTmpDir();
    const plan = {
      date: DATE,
      rawPlan: "fix bug",
      tasks: ["Fix the bug."],
      message: "Today, I will fix the bug.",
    };
    await savePlan(plan, dataDir);

    await saveReport(sampleReport, dataDir);

    expect(await loadPlan(DATE, dataDir)).toEqual(plan);
    expect((await fs.readdir(dataDir)).sort()).toEqual([`${DATE}-report.json`, `${DATE}.json`]);
  });

  it("throws 'no report saved for this date' when no file exists", async () => {
    const dataDir = uniqueTmpDir();
    await fs.mkdir(dataDir, { recursive: true });

    await expect(loadReport("2026-06-15", dataDir)).rejects.toThrow(
      "no report saved for this date",
    );
  });

  it("overwrites an existing file when saved twice for the same date", async () => {
    const dataDir = uniqueTmpDir();

    await saveReport(sampleReport, dataDir);

    const updatedReport: Report = {
      ...sampleReport,
      report: "Updated report text.",
      message: "Updated message.",
    };
    await saveReport(updatedReport, dataDir);

    const loaded = await loadReport(sampleReport.date, dataDir);

    expect(loaded).toEqual(updatedReport);
    expect(loaded.report).toBe("Updated report text.");
  });
});
