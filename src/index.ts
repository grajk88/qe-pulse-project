import "dotenv/config";
import { readFile, mkdir, rm, readdir } from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { parsePlaywrightJson } from "./playwright-parser.js";
import { saveExecution, rebuildConsolidated } from "./storage.js";
import { collectGitHub } from "./collectors/github.js";
import { collectAzureDevOps } from "./collectors/azure-devops.js";
import type { ConfigFile, RepositoryConfig } from "./types.js";

const execFileAsync = promisify(execFile);
const config = JSON.parse(await readFile("config/repositories.json", "utf8")) as ConfigFile;
const tempDir = path.resolve(".tmp");
await mkdir(tempDir, { recursive: true });

async function extractPlaywrightJson(zipPath: string, destination: string): Promise<string> {
  const extractDir = `${destination}-extracted`;
  await mkdir(extractDir, { recursive: true });
  if (process.platform === "win32") {
    await execFileAsync("tar", ["-xf", zipPath, "-C", extractDir]);
  } else {
    await execFileAsync("unzip", ["-o", zipPath, "-d", extractDir]);
  }
  const candidates: string[] = [];
  async function findJsonFiles(directory: string): Promise<void> {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const entryPath = path.join(directory, entry.name);
      if (entry.isDirectory()) await findJsonFiles(entryPath);
      else if (entry.name.endsWith(".json")) candidates.push(entryPath);
    }
  }
  await findJsonFiles(extractDir);
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(await readFile(candidate, "utf8"));
      if (Array.isArray(parsed.suites) && parsed.config) return candidate;
    } catch { /* not a Playwright report JSON */ }
  }
  throw new Error(`No Playwright JSON report found in artifact ${zipPath}. Ensure the artifact contains the report file.`);
}

async function processRepo(repo: RepositoryConfig) {
  console.log(`Collecting ${repo.name} (${repo.provider})`);
  const items = repo.provider === "github"
    ? await collectGitHub(repo, requiredEnv("GITHUB_TOKEN"), tempDir)
    : await collectAzureDevOps(repo, requiredEnv("AZURE_DEVOPS_ORG"), requiredEnv("AZURE_DEVOPS_PAT"), tempDir);

  for (const item of items) {
    try {
      const reportFile = await extractPlaywrightJson(item.file, path.join(tempDir, `${repo.id}-${item.runId}`));
      const report = JSON.parse(await readFile(reportFile, "utf8"));
      const execution = parsePlaywrightJson(report, {
        repositoryId: repo.id, repositoryName: repo.name, provider: repo.provider,
        runId: item.runId, runUrl: item.runUrl, branch: item.branch, commit: item.commit
      });
      const inserted = await saveExecution(execution);
      console.log(`${inserted ? "Saved" : "Already exists"} ${repo.name} run ${item.runId}: ${execution.stats.total} tests`);
    } catch (error) {
      console.error(`Failed to process ${repo.name} run ${item.runId}:`, error);
    }
  }
}
function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable ${name}`);
  return value;
}

for (const repo of config.repositories.filter(r => r.enabled)) {
  try {
    await processRepo(repo);
  } catch (error) {
    console.error(`Collector failed for ${repo.name}:`, error);
  }
}
const records = await rebuildConsolidated();
console.log(`QE Pulse complete. ${records.length} executions in consolidated dataset.`);
await rm(tempDir, { recursive: true, force: true });
