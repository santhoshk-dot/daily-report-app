import express, { Express, Request, Response, NextFunction } from "express";
import path from "path";
import { createMorningPlan, checkEveningTasks, createEveningReport } from "./ai";
import type { EveningCheckResponse, EveningShortReportResponse } from "./ai";
import { savePlan, loadPlan } from "./plans";
import type { Plan } from "./plans";
import { buildMessage, saveReport, loadReport } from "./reports";
import type { Report } from "./reports";

// A longer report does not fit in the local AI's memory and takes too long to read.
const MAX_REPORT_LENGTH = 8000;

// A longer plan takes the local AI too long to turn into a morning message.
const MAX_PLAN_LENGTH = 1000;

export interface AppOptions {
  dataDir?: string;
  createPlan?: (rawPlan: string) => Promise<{ tasks: string[]; message: string }>;
  checkTasks?: (planTasks: string[], report: string) => Promise<EveningCheckResponse>;
  createReport?: (report: string) => Promise<EveningShortReportResponse>;
}

function isRealDate(value: unknown): value is string {
  if (typeof value !== "string") return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsedDate = new Date(value);
  return !isNaN(parsedDate.getTime()) && parsedDate.toISOString().startsWith(value);
}

export function createApp(options: AppOptions = {}): Express {
  const dataDir = options.dataDir ?? path.join(__dirname, "..", "data");
  const createPlan = options.createPlan ?? createMorningPlan;
  const checkTasksFn = options.checkTasks ?? checkEveningTasks;
  const createReportFn = options.createReport ?? createEveningReport;

  const app = express();

  app.use(express.json());

  // GET / — serve the web page
  app.use(express.static(path.join(__dirname, "..", "public")));

  // POST /plans — create a morning plan
  app.post("/plans", async (req: Request, res: Response, next: NextFunction) => {
    const date = req.body?.date;
    const rawPlan = req.body?.rawPlan;

    if (!isRealDate(date)) {
      res.status(400).json({ error: "date must be a real date in the form YYYY-MM-DD" });
      return;
    }

    if (typeof rawPlan !== "string" || rawPlan.trim().length === 0) {
      res.status(400).json({ error: "rawPlan must be a non-empty string" });
      return;
    }

    if (rawPlan.length > MAX_PLAN_LENGTH) {
      res.status(400).json({ error: "rawPlan must be 1,000 characters or fewer" });
      return;
    }

    let aiResult: { tasks: string[]; message: string };
    try {
      aiResult = await createPlan(rawPlan);
    } catch {
      res.status(502).json({
        error: "The AI could not create the message. Check that Ollama is running and try again.",
      });
      return;
    }

    const plan = { date, rawPlan, tasks: aiResult.tasks, message: aiResult.message };

    try {
      await savePlan(plan, dataDir);
    } catch (err) {
      next(err);
      return;
    }

    res.status(201).json(plan);
  });

  // GET /plans/:date — retrieve a saved plan
  app.get("/plans/:date", async (req: Request, res: Response, next: NextFunction) => {
    const { date } = req.params;

    if (!isRealDate(date)) {
      res.status(400).json({ error: "date must be a real date in the form YYYY-MM-DD" });
      return;
    }

    let plan;
    try {
      plan = await loadPlan(date, dataDir);
    } catch (err) {
      if (err instanceof Error && err.message === "no plan saved for this date") {
        res.status(404).json({ error: "no plan saved for this date" });
        return;
      }
      next(err);
      return;
    }

    res.status(200).json(plan);
  });

  // POST /reports — create an evening report
  app.post("/reports", async (req: Request, res: Response, next: NextFunction) => {
    const date = req.body?.date;
    const report = req.body?.report;

    if (!isRealDate(date)) {
      res.status(400).json({ error: "date must be a real date in the form YYYY-MM-DD" });
      return;
    }

    if (typeof report !== "string" || report.trim().length === 0) {
      res.status(400).json({ error: "report must be a non-empty string" });
      return;
    }

    if (report.length > MAX_REPORT_LENGTH) {
      res.status(400).json({ error: "report must be 8,000 characters or fewer" });
      return;
    }

    let plan: Plan | null = null;
    try {
      plan = await loadPlan(date, dataDir);
    } catch (err) {
      const hasNoPlan = err instanceof Error && err.message === "no plan saved for this date";
      if (!hasNoPlan) {
        next(err);
        return;
      }
    }

    let check: EveningCheckResponse = { tasks: [], extraWork: [] };
    let shortReport: EveningShortReportResponse;
    try {
      // One call after the other, because the local AI handles one request at a time.
      if (plan !== null) check = await checkTasksFn(plan.tasks, report);
      shortReport = await createReportFn(report);
    } catch {
      res.status(502).json({
        error: "The AI could not create the report. Check that Ollama is running and try again.",
      });
      return;
    }

    try {
      const planTasks = plan?.tasks ?? [];
      const eveningReport: Report = {
        date,
        report,
        tasks: planTasks.map((task, index) => ({ task, status: check.tasks[index].status })),
        extraWork: check.extraWork,
        message: buildMessage(date, shortReport),
      };
      await saveReport(eveningReport, dataDir);
      res.status(201).json(eveningReport);
    } catch (err) {
      next(err);
    }
  });

  // GET /reports/:date — retrieve a saved report
  app.get("/reports/:date", async (req: Request, res: Response, next: NextFunction) => {
    const { date } = req.params;

    if (!isRealDate(date)) {
      res.status(400).json({ error: "date must be a real date in the form YYYY-MM-DD" });
      return;
    }

    let savedReport;
    try {
      savedReport = await loadReport(date, dataDir);
    } catch (err) {
      if (err instanceof Error && err.message === "no report saved for this date") {
        res.status(404).json({ error: "no report saved for this date" });
        return;
      }
      next(err);
      return;
    }

    res.status(200).json(savedReport);
  });

  // 404 handler
  app.use((_req: Request, res: Response) => {
    res.status(404).json({ error: "not found" });
  });

  // Express error handler (must have four parameters)
  app.use((err: Error & { status?: number }, _req: Request, res: Response, _next: NextFunction) => {
    if (err.status && err.status >= 400 && err.status < 500) {
      res.status(err.status).json({ error: "bad request" });
    } else {
      res.status(500).json({ error: "internal server error" });
    }
  });

  return app;
}

export const app = createApp();
