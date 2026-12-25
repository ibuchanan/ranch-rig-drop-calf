import { expect, test } from "bun:test";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { scratchRoots, validation } from "../support/e2e.ts";

const scratchRoot = scratchRoots();
const report = (directory: string) =>
  validation(directory, "forge-app", "forge-manifest");
// This covers the credential prerequisite, not authenticated Forge acceptance.
// No host credentials are read or forwarded implicitly.
test("Dagger Forge lint reports its authentication requirement without changing input", () => {
  const root = scratchRoot("forge_manifest");
  mkdirSync(join(root, "src"));
  const source =
    "export const handler = () => ({ statusCode: 200, body: 'ok' });\n";
  const manifest = `# Owner settings
app:
  id: ari:cloud:ecosystem::app/00000000-0000-4000-8000-000000000000
  runtime:
    name: 'nodejs22.x' # owner runtime
    memoryMB: 512
modules:
  function:
    - key: handler
      handler: index.handler
  webtrigger:
    - key: webhook
      function: handler
permissions:
  scopes: []
`;
  writeFileSync(join(root, "src/index.js"), source);
  writeFileSync(join(root, "package.json"), '{"private":true}');
  writeFileSync(join(root, "manifest.yml"), manifest);
  writeFileSync(join(root, ".nvmrc"), "24\n");
  const result = report(root);
  expect(result.status, result.reason).toBe("failed");
  expect(result.reason).toContain(
    "supply both --forge-email and --forge-api-token",
  );
  expect(readFileSync(join(root, "manifest.yml"), "utf8")).toBe(manifest);
  expect(readFileSync(join(root, "src/index.js"), "utf8")).toBe(source);
  expect(readFileSync(join(root, ".nvmrc"), "utf8")).toBe("24\n");
  rmSync(join(root, "manifest.yml"));
  expect(report(root)).toEqual({
    capability: "forge-manifest",
    status: "skipped",
    reason: "manifest.yml is missing",
  });
}, 600_000);
