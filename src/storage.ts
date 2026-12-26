import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { ExecutionRecord } from "./types.js";

const HISTORY_DIR = path.resolve("data/history");
const OUTPUT_FILE = path.resolve("public/data/results.json");

export async function saveExecution(record: ExecutionRecord): Promise<boolean> {
  await mkdir(HISTORY_DIR, { recursive: true });
  const safeRepo = record.repositoryId.replace(/[^a-zA-Z0-9_-]/g, "_");
  const dir = path.join(HISTORY_DIR, safeRepo);
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, `${record.runId.replace(/[^a-zA-Z0-9_-]/g, "_")}.json`);
  try {
    await readFile(file, "utf8");
    return false; // Idempotent: do not duplicate an already collected run.
  } catch { /* new file */ }
  await writeFile(file, JSON.stringify(record, null, 2));
  return true;
}

export async function rebuildConsolidated(): Promise<ExecutionRecord[]> {
  await mkdir(path.dirname(OUTPUT_FILE), { recursive: true });
  await mkdir(HISTORY_DIR, { recursive: true });
  const { readdir } = await import("node:fs/promises");
  const records: ExecutionRecord[] = [];
  for (const repo of await readdir(HISTORY_DIR, { withFileTypes: true })) {
    if (!repo.isDirectory()) continue;
    for (const filename of await readdir(path.join(HISTORY_DIR, repo.name))) {
      if (!filename.endsWith(".json")) continue;
      try {
        records.push(JSON.parse(await readFile(path.join(HISTORY_DIR, repo.name, filename), "utf8")) as ExecutionRecord);
      } catch (error) {
        console.warn(`Skipping unreadable history file ${filename}:`, error);
      }
    }
  }
  records.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  await writeFile(OUTPUT_FILE, JSON.stringify({ generatedAt: new Date().toISOString(), executions: records }, null, 2));
  return records;
}
