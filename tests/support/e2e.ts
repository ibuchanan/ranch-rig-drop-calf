import { afterEach } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";

export const repo = join(import.meta.dir, "../..");

/** Run `dagger call` against this module with the flags every e2e test shares. */
export function daggerCall(...args: string[]): string {
  return execFileSync(
    "dagger",
    ["--progress", "plain", "call", "-m", repo, ...args],
    {
      cwd: repo,
      encoding: "utf8",
      timeout: 240_000,
      stdio: "pipe",
      env: { ...process.env, DAGGER_NO_NAG: "1" },
    },
  );
}

type ValidationEntry = {
  capability: string;
  status: string;
  reason?: string;
};

/** Validate `directory` as `kind` and return the entry for one capability. */
export function validation(
  directory: string,
  kind: string,
  capability: string,
  ...args: string[]
): ValidationEntry {
  const entries: ValidationEntry[] = JSON.parse(
    daggerCall("validate", "--directory", directory, "--kind", kind, ...args),
  );
  const entry = entries.find((item) => item.capability === capability);
  if (!entry) throw new Error(`validate reported no ${capability} entry`);
  return entry;
}

/**
 * Register cleanup and return a factory for `.scratch/tmp_rovo_<name>_*`
 * roots. Call once per suite; pass `afterAll` for roots shared by a suite.
 */
export function scratchRoots(cleanup = afterEach) {
  const roots: string[] = [];
  cleanup(() => {
    for (const root of roots.splice(0))
      rmSync(root, { recursive: true, force: true });
  });
  return (name: string) => {
    const scratch = join(repo, ".scratch");
    mkdirSync(scratch, { recursive: true });
    const root = mkdtempSync(join(scratch, `tmp_rovo_${name}_`));
    roots.push(root);
    return root;
  };
}
