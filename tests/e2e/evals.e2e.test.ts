import { expect, test } from "bun:test";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { scratchRoots, validation } from "../support/e2e.ts";
import { templateFiles } from "../support/templates-source.ts";

const scratchRoot = scratchRoots();
const report = (directory: string) =>
  validation(directory, "forge-app", "evals", "--with-functions", "evals");

test("Dagger evals checks native config acceptance without model calls or suite changes", () => {
  const root = scratchRoot("evals_e2e");
  const configPath = join(root, "promptfooconfig.yaml");
  const ownerConfig =
    "prompts: ['owner prompt']\nproviders: ['echo']\ntests:\n  - vars: {}\n    assert:\n      - type: javascript\n        value: \"throw new Error('assertions must not run')\"\n";
  const seed = templateFiles("promptfoo");
  for (const [path, contents] of seed) {
    const target = join(root, path);
    mkdirSync(join(target, ".."), { recursive: true });
    writeFileSync(target, contents);
  }
  const seeded = report(root);
  expect(seeded.status, seeded.reason).toBe("validated");
  for (const [path, contents] of seed)
    expect(readFileSync(join(root, path), "utf8")).toBe(contents);
  writeFileSync(configPath, ownerConfig);
  const accepted = report(root);
  expect(accepted.status, accepted.reason).toBe("validated");
  expect(readFileSync(configPath, "utf8")).toBe(ownerConfig);
  const missingTests =
    "prompts: ['owner']\nproviders: ['echo']\ntests: file://missing-tests.yaml\n";
  writeFileSync(configPath, missingTests);
  const emptySuite = report(root);
  expect(emptySuite.status, emptySuite.reason).toBe("validated");
  expect(readFileSync(configPath, "utf8")).toBe(missingTests);
  for (const config of [
    "prompts: [\n",
    "prompts: ['owner']\nproviders: ['not-a-valid-provider']\n",
    "prompts: ['owner']\nproviders: 123\n",
  ]) {
    writeFileSync(configPath, config);
    const failed = report(root);
    expect(failed.status, failed.reason).toBe("failed");
    expect(failed.reason).toContain("evals:");
    expect(readFileSync(configPath, "utf8")).toBe(config);
  }
  rmSync(configPath);
  expect(report(root)).toEqual({
    capability: "evals",
    status: "skipped",
    reason: "promptfooconfig.yaml is missing",
  });
}, 900_000);
