import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const script = new URL("../../scripts/drop-calf-init.sh", import.meta.url)
  .pathname;
const name = "drop-calf-engine-v1.0.0-beta.33";
const apple = `container+apple://${name}`;

function runBootstrap(state: string, runner = "") {
  mkdirSync(".scratch", { recursive: true });
  const bin = mkdtempSync(".scratch/tmp_rovo_bootstrap_");
  const commands = {
    uname: '[[ "$1" == -m ]] && echo arm64',
    dagger: `case "$1" in
      version) echo v1.0.0-beta.33+01502c46;;
      call) printf 'init: %s %s\\n' "$DAGGER_ENGINE" "$DAGGER_NO_NAG";;
      *) exit 2;;
    esac`,
    container: `case "$*" in
      'list --quiet')
        if [[ "$STATE" == fresh && ! -f service ]]; then exit 1; fi
        if [[ "$STATE" == running || -f running ]]; then echo '${name}'; fi;;
      'list --all --quiet') if [[ "$STATE" == stopped ]]; then echo '${name}'; fi;;
      'system start --enable-kernel-install --timeout 60') echo service-start; touch service;;
      'start ${name}') echo engine-start; touch running;;
      'run -d --name ${name} --cpus 4 --memory 8G --cap-add ALL --kernel-arg sysctl.net.ipv4.ip_forward=1 registry.dagger.io/engine:v1.0.0-beta.33')
        echo engine-create; if [[ "$STATE" != crashed ]]; then touch running; fi;;
      'exec ${name} test -S /run/dagger/engine.sock')
        [[ "$STATE" == running || -f running ]];;
      *) exit 2;;
    esac`,
  };
  try {
    for (const [command, body] of Object.entries(commands)) {
      writeFileSync(join(bin, command), `#!/bin/bash\n${body}\n`, {
        mode: 0o755,
      });
    }
    return Bun.spawnSync(["/bin/bash", script, "tool"], {
      cwd: bin,
      env: {
        PATH: `${process.cwd()}/${bin}:/usr/bin:/bin`,
        STATE: state,
        DAGGER_ENGINE: runner,
      },
    });
  } finally {
    rmSync(bin, { recursive: true, force: true });
  }
}

test.each([
  ["fresh", "", ["service-start", "engine-create", `init: ${apple} 1`]],
  ["stopped", "", ["engine-start", `init: ${apple} 1`]],
  ["running", "", [`init: ${apple} 1`]],
  ["fresh", apple, [`init: ${apple} 1`]],
  ["fresh", "image+podman://", ["init: image+podman:// 1"]],
  ["fresh", "cloud", ["init: cloud 1"]],
] as const)(
  "bootstraps with runtime state %s and override %s",
  (state, runner, output) => {
    const result = runBootstrap(state, runner);
    expect(result.stderr.toString()).toBe("");
    expect(result.exitCode).toBe(0);
    expect(result.stdout.toString().trim().split("\n")).toEqual([...output]);
  },
);

test("does not initialize the project when the Apple engine exits", () => {
  const result = runBootstrap("crashed");
  expect(result.exitCode).toBe(1);
  expect(result.stdout.toString()).not.toContain("init:");
  expect(result.stderr.toString()).toContain(`container logs ${name}`);
});
