import { expect, spyOn, test } from "bun:test";
import { dag } from "@dagger.io/dagger";
import {
  DOCS_COMMAND,
  DOCS_CONFIGS,
  DOCS_TEMPLATE,
  docsLinting,
} from "../../src/capabilities/docs.ts";
import { buildProject } from "../../src/composition/profiles.ts";
import {
  updateCapabilities,
  validateCapabilities,
} from "../../src/core/capability.ts";
import { createBlueprint } from "../../src/core/project.ts";
import { TOOL_VERSIONS } from "../../src/core/versions.ts";
import { DropCalf } from "../../src/index.ts";
import { runInit, verb } from "../support/capability-fixtures.ts";
import { mockContainer } from "../support/container-source.ts";
import { isBunKind } from "../support/kinds.ts";
import { mockDirectory, mockModuleSource } from "../support/module-source.ts";
import { templateFiles } from "../support/templates-source.ts";

test("docs template paths do not overlap other generated files", () => {
  for (const kind of ["library", "forge-app", "tool", "agent-skill"]) {
    const generated = new Set([
      "package.json",
      ...buildProject(kind, "sample", "tester", "", [], [], "all").files.keys(),
    ]);
    for (const path of templateFiles("docs").keys())
      expect(generated.has(path)).toBe(false);
  }
});

test("the docs tree carries a config for each tool lint:docs runs", () => {
  // Matched by shape, not by name or content: the configs are template
  // territory. What is load-bearing is that both tools find one here.
  const paths = [...templateFiles("docs").keys()];
  expect(paths.some((path) => /^\.cspell\.jsonc?$/.test(path))).toBe(true);
  expect(paths.some((path) => /^\.markdownlint-cli2\.jsonc?$/.test(path))).toBe(
    true,
  );
});

test("every kind lints its seeded docs with cspell and markdownlint-cli2", () => {
  for (const kind of ["library", "forge-app", "tool", "agent-skill"]) {
    const { packageJson } = buildProject(kind, "sample", "tester");
    expect(packageJson.scripts["lint:docs"]).toBe(
      'markdownlint-cli2 "**/*.md" && cspell lint "**/*.md"',
    );
    expect(packageJson.devDependencies.cspell).toBe(TOOL_VERSIONS.cspell);
    expect(packageJson.devDependencies["markdownlint-cli2"]).toBe(
      TOOL_VERSIONS.markdownlintCli2,
    );
  }
});

test("init declares its template tree and selected tools without authoring docs", () => {
  const capability = docsLinting();
  const project = createBlueprint("sample", "", "tester");
  if (typeof capability.init !== "function") throw new Error("missing init");
  runInit(capability, project);
  expect(project.templates.map((template) => template.path)).toEqual([
    DOCS_TEMPLATE,
  ]);
  expect(project.files.size).toBe(0);
  expect(project.packageJson.scripts["lint:docs"]).toBe(DOCS_COMMAND);
  expect(project.packageJson.devDependencies).toEqual({
    cspell: TOOL_VERSIONS.cspell,
    "markdownlint-cli2": TOOL_VERSIONS.markdownlintCli2,
  });
});

test("update maintains only docs tools and script, preserving owner words, prose, configs and lockfiles", async () => {
  const input = mockDirectory(
    new Map([
      [
        "package.json",
        JSON.stringify({
          name: "owner",
          scripts: { "lint:docs": "owner command", lint: "owner lint" },
          devDependencies: {
            cspell: "0.0.1",
            "markdownlint-cli2": "0.0.1",
            owner: "1",
          },
          dependencies: { keep: "1" },
          custom: { keep: true },
        }),
      ],
      [
        ".cspell.jsonc",
        '{\r\n  // owner vocabulary\r\n  "words": ["myprojectword"]\r\n}\r\n',
      ],
      [".markdownlint-cli2.jsonc", "owner config, even if invalid"],
      ["DEVELOPMENT.md", "# Owner workflow\r\n"],
      ["docs/tutorials/tutorial.md", "# Written tutorial\n"],
      ["specs/spec.md", "# Actual spec\n"],
      ["bun.lock", "owner lock"],
    ]),
  );
  const before = [...input.files];
  const capability = docsLinting();
  const output = await updateCapabilities(input, [capability]);
  expect(JSON.parse(await output.file("package.json").contents())).toEqual({
    name: "owner",
    scripts: { "lint:docs": DOCS_COMMAND, lint: "owner lint" },
    devDependencies: {
      cspell: TOOL_VERSIONS.cspell,
      "markdownlint-cli2": TOOL_VERSIONS.markdownlintCli2,
      owner: "1",
    },
    dependencies: { keep: "1" },
    custom: { keep: true },
  });
  for (const [path, text] of input.files)
    if (path !== "package.json")
      expect(await output.file(path).contents()).toBe(text);
  expect([...input.files]).toEqual(before);
  expect(await updateCapabilities(output, [capability])).toBe(output);
});

const DOC_KINDS = ["library", "forge-app", "tool", "agent-skill"];

/** The folders DEVELOPMENT.md documents, in order, by kind. */
const SHARED_LAYOUT = [".atlassian/", "src/", "docs/", "specs/", "dist/"];
const KIND_LAYOUT: Record<string, string[]> = {
  library: [...SHARED_LAYOUT, "tests/", "scripts/"],
  "forge-app": [...SHARED_LAYOUT, "test/", "scripts/"],
  tool: [...SHARED_LAYOUT, "tests/"],
  "agent-skill": [...SHARED_LAYOUT, "tests/", "skills/"],
};

/** Descriptions only some kinds' layouts carry. */
const KIND_LAYOUT_NOTES: Record<string, string[]> = {
  "forge-app": [
    "Forge app tests (Vitest)",
    "Forge setup and deployment helpers",
  ],
};

/** Run `scenario` against a freshly initialized project of `kind`, with module sources mocked. */
async function withInitialized(
  kind: string,
  scenario: (fixture: {
    module: DropCalf;
    initialized: Awaited<ReturnType<DropCalf["init"]>>;
  }) => Promise<void>,
) {
  const source = mockModuleSource();
  const empty = spyOn(dag, "directory").mockImplementation(() =>
    mockDirectory(),
  );
  try {
    const module = new DropCalf();
    const initialized = await module.init(
      mockDirectory(),
      kind,
      "tester",
      "sample",
    );
    await scenario({ module, initialized });
  } finally {
    empty.mockRestore();
    source.mockRestore();
  }
}

/** The guide as a kind's package manager phrases it. */
const guideFor = (kind: string, text: string) =>
  isBunKind(kind)
    ? text
        .replaceAll("npm install", "bun install")
        .replaceAll("npm run", "bun run")
    : text;

test.each(DOC_KINDS)("%s composed init seeds every docs template", (kind) =>
  withInitialized(kind, async ({ initialized }) => {
    const templates = new Map([
      ...templateFiles("docs"),
      ...(kind === "forge-app" ? templateFiles("docs-forge") : []),
    ]);
    for (const [path, text] of templates) {
      const actual = await initialized.file(path).contents();
      // DEVELOPMENT.md gains a repository-layout section after its selected template.
      if (path === "DEVELOPMENT.md") {
        expect(actual.startsWith(guideFor(kind, text))).toBe(true);
        expect(actual.includes("Fence Rider")).toBe(kind === "forge-app");
      } else expect(actual).toBe(text);
    }
  }),
);

test.each(DOC_KINDS)(
  "%s DEVELOPMENT.md documents the repository layout for its kind",
  (kind) =>
    withInitialized(kind, async ({ initialized }) => {
      const development = await initialized.file("DEVELOPMENT.md").contents();
      expect(development).toContain("## Repository layout\n");
      const bullets = development
        .split("## Repository layout\n")[1]
        ?.trim()
        .split("\n");
      expect(
        bullets?.map((line) => line.match(/^- `([^`]+)`: .+\.$/)?.[1]),
      ).toEqual(KIND_LAYOUT[kind]);
      for (const description of [
        "`specs/`: Specifications and reference material; excluded from Biome checks.",
        "`dist/`: Build output; ignored by Git and excluded from Biome checks.",
        ...(KIND_LAYOUT_NOTES[kind] ?? []),
      ])
        expect(development).toContain(description);
    }),
);

test.each(DOC_KINDS)(
  "%s update preserves owner edits to docs and restores tooling policy",
  (kind) =>
    withInitialized(kind, async ({ module, initialized }) => {
      const pkg = JSON.parse(await initialized.file("package.json").contents());
      pkg.scripts["lint:docs"] = "owner command";
      pkg.devDependencies.cspell = "0.0.1";
      pkg.devDependencies["markdownlint-cli2"] = "0.0.1";
      let edited = initialized.withNewFile("package.json", JSON.stringify(pkg));
      for (const path of templateFiles("docs").keys())
        edited = edited.withNewFile(path, `owner bytes: ${path}\r\n`);
      const output = await module.update(edited, kind);
      for (const path of templateFiles("docs").keys())
        expect(await output.file(path).contents()).toBe(
          `owner bytes: ${path}\r\n`,
        );
      const updated = JSON.parse(await output.file("package.json").contents());
      expect(updated.scripts["lint:docs"]).toBe(DOCS_COMMAND);
      expect(updated.devDependencies.cspell).toBe(TOOL_VERSIONS.cspell);
      expect(updated.devDependencies["markdownlint-cli2"]).toBe(
        TOOL_VERSIONS.markdownlintCli2,
      );
      expect(await module.update(output, kind)).toBe(output);
    }),
);

test.each(DOC_KINDS)(
  "%s update leaves intentionally deleted docs deleted",
  (kind) =>
    withInitialized(kind, async ({ module, initialized }) => {
      let deleted = initialized;
      for (const path of templateFiles("docs").keys())
        deleted = deleted.withoutFile(path);
      expect(await module.update(deleted, kind)).toBe(deleted);
    }),
);

test("Forge eval selection includes prompts only when selected", async () => {
  const source = mockModuleSource();
  const empty = spyOn(dag, "directory").mockImplementation(() =>
    mockDirectory(),
  );
  try {
    const module = new DropCalf();
    for (const selected of [false, true]) {
      const initialized = await module.init(
        mockDirectory(),
        "forge-app",
        "tester",
        "sample",
        "",
        selected ? ["evals"] : [],
      );
      const development = await initialized.file("DEVELOPMENT.md").contents();
      expect(
        development.includes("- `prompts/`: Prompt templates for evaluations."),
      ).toBe(selected);
    }
  } finally {
    empty.mockRestore();
    source.mockRestore();
  }
});

test("validation uses selected tools and content-free commands with a read-only repository", async () => {
  const input = mockDirectory(
    new Map([
      ...templateFiles("docs"),
      ["README.md", "bad spelling and Markdown"],
      ["package.json", "invalid package"],
    ]),
  );
  const before = [...input.files];
  const { commands, mounts, mounted, spy } = mockContainer();
  try {
    expect(await validateCapabilities(input, [docsLinting()])).toEqual([
      { capability: "docs", status: "validated" },
    ]);
    expect(commands).toEqual([
      [
        "bun",
        "add",
        "--ignore-scripts",
        `cspell@${TOOL_VERSIONS.cspell}`,
        `markdownlint-cli2@${TOOL_VERSIONS.markdownlintCli2}`,
      ],
      [
        "bun",
        "run",
        "--no-install",
        "/tools/node_modules/markdownlint-cli2/markdownlint-cli2-bin.mjs",
        "--config",
        DOCS_CONFIGS[0],
        "--no-globs",
        "**/*.md",
        "#**",
      ],
      [
        "bun",
        "run",
        "--no-install",
        "/tools/node_modules/cspell/bin.mjs",
        "lint",
        "--config",
        DOCS_CONFIGS[1],
        "--no-config-search",
        "--no-must-find-files",
        "--no-progress",
        "--exclude",
        "**",
        "**/*.md",
      ],
    ]);
    expect(mounts).toEqual([{ path: "/repo", readOnly: true }]);
    expect(mounted).toEqual([input]);
    expect([...input.files]).toEqual(before);
  } finally {
    spy.mockRestore();
  }
});

test("validation skips an absent pair and fails a partial pair before installing tools", async () => {
  const container = spyOn(dag, "container").mockImplementation(() => {
    throw new Error("must not install");
  });
  try {
    expect(await verb(docsLinting(), "validate")(mockDirectory())).toEqual({
      status: "skipped",
      reason: ".markdownlint-cli2.jsonc and .cspell.jsonc are missing",
    });
    for (const path of DOCS_CONFIGS) {
      const result = await verb(
        docsLinting(),
        "validate",
      )(mockDirectory(new Map([[path, "{}"]])));
      expect(result.status).toBe("failed");
      expect("reason" in result && result.reason).toContain(
        path === DOCS_CONFIGS[0] ? DOCS_CONFIGS[1] : DOCS_CONFIGS[0],
      );
    }
    expect(container).not.toHaveBeenCalled();
  } finally {
    container.mockRestore();
  }
});

test("validation reports tool diagnostics without changing config", async () => {
  const input = mockDirectory(templateFiles("docs"));
  const failure = Object.assign(new Error("exec failed"), {
    stdout: "configuration load",
    stderr: "Unable to parse JSONC content",
  });
  const { spy } = mockContainer({ failure });
  try {
    expect(await validateCapabilities(input, [docsLinting()])).toEqual([
      {
        capability: "docs",
        status: "failed",
        reason:
          "docs: validation execution failed: configuration load\nUnable to parse JSONC content",
      },
    ]);
  } finally {
    spy.mockRestore();
  }
});
