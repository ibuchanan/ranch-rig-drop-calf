import { expect, spyOn, test } from "bun:test";
import { type Directory, dag } from "@dagger.io/dagger";
import { parse } from "yaml";
import { CHECK_COMMAND } from "../../src/capabilities/lint.ts";
import { packageCheck } from "../../src/capabilities/package-check.ts";
import { resolveProfile } from "../../src/composition/profiles.ts";
import {
  updateCapabilities,
  validateCapabilities,
} from "../../src/core/capability.ts";
import { DropCalf } from "../../src/index.ts";
import { buildProject, noOpReasons } from "../support/capability-fixtures.ts";
import { mockDirectory, mockModuleSource } from "../support/module-source.ts";

test("generated library includes package checks in check and pre-push delegates to it", async () => {
  const source = mockModuleSource();
  const empty = spyOn(dag, "directory").mockImplementation(() =>
    mockDirectory(),
  );
  try {
    const output = await new DropCalf().init(
      mockDirectory(),
      "library",
      "tester",
      "sample",
    );
    expect(await output.exists("scripts/pack-check.sh")).toBe(true);
    const pkg = JSON.parse(await output.file("package.json").contents());
    expect(pkg.scripts.check).toBe(CHECK_COMMAND);
    expect(pkg.scripts["pack:check"]).toBe(
      "npm run build && sh scripts/pack-check.sh",
    );
    const hooks = parse(await output.file("lefthook.yml").contents());
    expect(hooks["pre-push"].commands).toEqual({
      check: { run: "npm run check" },
    });
  } finally {
    empty.mockRestore();
    source.mockRestore();
  }
});

test("update restores the owned checker script while preserving owner configuration and publishing metadata", async () => {
  const source = mockModuleSource();
  const empty = spyOn(dag, "directory").mockImplementation(() =>
    mockDirectory(),
  );
  try {
    const module = new DropCalf();
    const initialized = await module.init(
      mockDirectory(),
      "library",
      "tester",
      "sample",
    );
    const pkg = JSON.parse(await initialized.file("package.json").contents());
    const owner = {
      main: "owner/index.cjs",
      types: "owner/index.d.cts",
      exports: { ".": "./owner/index.cjs", "./extra": "./owner/extra.js" },
      files: ["owner"],
      sideEffects: ["./owner/register.js"],
      peerDependencies: { react: "^19" },
      engines: { node: ">=22" },
    };
    Object.assign(pkg, owner);
    pkg.scripts["pack:check"] = "old command";
    const input = initialized
      .withNewFile("package.json", JSON.stringify(pkg))
      .withNewFile("scripts/pack-check.sh", "old checker")
      .withNewFile(".attw.json", '{"profile":"node16"}\n')
      .withNewFile("lefthook.yml", "# owner hooks\n");
    const output = await module.update(input, "library");
    expect(await output.file("scripts/pack-check.sh").contents()).toBe(
      await initialized.file("scripts/pack-check.sh").contents(),
    );
    const updated = JSON.parse(await output.file("package.json").contents());
    expect(updated).toMatchObject(owner);
    expect(updated.scripts["pack:check"]).toBe(
      "npm run build && sh scripts/pack-check.sh",
    );
    expect(await output.file(".attw.json").contents()).toBe(
      '{"profile":"node16"}\n',
    );
    expect(await output.file("lefthook.yml").contents()).toBe(
      "# owner hooks\n",
    );
    expect(await module.update(output, "library")).toBe(output);
  } finally {
    empty.mockRestore();
    source.mockRestore();
  }
});

test("standalone package-check validation skips artifact work without repository or tool access", async () => {
  const capability = packageCheck();
  const input = new Proxy({} as Directory, {
    get() {
      throw new Error("must not inspect artifacts");
    },
  });
  const container = spyOn(dag, "container").mockImplementation(() => {
    throw new Error("must not run tools");
  });
  try {
    const result = await validateCapabilities(input, [capability]);
    expect(result[0]?.status).toBe("skipped");
    expect(noOpReasons([capability])).toEqual([
      {
        capability: "package-check",
        verb: "validate",
        reason: expect.stringContaining("fresh build artifacts"),
      },
    ]);
    expect(container).not.toHaveBeenCalled();
  } finally {
    container.mockRestore();
  }
});

test("update creates the checker script, not owner configuration", async () => {
  const source = mockModuleSource();
  try {
    const capability = packageCheck();
    const input = mockDirectory(new Map([["package.json", "{}"]]));
    const output = await updateCapabilities(input, [capability]);
    expect(await output.exists("scripts/pack-check.sh")).toBe(true);
    expect(await output.exists(".attw.json")).toBe(false);
    expect(await updateCapabilities(output, [capability])).toBe(output);
  } finally {
    source.mockRestore();
  }
});

test("only libraries select package-check and seed its command and exact checker pins", () => {
  for (const kind of ["library", "forge-app", "tool", "agent-skill"]) {
    const selected = resolveProfile(kind).map((capability) => capability.name);
    const { scripts, devDependencies } = buildProject(
      kind,
      "sample",
      "tester",
    ).packageJson;
    if (kind === "library") {
      expect(selected).toContain("package-check");
      expect(scripts["pack:check"]).toContain("npm run build &&");
      expect(devDependencies.publint).toMatch(/^\d+\.\d+\.\d+$/);
      expect(devDependencies["@arethetypeswrong/cli"]).toMatch(
        /^\d+\.\d+\.\d+$/,
      );
    } else {
      expect(selected).not.toContain("package-check");
      expect(scripts["pack:check"]).toBeUndefined();
      expect(devDependencies.publint).toBeUndefined();
      expect(devDependencies["@arethetypeswrong/cli"]).toBeUndefined();
    }
  }
});
