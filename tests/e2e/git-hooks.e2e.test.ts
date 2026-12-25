import { expect, test } from "bun:test";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { repo, scratchRoots, validation } from "../support/e2e.ts";

const scratchRoot = scratchRoots();

for (const { name, config, status, base } of [
  {
    name: "seed",
    config: readFileSync(
      join(repo, "templates/git-hooks/lefthook.yml"),
      "utf8",
    ),
    status: "validated",
  },
  {
    name: "owner commands are not executed or checked against npm scripts",
    config:
      "pre-commit:\n  commands:\n    owner:\n      run: touch ran-hook; npm run missing\n",
    status: "validated",
  },
  {
    name: "relative extends",
    config: "extends:\n  - base.yml\n",
    base: "pre-commit:\n  commands:\n    owner:\n      run: touch ran-hook\n",
    status: "validated",
  },
  {
    name: "invalid extended config",
    config: "extends:\n  - base.yml\n",
    base: "colors: [invalid]\n",
    status: "failed",
  },
  {
    name: "missing relative extends is accepted by Lefthook",
    config: "extends:\n  - missing.yml\n",
    status: "validated",
  },
  {
    name: "invalid schema value",
    config: "colors: [invalid]\n",
    status: "failed",
  },
  { name: "malformed YAML", config: "pre-commit: [\n", status: "failed" },
  { name: "missing config", config: undefined, status: "skipped" },
]) {
  test(`Dagger git-hooks validation: ${name}`, () => {
    const root = scratchRoot("git_hooks_e2e");
    if (config !== undefined) writeFileSync(join(root, "lefthook.yml"), config);
    if (base !== undefined) writeFileSync(join(root, "base.yml"), base);
    // A worktree pointer must not be followed; validation uses disposable metadata.
    writeFileSync(join(root, ".git"), "gitdir: /does-not-exist\n");
    const result = validation(root, "agent-skill", "git-hooks");
    expect(result.status).toBe(status);
    if (status !== "validated")
      expect(result.reason?.length).toBeGreaterThan(0);
    if (config !== undefined)
      expect(readFileSync(join(root, "lefthook.yml"), "utf8")).toBe(config);
    if (base !== undefined)
      expect(readFileSync(join(root, "base.yml"), "utf8")).toBe(base);
    expect(readFileSync(join(root, ".git"), "utf8")).toBe(
      "gitdir: /does-not-exist\n",
    );
    expect(existsSync(join(root, "ran-hook"))).toBe(false);
  }, 240_000);
}
