import fs from "fs/promises";
import path from "path";
import type { EveningShortReportResponse } from "./ai";

export interface TaskResult {
  task: string;
  status: "completed" | "in progress" | "not mentioned";
}

export interface Report {
  date: string;
  report: string;
  tasks: TaskResult[];
  extraWork: string[];
  message: string;
}

// ---------------------------------------------------------------------------
// buildMessage
// ---------------------------------------------------------------------------

function capitalise(text: string): string {
  if (text.length === 0) return text;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function stripTrailingDot(text: string): string {
  return text.trim().replace(/\.$/, "");
}

function joinFacts(facts: string[]): string {
  const stripped = facts.map(stripTrailingDot);
  const lastFact = stripped[stripped.length - 1];
  if (stripped.length === 1) return `${capitalise(lastFact)}.`;
  if (stripped.length === 2) return `${capitalise(stripped[0])} and ${lastFact}.`;
  return `${capitalise(stripped.slice(0, -1).join(", "))}, and ${lastFact}.`;
}

export function buildMessage(date: string, aiReport: EveningShortReportResponse): string {
  const [yearStr, monthStr, dayStr] = date.split("-");
  const year = parseInt(yearStr, 10);
  const month = parseInt(monthStr, 10);
  const day = parseInt(dayStr, 10);
  const readableDate = new Date(year, month - 1, day).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  const topic = capitalise(aiReport.topic);
  // The AI can return a blank lesson when the report has none.
  const lessons = aiReport.takeaways.map(stripTrailingDot).filter((lesson) => lesson !== "");

  const sectionLines = aiReport.sections.map((section) => {
    const heading = capitalise(section.heading);
    const facts = joinFacts(section.facts);
    return `${heading}: ${facts}`;
  });

  const lines: string[] = [
    `EOD Status Update: ${readableDate}`,
    "",
    topic,
    "",
    sectionLines.join("\n\n"),
  ];

  if (lessons.length > 0) {
    lines.push("");
    lines.push(`Key Takeaways: ${capitalise(lessons.join("; "))}.`);
  }

  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// saveReport / loadReport
// ---------------------------------------------------------------------------

export async function saveReport(report: Report, dataDir: string): Promise<void> {
  await fs.mkdir(dataDir, { recursive: true });
  const filePath = path.join(dataDir, `${report.date}-report.json`);
  await fs.writeFile(filePath, JSON.stringify(report, null, 2), "utf-8");
}

export async function loadReport(date: string, dataDir: string): Promise<Report> {
  const filePath = path.join(dataDir, `${date}-report.json`);
  try {
    const contents = await fs.readFile(filePath, "utf-8");
    return JSON.parse(contents) as Report;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      throw new Error("no report saved for this date");
    }
    throw err;
  }
}
