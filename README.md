# QE Pulse

A TypeScript collector and static dashboard for **Playwright's built-in JSON reporter only**. This project does not parse Cucumber JSON or any Cucumber report format.

## What it does

- Collects completed pipeline artifacts from Azure DevOps and GitHub Actions.
- Finds and validates Playwright JSON reporter output inside each ZIP artifact.
- Normalises runs into a consistent execution model.
- Stores each run once under `data/history/<repository-id>/<run-id>.json`.
- Rebuilds `public/data/results.json` for the dashboard.
- Provides repository, branch, status and date filters, execution trends and failed-test details.

## 1. Configure Playwright in each test repository

Use Playwright's built-in JSON reporter. For example, in `playwright.config.ts`:

```ts
import { defineConfig } from "@playwright/test";

export default defineConfig({
  reporter: [
    ["list"],
    ["json", { outputFile: "test-results/results.json" }]
  ]
});
```

Publish the `test-results/results.json` file as a pipeline artifact named `playwright-results`.

GitHub Actions example:

```yaml
- name: Run Playwright tests
  run: npx playwright test

- name: Upload Playwright JSON result
  if: always()
  uses: actions/upload-artifact@v4
  with:
    name: playwright-results
    path: test-results/results.json
    if-no-files-found: error
    retention-days: 30
```

Azure Pipelines example:

```yaml
- task: PublishPipelineArtifact@1
  condition: always()
  inputs:
    targetPath: test-results/results.json
    artifact: playwright-results
    publishLocation: pipeline
```

Ensure the test step writes the JSON report even when tests fail. The artifact publishing step should run with `always()` / `condition: always()`.

## 2. Configure QE Pulse

```bash
npm install
cp .env.example .env
```

Edit `.env`:
- `AZURE_DEVOPS_ORG`: organisation URL, e.g. `https://dev.azure.com/acme`
- `AZURE_DEVOPS_PAT`: PAT with Build (Read) permission for the required projects.
- `GITHUB_TOKEN`: fine-grained GitHub token with Actions: Read permission for each source repository.

Edit `config/repositories.json`. Add one object per source pipeline/repository and set `enabled` to `true`.

Azure DevOps entries need `organisation`, `project`, `pipelineId` and `artifactName`.
GitHub entries need `owner`, `repository` and `artifactName`.
`branch` is an optional branch filter. The current implementation reads the latest 30 completed runs per configured source.

## 3. Run locally

Requirements: Node.js 22+ and `tar` on Windows (included with supported Windows versions) or `unzip` on macOS/Linux.

```bash
npm run typecheck
npm run collect
```

Then preview the dashboard:

```bash
npm run dev
```

Open the local URL printed by Vite. The collector writes:
- `data/history/` — immutable per-run JSON history.
- `public/data/results.json` — consolidated dashboard dataset.

## 4. GitHub Pages deployment

1. Push this project to a GitHub repository.
2. In repository Settings → Pages, set the publishing source to **GitHub Actions**.
3. Add repository secrets:
   - `AZURE_DEVOPS_ORG`
   - `AZURE_DEVOPS_PAT`
   - `COLLECTOR_GITHUB_TOKEN`
4. Configure `config/repositories.json` and enable the sources.
5. Run **Actions → Collect Playwright results and publish QE Pulse** manually once.

The workflow publishes only the static dashboard files (not source code, credentials, or the private history folder). The consolidated `public/data/results.json` is still part of the published site, so use this only if that dataset is approved for the site's visibility. The workflow runs hourly thereafter. GitHub Pages availability and private-site access depend on your GitHub plan and repository/organisation settings. For confidential test reports, use an approved private hosting option and do not publish them to a public Pages site.

## Notes and limitations

- Playwright JSON reporter schema is expected (`config` and `suites` properties).
- This is deliberately not a Cucumber parser.
- GitHub Actions artifacts are downloadable only while retained and not expired.
- Azure DevOps collection currently uses the Build Artifacts API and expects a pipeline artifact with the configured name.
- Each source currently scans its latest 30 completed runs. Tune pagination for larger histories.
- History is stored in Git, so monitor repository growth and define retention/archival rules.
- Do not commit `.env`, PATs, or access tokens.
- The first version uses GitHub Actions as the scheduler and deployer. It does not require Azure Blob Storage, Azure Functions or a database.
