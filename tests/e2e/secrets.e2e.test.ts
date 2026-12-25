import { expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { FORGE_SECRETS_SCRIPTS } from "../../src/capabilities/secrets.ts";
import { daggerCall, scratchRoots, validation } from "../support/e2e.ts";

const scratchRoot = scratchRoots();

test("Dagger secrets seed, owner edits, validation and idempotent update", () => {
  const root = scratchRoot("secrets_e2e");
  const empty = join(root, "empty");
  const seed = join(root, "seed");
  const first = join(root, "first");
  const second = join(root, "second");
  mkdirSync(empty);
  daggerCall(
    "init",
    "--directory",
    empty,
    "--kind",
    "forge-app",
    "--owner",
    "tester",
    "--package-name",
    "sample",
    "export",
    "--path",
    seed,
  );
  expect(existsSync(join(seed, "scripts/env-var.sh"))).toBe(false);
  expect(existsSync(join(seed, "forge-variable-keys.json"))).toBe(false);
  const config = `${readFileSync(join(seed, "secretspec.toml"), "utf8")}API_TOKEN = { required = true }\n[scopes.runtime]\nsecrets = ["API_TOKEN"]\n`;
  writeFileSync(join(seed, "secretspec.toml"), config);
  const validate = () => validation(seed, "forge-app", "secrets");
  expect(validate()).toEqual({
    capability: "secrets",
    status: "validated",
  });
  writeFileSync(
    join(seed, "secretspec.toml"),
    `${config}[scopes.manifest]\nsecrets = ["MISSING"]\n`,
  );
  expect(validate()).toMatchObject({
    status: "failed",
    reason: expect.stringContaining("not declared"),
  });
  writeFileSync(join(seed, "secretspec.toml"), config);
  writeFileSync(
    join(seed, "package.json"),
    '{"scripts":{"forge:deploy":"old","custom":"keep"}}\n',
  );
  daggerCall(
    "update",
    "--directory",
    seed,
    "--kind",
    "forge-app",
    "export",
    "--path",
    first,
  );
  daggerCall(
    "update",
    "--directory",
    first,
    "--kind",
    "forge-app",
    "export",
    "--path",
    second,
  );
  execFileSync("diff", ["-qr", first, second], { stdio: "pipe" });
  for (const directory of [first, second]) {
    expect(readFileSync(join(directory, "secretspec.toml"), "utf8")).toBe(
      config,
    );
    expect(
      JSON.parse(readFileSync(join(directory, "package.json"), "utf8")).scripts,
    ).toMatchObject({ ...FORGE_SECRETS_SCRIPTS, custom: "keep" });
  }
}, 240_000);
