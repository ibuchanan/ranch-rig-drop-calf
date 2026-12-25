import { expect, spyOn, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { type Directory, dag } from "@dagger.io/dagger";
import { release } from "../../src/capabilities/release.ts";
import { resolveProfile } from "../../src/composition/profiles.ts";
import {
  updateCapabilities,
  validateCapabilities,
} from "../../src/core/capability.ts";
import {
  buildProject,
  capabilityOf,
  kinds,
} from "../support/capability-fixtures.ts";
import { mockDirectory, mockModuleSource } from "../support/module-source.ts";

const root = resolve(import.meta.dir, "../..");

/** specs/07 §1: these kinds expose `scripts.release`; `forge-app` does not. */
const RELEASE_KINDS = ["agent-skill", "library", "tool"];

test.each(kinds)("%s release wiring matches specs/07 per kind", (kind) => {
  const releases = RELEASE_KINDS.includes(kind);
  const selected = resolveProfile(kind);
  const project = buildProject(kind, "sample", "tester");
  const scripts = project.packageJson.scripts;
  expect(selected.some((capability) => capability.name === "release")).toBe(
    releases,
  );
  expect(scripts.release).toBe(
    releases ? "bash scripts/release.sh" : undefined,
  );
  expect(Boolean(scripts["release:check"])).toBe(releases);
  expect(scripts["release:prepare"]).toBeUndefined();
  expect(scripts["release:publish"]).toBeUndefined();
  expect(
    project.templates.some((template) => template.path === "templates/release"),
  ).toBe(releases);
  expect(
    selected
      .filter(
        (capability) =>
          capability.packageJson?.seed?.devDependencies?.["git-cliff"],
      )
      .map((capability) => capability.name),
  ).toEqual(["changelog"]);
});

test.each(RELEASE_KINDS)(
  "%s release script renders its package manager and declared release files",
  async (kind) => {
    const source = mockModuleSource();
    try {
      const output = await updateCapabilities(
        mockDirectory(
          new Map([
            ["package.json", JSON.stringify({ version: "0.1.0", scripts: {} })],
          ]),
        ),
        [capabilityOf(kind, "release")],
      );
      const script = await output.file("scripts/release.sh").contents();
      expect(script).not.toMatch(/@[A-Z_]+@/);
      if (kind === "library") {
        expect(script).toContain('bun run --bun npm version "$version"');
        expect(script).toContain(
          "git add -- package.json package-lock.json CHANGELOG.md",
        );
        expect(script).toContain("npm run release:check");
      } else {
        expect(script).toContain("jq --arg version");
        expect(script).toContain("git add -- package.json CHANGELOG.md");
        expect(script).not.toContain("package-lock.json");
        expect(script).toContain("bun run release:check");
      }
    } finally {
      source.mockRestore();
    }
  },
);

test.each(["library", "tool", "agent-skill"])(
  "%s selects a required one-command release with one git-cliff owner",
  (kind) => {
    const selected = resolveProfile(kind);
    const project = buildProject(kind, "sample", "tester");
    const index = selected.findIndex(
      (capability) => capability.name === "release",
    );
    expect(selected[index - 1]?.name).toBe("changelog");
    expect(selected[index]?.selection).toBeUndefined();
    expect(project.packageJson.scripts.release).toBe("bash scripts/release.sh");
    expect(project.packageJson.scripts["release:prepare"]).toBeUndefined();
    expect(project.packageJson.scripts["release:publish"]).toBeUndefined();
    const manager = ["tool", "agent-skill"].includes(kind) ? "bun" : "npm";
    expect(project.packageJson.scripts["release:check"]).toBe(
      [
        `${manager} run test`,
        `${manager} run typecheck`,
        ...(kind === "library" ? [`${manager} run pack:check`] : []),
      ].join(" && "),
    );
    expect(project.templates.map((template) => template.path)).toContain(
      "templates/release",
    );
    expect(
      selected
        .filter(
          (capability) =>
            capability.packageJson?.seed?.devDependencies?.["git-cliff"],
        )
        .map((capability) => capability.name),
    ).toEqual(["changelog"]);
    expect(() => resolveProfile(kind, [], ["release"])).toThrow();
  },
);

test("update maintains helpers and release command but preserves owner checks and release files", async () => {
  const source = mockModuleSource();
  try {
    const input = mockDirectory(
      new Map([
        [
          "package.json",
          JSON.stringify({
            version: "0.1.0",
            scripts: {
              release: "old",
              "release:check": "owner-check",
              custom: "owner",
            },
            devDependencies: { "git-cliff": "99.0.0" },
          }),
        ],
        ["scripts/release.sh", "owner edit"],
        ["cliff.toml", "# owner policy"],
        ["CHANGELOG.md", "owner notes"],
        ["package-lock.json", "owner lock"],
      ]),
    );
    const output = await updateCapabilities(input, [
      release({ library: true }),
    ]);
    const script = await output.file("scripts/release.sh").contents();
    expect(script).toContain('npm version "$version"');
    expect(script).toContain(
      "git add -- package.json package-lock.json CHANGELOG.md",
    );
    expect(script).not.toMatch(/@[A-Z_]+@/);
    const pkg = JSON.parse(await output.file("package.json").contents());
    expect(pkg.scripts.release).toBe("bash scripts/release.sh");
    expect(pkg.scripts["release:check"]).toBe("owner-check");
    expect(pkg.scripts.custom).toBe("owner");
    expect(pkg.version).toBe("0.1.0");
    expect(pkg.devDependencies["git-cliff"]).toBe("99.0.0");
    for (const path of ["cliff.toml", "CHANGELOG.md", "package-lock.json"])
      expect(await output.file(path).contents()).toBe(
        await input.file(path).contents(),
      );
    expect(await updateCapabilities(output, [release({ library: true })])).toBe(
      output,
    );
    const empty = mockDirectory();
    expect(await updateCapabilities(empty, [release()])).toBe(empty);
  } finally {
    source.mockRestore();
  }
});

test("adoption fills a missing release check without deleting custom legacy commands", async () => {
  const source = mockModuleSource();
  try {
    const input = mockDirectory(
      new Map([
        [
          "package.json",
          JSON.stringify({
            scripts: { "release:prepare": "custom-old-workflow" },
          }),
        ],
      ]),
    );
    const output = await updateCapabilities(input, [release()]);
    const pkg = JSON.parse(await output.file("package.json").contents());
    expect(pkg.scripts["release:check"]).toBe(
      "npm run test && npm run typecheck",
    );
    expect(pkg.scripts["release:prepare"]).toBe("custom-old-workflow");
  } finally {
    source.mockRestore();
  }
});

test("project release requirement covers the kinds that select release, not forge-app", () => {
  const spec = readFileSync(join(root, "specs/07-project-release.md"), "utf8");
  expect(spec).toContain(
    "Every newly generated `library`, `tool`, and `agent-skill` repository must",
  );
  expect(spec).toContain("expose `scripts.release`.");
});

test("release guide covers the kinds that select release, not forge-app", () => {
  const guide = readFileSync(
    join(root, "docs/how-to/release-project.md"),
    "utf8",
  );
  expect(guide).toContain(
    "Use this procedure for `library`, `tool`, and `agent-skill` repositories",
  );
});

test("standalone release validation cannot read files or invoke tools", async () => {
  const directory = new Proxy({} as Directory, {
    get() {
      throw new Error("unexpected file access");
    },
  });
  const container = spyOn(dag, "container").mockImplementation(() => {
    throw new Error("unexpected tools");
  });
  try {
    expect(
      (await validateCapabilities(directory, [release()]))[0]?.status,
    ).toBe("skipped");
    expect(container).not.toHaveBeenCalled();
  } finally {
    container.mockRestore();
  }
});
