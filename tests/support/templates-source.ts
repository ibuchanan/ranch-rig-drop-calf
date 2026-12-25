import { readFileSync } from "node:fs";
import { join } from "node:path";

/** Read a real `templates/<folder>` subtree, so tests assemble from the same bytes generation does. */
export const templateFiles = (folder: string) => {
  const directory = join(import.meta.dir, "../../templates", folder);
  return new Map(
    [
      ...new Bun.Glob("**/*").scanSync({
        cwd: directory,
        onlyFiles: true,
        dot: true,
      }),
    ]
      .sort()
      .map((path) => [path, readFileSync(join(directory, path), "utf8")]),
  );
};
