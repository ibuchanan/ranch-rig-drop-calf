import { afterEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { dag } from "@dagger.io/dagger";
import { mockModuleSource } from "./module-source.ts";
import { templateFiles } from "./templates-source.ts";

const onDisk = (path: string) =>
  readFileSync(join(import.meta.dir, "../..", path), "utf8");

describe("template folders", () => {
  test("reads every file in a templates/ folder by name", () => {
    expect(templateFiles("docs/docs/how-to")).toEqual(
      new Map([["how-to.md", onDisk("templates/docs/docs/how-to/how-to.md")]]),
    );
  });
});

describe("mock module source", () => {
  let restore = () => {};
  afterEach(() => restore());

  test("resolves any templates/ folder from disk", async () => {
    const mock = mockModuleSource();
    restore = () => mock.mockRestore();
    const source = dag.currentModule().source();
    expect(
      await source
        .directory("templates/docs/docs/how-to")
        .file("how-to.md")
        .contents(),
    ).toBe(onDisk("templates/docs/docs/how-to/how-to.md"));
    expect(await source.file("templates/bun/bunfig.toml").contents()).toBe(
      onDisk("templates/bun/bunfig.toml"),
    );
  });
});
