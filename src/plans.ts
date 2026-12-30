import fs from "fs/promises";
import path from "path";

export interface Plan {
  date: string;
  rawPlan: string;
  tasks: string[];
  message: string;
}

export async function savePlan(plan: Plan, dataDir: string): Promise<void> {
  await fs.mkdir(dataDir, { recursive: true });
  const filePath = path.join(dataDir, `${plan.date}.json`);
  await fs.writeFile(filePath, JSON.stringify(plan, null, 2), "utf-8");
}

export async function loadPlan(date: string, dataDir: string): Promise<Plan> {
  const filePath = path.join(dataDir, `${date}.json`);
  try {
    const contents = await fs.readFile(filePath, "utf-8");
    return JSON.parse(contents) as Plan;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      throw new Error("no plan saved for this date");
    }
    throw err;
  }
}
