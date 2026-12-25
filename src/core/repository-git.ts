import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import {
  ConflictError,
  InvalidOptionsError,
  PrerequisiteError,
  ValidationError,
} from "./errors.ts";
import { git, optionalGit } from "./git.ts";
import { enforce, type Guard, withEnv } from "./guards.ts";
import {
  checkOptions,
  checkStagedFiles,
  type RepositoryOptions,
} from "./repository-policy.ts";

/** Files whose presence means the project was already initialized. */
export const INIT_MARKERS = ["catalog-info.yaml", ".atlassian/OWNER"];

export type RepositoryResult = {
  status: "initialized" | "updated" | "unchanged" | "failed";
  targetBranch: string;
  base: string;
  head: string;
  updateBranch?: string;
  updateCommit?: string;
  error?: string;
  published?: boolean;
};

export const INITIAL_COMMIT = "chore(scaffold): NONE Capture initial project";
export const INIT_COMMIT = "chore(drop-calf): NONE Initialize project tooling";
const UPDATE_COMMIT = "chore(drop-calf): NONE Update project tooling";
const MERGE_COMMIT = "chore(drop-calf): NONE Merge tooling update";

type Checkout = {
  directory: string;
  options: RepositoryOptions;
  history?: string;
};

/** Where a checkout's content comes from, with the preconditions and cleanliness that implies. */
type Source = {
  guards: readonly Guard<Checkout>[];
  acquire: (checkout: Checkout) => void;
  /** A fetched repository must arrive clean; a scaffold is expected to be dirty. */
  mustBeClean: boolean;
};

const FROM_HISTORY: Source = {
  guards: [
    {
      fails: ({ directory }) => readdirSync(directory).length > 0,
      failure: () =>
        new ConflictError({
          source: "repository",
          path: "checkout",
          discovered: "destination is not empty",
          wanted: "an empty checkout destination",
          remedy: "choose a directory that does not exist yet",
        }),
    },
  ],
  acquire({ directory, options, history }) {
    git(
      directory,
      "clone",
      "--no-local",
      "--",
      history ?? options.remoteUrl ?? "",
      ".",
    );
    git(directory, "switch", options.branch);
  },
  mustBeClean: true,
};

const FROM_SCAFFOLD: Source = {
  guards: [
    {
      fails: ({ directory }) => existsSync(join(directory, ".git")),
      failure: () =>
        new InvalidOptionsError(
          "Supply repository history as a bundle; do not copy .git.",
        ),
    },
    {
      fails: ({ options }) => options.operation === "update",
      failure: () =>
        new PrerequisiteError({
          source: "repository",
          path: "history",
          discovered: "update requires repository history or a remote URL",
          wanted: "a history bundle or a remote URL before updating",
          remedy: "supply --history or --remote-url",
        }),
    },
  ],
  acquire({ directory, options }) {
    git(directory, "init", "--initial-branch", options.branch, ".");
  },
  mustBeClean: false,
};

const BEFORE_ACQUIRE: readonly Guard<Checkout>[] = [
  {
    fails: ({ options }) => options.branch.startsWith("drop-calf/update/"),
    failure: () =>
      new InvalidOptionsError(
        "Select a target branch, not a Drop Calf update branch.",
      ),
  },
];

const AFTER_ACQUIRE: readonly Guard<Checkout>[] = [
  {
    fails: ({ directory, options }) =>
      options.operation === "init" &&
      INIT_MARKERS.some((path) => existsSync(join(directory, path))),
    failure: () =>
      new ConflictError({
        source: "init",
        path: "repository",
        discovered: "init is a one-time operation",
        wanted: "a repository that has not been initialized",
        remedy: "use update instead",
      }),
  },
];

const NOT_CLEAN: Guard<Checkout> = {
  fails: ({ directory }) => git(directory, "status", "--porcelain") !== "",
  failure: () =>
    new ConflictError({
      source: "repository",
      path: "working tree",
      discovered: "must be clean",
      remedy: "commit or discard local changes before running",
    }),
};

const AFTER_INITIAL_COMMIT: readonly Guard<Checkout>[] = [
  {
    fails: ({ directory }) =>
      git(directory, "rev-parse", "--is-shallow-repository") !== "false",
    failure: () =>
      new PrerequisiteError({
        source: "repository",
        path: "history",
        discovered: "is a shallow clone",
        wanted: "full Git history",
        remedy: "fetch the complete history instead of a shallow clone",
      }),
  },
  {
    fails: ({ directory }) =>
      git(directory, "ls-files", "--stage")
        .split("\n")
        .some((line) => line.startsWith("160000 ")),
    failure: () =>
      new ValidationError({
        source: "repository",
        path: "gitlinks",
        discovered: "submodules are present",
        wanted: "a repository without submodules",
        remedy: "remove gitlinks before running repository workflows",
      }),
  },
];

/** Prepare an isolated checkout from a bundle, a remote, or a fresh scaffold. */
export function prepareRepository(
  directory: string,
  options: RepositoryOptions,
  history?: string,
): void {
  checkOptions(options);
  mkdirSync(directory, { recursive: true });
  git(directory, "check-ref-format", "--branch", options.branch);
  const checkout: Checkout = { directory, options, history };
  const source = history || options.remoteUrl ? FROM_HISTORY : FROM_SCAFFOLD;
  enforce(checkout, [...BEFORE_ACQUIRE, ...source.guards]);
  source.acquire(checkout);
  enforce(checkout, AFTER_ACQUIRE);
  for (const [key, value] of Object.entries({
    "user.name": options.authorName,
    "user.email": options.authorEmail,
    "core.autocrlf": "false",
  }))
    git(directory, "config", key, value);
  enforce(checkout, source.mustBeClean ? [NOT_CLEAN] : []);
  if (!optionalGit(directory, "rev-parse", "--verify", "HEAD")) {
    git(directory, "add", "--all");
    checkStagedFiles(directory);
    git(directory, "commit", "--allow-empty", "-m", INITIAL_COMMIT);
  }
  enforce(checkout, AFTER_INITIAL_COMMIT);
}

function commit(
  directory: string,
  message: string,
  options: RepositoryOptions,
  timestamp: number,
): void {
  const date = `${timestamp} +0000`;
  withEnv({ GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date }, () =>
    git(
      directory,
      "commit",
      "-m",
      message,
      ...(options.provenance ? ["-m", options.provenance] : []),
    ),
  );
}

const resultPath = (output: string) => join(output, "result.json");

function readResult(output: string): RepositoryResult {
  return JSON.parse(readFileSync(resultPath(output), "utf8"));
}

function writeResult(output: string, result: RepositoryResult): void {
  writeFileSync(resultPath(output), `${JSON.stringify(result, null, 2)}\n`);
}

function exportRepository(
  directory: string,
  output: string,
  result: RepositoryResult,
): void {
  mkdirSync(output, { recursive: true });
  const bundle = resolve(output, "repository.bundle");
  rmSync(bundle, { force: true });
  git(directory, "bundle", "create", bundle, "--branches", "--tags");
  writeResult(output, result);
}

/** Replace only the isolated worktree with the transformed tree. */
function replaceWorktree(directory: string, tree: string): void {
  const incoming = readdirSync(tree);
  if (incoming.includes(".git"))
    throw new Error("Transformation must not contain .git.");
  for (const name of readdirSync(directory).filter((n) => n !== ".git"))
    rmSync(join(directory, name), { recursive: true, force: true });
  for (const name of incoming)
    cpSync(join(tree, name), join(directory, name), {
      recursive: true,
      dereference: false,
    });
}

/** What the transformation turned out to be, handed to the operation that records it. */
type Change = {
  directory: string;
  options: RepositoryOptions;
  base: string;
  resultTree: string;
  timestamp: number;
};

type Outcome = Pick<RepositoryResult, "status" | "head"> &
  Partial<Pick<RepositoryResult, "updateBranch" | "updateCommit">>;

/** Unchanged `init` still counts as initialized; unchanged `update` is a no-op. */
const UNCHANGED_STATUS = {
  init: "initialized",
  update: "unchanged",
} as const;

/** The branch a tooling update lives on, named by the commit and tree it joins. */
const updateBranchName = ({ base, resultTree }: Change) =>
  `drop-calf/update/${base.slice(0, 12)}-${resultTree.slice(0, 12)}`;

/** An already-published update branch for this exact change, local first, then origin. */
function existingUpdate(directory: string, branch: string) {
  return [`refs/heads/${branch}`, `refs/remotes/origin/${branch}`].reduce<
    string | undefined
  >(
    (found, ref) =>
      found ?? optionalGit(directory, "rev-parse", "--verify", ref),
    undefined,
  );
}

/** Reuse of an existing update branch is safe only if it holds exactly this change. */
const holdsThisChange = (
  { directory, base, resultTree }: Change,
  existing: string,
) =>
  [
    () => git(directory, "show", "-s", "--format=%P", existing) === base,
    () => git(directory, "rev-parse", `${existing}^{tree}`) === resultTree,
    () =>
      git(directory, "show", "-s", "--format=%s", existing) === UPDATE_COMMIT,
  ].every((holds) => holds());

/** What each operation does with a transformation that changed the tree. */
const RECORD_CHANGE: Record<
  RepositoryOptions["operation"],
  (change: Change) => Outcome
> = {
  init(change) {
    const { directory, options, timestamp } = change;
    commit(directory, INIT_COMMIT, options, timestamp);
    return { status: "initialized", head: git(directory, "rev-parse", "HEAD") };
  },
  update(change) {
    const { directory, options, timestamp } = change;
    const branch = updateBranchName(change);
    const existing = existingUpdate(directory, branch);
    if (existing === undefined) {
      git(directory, "switch", "--create", branch);
      commit(directory, UPDATE_COMMIT, options, timestamp);
    } else {
      if (!holdsThisChange(change, existing))
        throw new ConflictError({
          source: "repository",
          path: branch,
          discovered: "Update branch collision",
          wanted: "no branch with an unrelated change at that name",
          remedy: "delete or rename the existing branch, then rerun",
        });
      git(directory, "switch", "-C", branch, existing);
    }
    const updateCommit = git(directory, "rev-parse", "HEAD");
    git(directory, "switch", options.branch);
    // --no-commit lets the normal commit path supply a stable timestamp.
    git(directory, "merge", "--no-ff", "--no-commit", branch);
    commit(directory, MERGE_COMMIT, options, timestamp + 1);
    return {
      status: "updated",
      head: git(directory, "rev-parse", "HEAD"),
      updateBranch: branch,
      updateCommit,
    };
  },
};

/** Replace only the isolated worktree, commit the transformation, and retain a real merge. */
export function finishRepository(
  directory: string,
  tree: string,
  options: RepositoryOptions,
  output: string,
): RepositoryResult {
  const base = git(directory, "rev-parse", "HEAD");
  const timestamp =
    Number(git(directory, "show", "-s", "--format=%ct", base)) + 1;
  replaceWorktree(directory, tree);
  git(directory, "add", "--all");
  checkStagedFiles(directory);
  const resultTree = git(directory, "write-tree");
  const unchanged: RepositoryResult = {
    status: UNCHANGED_STATUS[options.operation],
    targetBranch: options.branch,
    base,
    head: base,
  };
  const changed = resultTree !== git(directory, "rev-parse", `${base}^{tree}`);
  const result = changed
    ? {
        ...unchanged,
        ...RECORD_CHANGE[options.operation]({
          directory,
          options,
          base,
          resultTree,
          timestamp,
        }),
      }
    : unchanged;
  exportRepository(directory, output, result);
  return result;
}

/** Publish without force-pushing; leave the recovery branch if the target moved. */
export function publishRepository(
  directory: string,
  options: RepositoryOptions,
  result: RepositoryResult,
): RepositoryResult {
  if (!options.remoteUrl) throw new Error("Publication requires a remote URL.");
  if (result.status === "unchanged") return result;
  if (result.status !== "updated" || !result.updateBranch)
    throw new Error("Only successful updates can be published.");
  const target = `refs/heads/${options.branch}`;
  const updateRef = `refs/heads/${result.updateBranch}`;
  const existing = git(
    directory,
    "ls-remote",
    options.remoteUrl,
    updateRef,
  ).split(/\s/)[0];
  if (existing && existing !== result.updateCommit)
    throw new ConflictError({
      source: "repository",
      path: result.updateBranch,
      discovered: "Remote update branch collision",
      wanted: "no remote branch with an unrelated commit at that name",
      remedy: "delete or rename the remote branch, then rerun",
    });
  git(
    directory,
    "push",
    options.remoteUrl,
    `refs/heads/${result.updateBranch}:refs/heads/${result.updateBranch}`,
  );
  const current = git(directory, "ls-remote", options.remoteUrl, target).split(
    /\s/,
  )[0];
  if (current !== result.base)
    throw new ConflictError({
      source: "repository",
      path: options.branch,
      discovered: `Remote ${options.branch} changed`,
      remedy: "update branch retained; rerun against the new HEAD",
    });
  git(directory, "push", options.remoteUrl, `HEAD:${target}`);
  return { ...result, published: true };
}

/** What a workflow stage is invoked with: the CLI arguments after the stage name. */
type StageArguments = {
  options: RepositoryOptions;
  directory: string;
  output: string;
  /** A history bundle for `prepare`, a tree for `finish`, or a message for `recover`. */
  extra?: string;
};

const PUBLICATION_FAILED =
  "Publication failed; update branch and merge retained in bundle. Check remote refs before retrying.";

/** Every stage the container script can run; `repository.ts` names them by this type. */
const STAGES = {
  prepare: ({ options, directory, extra }) =>
    prepareRepository(directory, options, extra),
  finish: ({ options, directory, output, extra }) => {
    if (!extra) throw new Error("finish requires the transformed tree.");
    finishRepository(directory, extra, options, output);
  },
  publish: ({ options, directory, output }) =>
    exportRepository(
      directory,
      output,
      publishRepository(directory, options, readResult(output)),
    ),
  "publication-failed": ({ output }) =>
    writeResult(output, {
      ...readResult(output),
      status: "failed",
      error: PUBLICATION_FAILED,
    }),
  recover: ({ options, directory, output, extra }) => {
    const base = git(directory, "rev-parse", `refs/heads/${options.branch}`);
    exportRepository(directory, output, {
      status: "failed",
      targetBranch: options.branch,
      base,
      head: base,
      error: extra ?? "Repository workflow failed",
    });
  },
} satisfies Record<string, (stage: StageArguments) => void>;

export type WorkflowStage = keyof typeof STAGES;

const isStage = (name: string): name is WorkflowStage =>
  Object.hasOwn(STAGES, name);

if (import.meta.main) {
  const [stage = "", config, directory, output, extra] = process.argv.slice(2);
  if (!config || !directory || !output)
    throw new Error(
      "Expected stage, config, repository, output, and optional tree/history.",
    );
  if (!isStage(stage)) throw new Error(`Unknown stage: ${stage}`);
  const options: RepositoryOptions = JSON.parse(readFileSync(config, "utf8"));
  // Credentials affect transport only and are never persisted in repository configuration.
  if (process.env.DROP_CALF_AUTH_HEADER) {
    process.env.GIT_CONFIG_COUNT = "1";
    process.env.GIT_CONFIG_KEY_0 = "http.extraHeader";
    process.env.GIT_CONFIG_VALUE_0 = process.env.DROP_CALF_AUTH_HEADER;
  }
  STAGES[stage]({ options, directory, output, extra });
}
