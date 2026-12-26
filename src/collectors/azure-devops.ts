import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { request } from "undici";
import type { RepositoryConfig } from "../types.js";

const apiHeaders = (pat: string) => ({
  Authorization: `Basic ${Buffer.from(`:${pat}`).toString("base64")}`,
  Accept: "application/json"
});
async function getJson(url: string, pat: string): Promise<any> {
  const res = await request(url, { headers: apiHeaders(pat) });
  if (res.statusCode < 200 || res.statusCode >= 300) throw new Error(`Azure DevOps API ${res.statusCode}: ${await res.body.text()}`);
  return res.body.json();
}
export async function collectAzureDevOps(repo: RepositoryConfig, orgUrl: string, pat: string, tempDir: string) {
  const org = (repo.organisation ?? new URL(orgUrl).pathname.split("/").filter(Boolean)[0]).replace(/\/$/, "");
  const project = encodeURIComponent(repo.project!);
  const base = `https://dev.azure.com/${org}/${project}/_apis`;
  const runs = await getJson(`${base}/build/builds?definitions=${repo.pipelineId}&$top=30&statusFilter=completed&api-version=7.1`, pat);
  const collected: { runId: string; runUrl: string; branch: string; commit: string; file: string }[] = [];
  for (const run of (runs.value ?? [])) {
    const branch = String(run.sourceBranch ?? "").replace("refs/heads/", "");
    if (repo.branch && branch !== repo.branch) continue;
    const artifacts = await getJson(`${base}/build/builds/${run.id}/artifacts?api-version=7.1`, pat);
    const artifact = (artifacts.value ?? []).find((a: any) => a.name === repo.artifactName);
    if (!artifact?.resource?.downloadUrl) continue;
    const res = await request(artifact.resource.downloadUrl, { headers: apiHeaders(pat), maxRedirections: 5 });
    if (res.statusCode < 200 || res.statusCode >= 300) throw new Error(`Azure artifact download ${res.statusCode}`);
    const file = path.join(tempDir, `${repo.id}-${run.id}.zip`);
    await mkdir(tempDir, { recursive: true });
    await writeFile(file, Buffer.from(await res.body.arrayBuffer()));
    collected.push({
      runId: String(run.id), runUrl: run._links?.web?.href ?? "", branch,
      commit: run.sourceVersion ?? "", file
    });
  }
  return collected;
}
