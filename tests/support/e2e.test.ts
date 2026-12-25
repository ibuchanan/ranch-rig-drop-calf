import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { repo, scratchRoots } from "./e2e.ts";

describe("scratch roots", () => {
  const scratchRoot = scratchRoots();
  let created = "";

  test("creates a tmp_rovo_ directory under the repository's .scratch", () => {
    created = scratchRoot("support");
    expect(dirname(created)).toBe(join(repo, ".scratch"));
    expect(basename(created)).toStartWith("tmp_rovo_support_");
    expect(existsSync(created)).toBe(true);
  });

  test("removes the previous test's roots after it finishes", () => {
    expect(created).not.toBe("");
    expect(existsSync(created)).toBe(false);
  });
});
