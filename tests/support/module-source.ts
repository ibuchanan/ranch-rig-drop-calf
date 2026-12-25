import { spyOn } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type Directory, dag } from "@dagger.io/dagger";
import { PINNED_GITIGNORE } from "../../src/capabilities/gitignore.ts";
import { OSS_ASSETS } from "../../src/capabilities/oss.ts";
import { mockContainer } from "./container-source.ts";
import { templateFiles } from "./templates-source.ts";

const moduleTemplates = () =>
  new Map<string, string>(
    OSS_ASSETS.map((path) => [path, `fixture for ${path}`]),
  );

/** An immutable in-memory directory at the Dagger SDK boundary. */
export const mockDirectory = (
  files = new Map<string, string>(),
  permissions = new Map<string, number>(),
) => {
  const directory = {
    files,
    permissions,
    glob: async () => [...files.keys()],
    exists: async (path: string) => files.has(path),
    file: (path: string) => ({
      text: files.get(path),
      contents: async () => files.get(path),
    }),
    stat: (path: string) => ({
      permissions: async () => permissions.get(path) ?? 0o644,
    }),
    withoutFile: (path: string) =>
      mockDirectory(
        new Map([...files].filter(([name]) => name !== path)),
        new Map([...permissions].filter(([name]) => name !== path)),
      ),
    withNewFile: (
      path: string,
      contents: string,
      options?: { permissions?: number },
    ) =>
      mockDirectory(
        new Map(files).set(path, contents),
        new Map(permissions).set(path, options?.permissions ?? 0o644),
      ),
    withFile: (path: string, file: { text: string }) =>
      mockDirectory(new Map(files).set(path, file.text), permissions),
    withDirectory: (
      _path: string,
      source: {
        files: ReadonlyMap<string, string>;
        permissions?: ReadonlyMap<string, number>;
      },
    ) =>
      mockDirectory(
        new Map([...files, ...source.files]),
        new Map([...permissions, ...(source.permissions ?? [])]),
      ),
  };
  return directory as unknown as Directory & {
    files: Map<string, string>;
    permissions: Map<string, number>;
  };
};

/** The real pinned template, so tests assemble from the same bytes generation does. */
export const pinnedGitignore = () =>
  readFileSync(join(process.cwd(), PINNED_GITIGNORE), "utf8");

const TEMPLATES = "templates/";

export function mockModuleSource(
  templates: ReadonlyMap<string, string> = moduleTemplates(),
) {
  // Templates come from disk; the vendored pins and caller overrides stay in memory.
  const source = mockDirectory(
    new Map([[PINNED_GITIGNORE, pinnedGitignore()], ...templates]),
  );
  const fromSource = (path: string) =>
    !path.startsWith(TEMPLATES) || source.files.has(path);
  // One instance per folder, so tests can spy on a folder the capability reads.
  const folders = new Map<string, ReturnType<typeof mockDirectory>>();
  const templateFolder = (path: string) =>
    folders.get(path) ??
    folders
      .set(path, mockDirectory(templateFiles(path.slice(TEMPLATES.length))))
      .get(path);
  const container = mockContainer();
  const module = spyOn(dag, "currentModule").mockReturnValue({
    source: () => ({
      directory: (path: string) =>
        fromSource(path) ? source : templateFolder(path),
      file: (path: string) =>
        fromSource(path)
          ? source.file(path)
          : mockDirectory(
              new Map([
                [path, readFileSync(join(process.cwd(), path), "utf8")],
              ]),
            ).file(path),
    }),
  } as unknown as ReturnType<typeof dag.currentModule>);
  return {
    mockRestore() {
      module.mockRestore();
      container.spy.mockRestore();
    },
  };
}
