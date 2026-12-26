export type Provider = "azure-devops" | "github";

export interface RepositoryConfig {
  id: string;
  name: string;
  provider: Provider;
  organisation?: string;
  project?: string;
  pipelineId?: number;
  owner?: string;
  repository?: string;
  artifactName: string;
  branch?: string;
  enabled: boolean;
}

export interface ConfigFile {
  repositories: RepositoryConfig[];
}

export interface TestRecord {
  id: string;
  title: string;
  project: string;
  file: string;
  line?: number;
  status: "passed" | "failed" | "skipped" | "timedOut" | "interrupted" | "unknown";
  durationMs: number;
  error?: string;
  retries: number;
}

export interface ExecutionRecord {
  id: string;
  repositoryId: string;
  repositoryName: string;
  provider: Provider;
  runId: string;
  runUrl?: string;
  branch: string;
  commit?: string;
  startedAt: string;
  completedAt: string;
  durationMs: number;
  stats: {
    total: number;
    passed: number;
    failed: number;
    skipped: number;
    flaky: number;
    timedOut: number;
    interrupted: number;
    other: number;
    passRate: number;
  };
  tests: TestRecord[];
}
