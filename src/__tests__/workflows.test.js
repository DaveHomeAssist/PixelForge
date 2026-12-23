import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (path) => readFileSync(resolve(root, path), "utf8");

describe("delivery workflows", () => {
  it("skips queue only pushes, and still tests every pull request", () => {
    const triggers = read(".github/workflows/ci.yml").split("\njobs:")[0];
    const [push, pullRequest] = triggers.split("  pull_request:");
    expect(push).toMatch(/paths-ignore:\n\s+- QUEUE\.md\n/);
    expect(pullRequest).not.toMatch(/paths/);
  });

  it("builds, stamps and checks the commit CI tested", () => {
    const deploy = read(".github/workflows/deploy-pages.yml");
    expect(deploy).toContain("TESTED_SHA: ${{ github.event.workflow_run.head_sha || github.sha }}");
    const checkouts = deploy.match(/uses: actions\/checkout@.*\n(\s+with:\n\s+ref: \$\{\{ env\.TESTED_SHA \}\})?/g);
    expect(checkouts).toHaveLength(2);
    checkouts.forEach(step => expect(step).toContain("env.TESTED_SHA"));
    expect(deploy).toContain("PIXELFORGE_BUILD_SHA: ${{ env.TESTED_SHA }}");
    expect(deploy).toContain("PIXELFORGE_EXPECTED_BUILD: ${{ env.TESTED_SHA }}");
  });
});
