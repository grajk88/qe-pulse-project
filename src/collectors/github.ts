import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { request } from "undici";
import type { RepositoryConfig } from "../types.js";

const API = "https://api.github.com";
const headers = (token: string) => ({
  Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "qe-pulse"
});

async function getJson(url: string, token: string): Promise<any> {
  const res = await request(url, { headers: headers(token) });
  if (res.statusCode < 200 || res.statusCode >= 300) throw new Error(`GitHub API ${res.statusCode}: ${await res.body.text()}`);
  return res.body.json();
}
async function download(url: string, token: string, dest: string) {
  const res = await request(url, { headers: headers(token), maxRedirections: 5 });
  if (res.statusCode < 200 || res.statusCode >= 300) throw new Error(`Artifact download ${res.statusCode}`);
  await mkdir(path.dirname(dest), { recursive: true });
  await writeFile(dest, Buffer.from(await res.body.arrayBuffer()));
}

export async function collectGitHub(repo: RepositoryConfig, token: string, tempDir: string) {
  const owner = repo.owner!, name = repo.repository!;
  const url = `${API}/repos/${owner}/${name}/actions/runs?per_page=30&status=completed`;
  const data = await getJson(url, token);
  const collected: { runId: string; runUrl: string; branch: string; commit: string; file: string }[] = [];
  for (const run of (data.workflow_runs ?? [])) {
    if (repo.branch && run.head_branch !== repo.branch) continue;
    const artifacts = await getJson(`${API}/repos/${owner}/${name}/actions/runs/${run.id}/artifacts?per_page=100`, token);
    const artifact = (artifacts.artifacts ?? []).find((a: any) => a.name === repo.artifactName && !a.expired);
    if (!artifact) continue;
    const dest = path.join(tempDir, `${repo.id}-${run.id}.zip`);
    await download(`${API}/repos/${owner}/${name}/actions/artifacts/${artifact.id}/zip`, token, dest);
    collected.push({ runId: String(run.id), runUrl: run.html_url, branch: run.head_branch, commit: run.head_sha, file: dest });
  }
  return collected;
}
