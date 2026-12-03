# Agent guidance

Use `.scratch/` for temporary files and directories.

Record architectural decisions in ADRs before implementation settles.

## Checks

- Use Bun as the package manager.
- During iteration, run `bun run test -- <test-file>` for the relevant tests.
- Before handoff, run `bun run check`.
