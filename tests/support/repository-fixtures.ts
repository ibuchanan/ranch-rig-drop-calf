import type { RepositoryOptions } from "../../src/core/repository-policy.ts";
import { scratchRoots } from "./e2e.ts";

// Call once per suite so cleanup state is never shared between suites.
export function repositoryWorkspaces() {
  const scratchRoot = scratchRoots();
  return () => {
    const root = scratchRoot("repository");
    const options: RepositoryOptions = {
      operation: "init",
      branch: "main",
      authorName: "Test",
      authorEmail: "test@example.com",
    };
    return { root, options };
  };
}
