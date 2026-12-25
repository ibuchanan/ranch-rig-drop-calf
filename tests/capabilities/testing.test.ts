import { expect, test } from "bun:test";
import { BUN_TEST_SCRIPTS } from "../../src/capabilities/bun-testing.ts";
import { CHECK_COMMAND, LINT_COMMAND } from "../../src/capabilities/lint.ts";
import { buildProject } from "../../src/composition/profiles.ts";
import { TOOL_VERSIONS } from "../../src/core/versions.ts";
import { templateFiles } from "../support/templates-source.ts";

test("Forge apps expose Vitest test, watch and coverage commands on an empty starter", () => {
  const { packageJson } = buildProject("forge-app", "sample", "tester");
  expect(packageJson.scripts.test).toBe("vitest run --passWithNoTests");
  expect(packageJson.scripts["test:watch"]).toBe(
    "vitest watch --passWithNoTests",
  );
  expect(packageJson.scripts["test:coverage"]).toBe(
    "vitest run --coverage --passWithNoTests",
  );
  expect(packageJson.devDependencies.vitest).toBe(TOOL_VERSIONS.vitest);
  expect(packageJson.devDependencies["@vitest/coverage-v8"]).toBe(
    TOOL_VERSIONS.vitest,
  );
});

test("Forge pre-push checks reach the typecheck command through lint", () => {
  const { scripts } = buildProject("forge-app", "sample", "tester").packageJson;
  const hooks = Bun.YAML.parse(
    templateFiles("git-hooks").get("lefthook.yml") ?? "",
  ) as {
    "pre-push": { commands: { check: { run: string } } };
    lint?: unknown;
  };
  expect(hooks["pre-push"].commands.check.run).toBe("npm run check");
  expect(scripts.check).toBe(CHECK_COMMAND);
  expect(scripts.lint).toBe(LINT_COMMAND);
  expect(hooks.lint).toBeUndefined();
  expect(scripts["lint:check:typecheck"]).toBe("npm run typecheck");
  expect(scripts.typecheck).toBe(
    "tsc --project tsconfig.typecheck.json --noEmit",
  );
});

test("only Forge apps declare a Vitest template, without embedding config in the blueprint", () => {
  const forge = buildProject("forge-app", "sample", "tester");
  expect(forge.templates.map((template) => template.path)).toContain(
    "templates/vitest",
  );
  expect(forge.files.has("vitest.config.ts")).toBe(false);
  for (const kind of ["library", "tool", "agent-skill"]) {
    expect(
      buildProject(kind, "sample", "tester").templates.map(
        (template) => template.path,
      ),
    ).not.toContain("templates/vitest");
  }
});

test.each(["library", "tool", "agent-skill"])(
  "%s seeds Bun test scripts without a runner dependency or config",
  (kind) => {
    const { packageJson, files } = buildProject(kind, "sample", "tester");
    expect(packageJson.scripts).toMatchObject(BUN_TEST_SCRIPTS);
    expect(packageJson.devDependencies.vitest).toBeUndefined();
    expect(files.has("vitest.config.ts")).toBe(false);
    expect(files.has("bunfig.toml")).toBe(false);
  },
);
