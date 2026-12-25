import { expect, test } from "bun:test";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { scratchRoots, validation } from "../support/e2e.ts";

const scratchRoot = scratchRoots();
const report = (directory: string) =>
  validation(directory, "agent-skill", "docs");

test("Dagger docs validation loads owner configs without linting or fixing content", () => {
  const root = scratchRoot("docs_e2e");
  const markdownPath = join(root, ".markdownlint-cli2.jsonc");
  const spellingPath = join(root, ".cspell.jsonc");
  const markdown =
    '{"globs":["**/*.md"],"fix":true,"config":{"MD013":false}}\n';
  const spelling =
    '{"version":"0.2","words":["myprojectword"],"language":"en-GB"}\n';
  const content = "BADDDDD words\n## broken heading\n";
  writeFileSync(markdownPath, markdown);
  writeFileSync(spellingPath, spelling);
  writeFileSync(join(root, "README.md"), content);
  const accepted = report(root);
  expect(accepted.status, accepted.reason).toBe("validated");
  expect(readFileSync(markdownPath, "utf8")).toBe(markdown);
  expect(readFileSync(spellingPath, "utf8")).toBe(spelling);
  expect(readFileSync(join(root, "README.md"), "utf8")).toBe(content);
  for (const [path, contents, diagnostic] of [
    [markdownPath, "{", "parse"],
    [spellingPath, "{", "parse"],
    [markdownPath, '{"config":{"extends":"./missing.json"}}', "missing.json"],
    [spellingPath, '{"import":["./missing.json"]}', "missing.json"],
  ] as const) {
    writeFileSync(markdownPath, markdown);
    writeFileSync(spellingPath, spelling);
    writeFileSync(path, contents);
    const broken = report(root);
    expect(broken.status, broken.reason).toBe("failed");
    expect(broken.reason).toContain(diagnostic);
    expect(readFileSync(path, "utf8")).toBe(contents);
    expect(readFileSync(join(root, "README.md"), "utf8")).toBe(content);
  }
  rmSync(markdownPath);
  expect(report(root)).toEqual({
    capability: "docs",
    status: "failed",
    reason: ".markdownlint-cli2.jsonc is missing",
  });
  rmSync(spellingPath);
  expect(report(root).status).toBe("skipped");
}, 900_000);
