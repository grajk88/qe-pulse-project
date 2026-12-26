import { createHash } from "node:crypto";
import type { ExecutionRecord, Provider, TestRecord } from "./types.js";

type AnyObject = Record<string, any>;

function asObject(value: unknown): AnyObject {
  return value && typeof value === "object" ? value as AnyObject : {};
}
function iso(value: unknown, fallback: string): string {
  if (typeof value !== "string" || !value) return fallback;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? fallback : date.toISOString();
}
function statusOf(result: AnyObject): TestRecord["status"] {
  const status = String(result.status ?? "unknown");
  if (["passed", "failed", "skipped", "timedOut", "interrupted"].includes(status)) {
    return status as TestRecord["status"];
  }
  return "unknown";
}
function errorText(result: AnyObject): string | undefined {
  const errors = Array.isArray(result.errors) ? result.errors : result.error ? [result.error] : [];
  const messages = errors.map((e: AnyObject) => [e.message, e.stack].filter(Boolean).join("\n")).filter(Boolean);
  return messages.length ? messages.join("\n\n").slice(0, 12000) : undefined;
}

/** Parses the built-in Playwright JSON reporter output only (not Cucumber formats). */
export function parsePlaywrightJson(
  raw: unknown,
  metadata: {
    repositoryId: string; repositoryName: string; provider: Provider;
    runId: string; runUrl?: string; branch?: string; commit?: string;
  }
): ExecutionRecord {
  const report = asObject(raw);
  if (!Array.isArray(report.suites) || !report.config) {
    throw new Error("The file does not look like Playwright JSON reporter output (expected 'config' and 'suites').");
  }

  const tests: TestRecord[] = [];
  const walk = (suite: AnyObject, parentTitle = "") => {
    const suiteTitle = [parentTitle, suite.title].filter(Boolean).join(" › ");
    for (const spec of (Array.isArray(suite.specs) ? suite.specs : [])) {
      for (const test of (Array.isArray(spec.tests) ? spec.tests : [])) {
        const results = Array.isArray(test.results) ? test.results as AnyObject[] : [];
        const finalResult = results.at(-1) ?? {};
        const allStatuses = results.map(r => String(r.status ?? ""));
        const flaky = finalResult.status === "passed" && allStatuses.slice(0, -1).some(s => s === "failed" || s === "timedOut");
        const status = statusOf(finalResult);
        const title = [suiteTitle, spec.title].filter(Boolean).join(" › ");
        const key = `${spec.file ?? ""}:${spec.line ?? ""}:${title}:${test.projectName ?? ""}`;
        tests.push({
          id: createHash("sha1").update(key).digest("hex").slice(0, 16),
          title,
          project: String(test.projectName ?? test.projectId ?? "Default"),
          file: String(spec.file ?? suite.file ?? ""),
          ...(Number.isFinite(spec.line) ? { line: Number(spec.line) } : {}),
          status,
          durationMs: results.reduce((sum, r) => sum + (Number(r.duration) || 0), 0),
          error: errorText(finalResult),
          retries: Math.max(0, results.length - 1)
        });
        if (flaky) (tests.at(-1) as TestRecord).retries = Math.max(1, results.length - 1);
      }
    }
    for (const child of (Array.isArray(suite.suites) ? suite.suites : [])) walk(child, suiteTitle);
  };
  for (const suite of report.suites) walk(asObject(suite));

  const stats = asObject(report.stats);
  const passed = tests.filter(t => t.status === "passed").length;
  const failed = tests.filter(t => t.status === "failed").length;
  const skipped = tests.filter(t => t.status === "skipped").length;
  const timedOut = tests.filter(t => t.status === "timedOut").length;
  const interrupted = tests.filter(t => t.status === "interrupted").length;
  const flaky = tests.filter(t => t.status === "passed" && t.retries > 0).length;
  const total = tests.length;
  const now = new Date().toISOString();
  const startedAt = iso(stats.startTime, now);
  const durationMs = Number(stats.duration) || tests.reduce((sum, t) => sum + t.durationMs, 0);
  const completedAt = new Date(new Date(startedAt).getTime() + durationMs).toISOString();

  return {
    id: `${metadata.repositoryId}-${metadata.runId}`,
    ...metadata,
    branch: metadata.branch ?? "unknown",
    startedAt,
    completedAt,
    durationMs,
    stats: {
      total, passed, failed, skipped, flaky, timedOut, interrupted,
      other: Math.max(0, total - passed - failed - skipped - timedOut - interrupted),
      passRate: total ? Math.round((passed / total) * 1000) / 10 : 0
    },
    tests
  };
}
