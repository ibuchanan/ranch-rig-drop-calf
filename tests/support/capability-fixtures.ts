import type { Directory } from "@dagger.io/dagger";
import {
  blueprintFor,
  PROFILES,
  resolveProfile,
} from "../../src/composition/profiles.ts";
import type { Capability, NoOp } from "../../src/core/capability.ts";
import { seedPackage } from "../../src/core/package-json.ts";
import type { ProjectBlueprint } from "../../src/core/project.ts";

export const kinds = ["library", "forge-app", "tool", "agent-skill"];

/** The optional-function selections each kind must satisfy. */
export const selections = (kind: string) => [
  { withFunctions: [], withoutFunctions: [], preset: undefined },
  { withFunctions: [], withoutFunctions: [], preset: "all" },
  ...(["library", "tool"].includes(kind)
    ? [{ withFunctions: [], withoutFunctions: ["fallow"], preset: undefined }]
    : []),
  { withFunctions: [], withoutFunctions: ["aidev"], preset: "all" },
  ...(kind === "forge-app"
    ? [
        { withFunctions: ["evals"], withoutFunctions: [], preset: undefined },
        { withFunctions: [], withoutFunctions: ["evals"], preset: "all" },
      ]
    : []),
];

/** A kind's own configured capability, so tests exercise the policy options it declares. */
export function capabilityOf(kind: string, name: string): Capability {
  const profiles: Record<string, Capability[]> = PROFILES;
  const capability = profiles[kind]?.find((item) => item.name === name);
  if (!capability) throw new Error(`${kind} has no ${name} capability`);
  return capability;
}

/** Sorted file entries of an in-memory mock directory. */
export const contents = (directory: Directory) =>
  [...(directory as unknown as { files: Map<string, string> }).files].sort(
    ([a], [b]) => a.localeCompare(b),
  );

/** Init one capability as buildProject does: its package contribution, then its verb. */
export function runInit(capability: Capability, project: ProjectBlueprint) {
  seedPackage(project.packageJson, [capability]);
  if (typeof capability.init === "function") capability.init(project);
}

/**
 * A capability's own active verb, without the composition that reports throws as
 * `failed`. Use it to assert a verb's direct outcome, including its errors.
 */
export function verb<Name extends "update" | "validate">(
  capability: Capability,
  name: Name,
): Exclude<Capability[Name], NoOp> {
  const operation = capability[name];
  if (typeof operation !== "function")
    throw new Error(
      `${capability.name} ${name} is a no-op: ${operation.reason}`,
    );
  return operation as Exclude<Capability[Name], NoOp>;
}

/** Resolve the selection, then build its blueprint. */
export function buildProject(
  profile: string | undefined,
  packageName: string,
  owner: string,
  description = "",
  withFunctions: string[] = [],
  withoutFunctions: string[] = [],
  preset?: string,
): ProjectBlueprint {
  return blueprintFor(
    resolveProfile(profile, withFunctions, withoutFunctions, preset),
    packageName,
    owner,
    description,
  );
}

/** Each no-op verb and its reason, for asserting why a capability skips a verb. */
export function noOpReasons(capabilities: readonly Capability[]) {
  return capabilities.flatMap((capability) =>
    (["init", "update", "validate"] as const).flatMap((verb) => {
      const operation = capability[verb];
      return typeof operation === "function"
        ? []
        : [{ capability: capability.name, verb, reason: operation.reason }];
    }),
  );
}
