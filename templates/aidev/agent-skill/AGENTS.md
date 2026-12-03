# Agent guidance

- Skills live in `skills/<name>/`, and `<name>` must match the `name` in its
  `SKILL.md` frontmatter. Create one with `bun run skill:new <name>`.
- Use Bun as the package manager.
- During iteration, run `bun run lint:check:skills` for skill frontmatter,
  references, and prompt quality.
- Before handoff, run `bun run check`.
- Keep `SKILL.md` short and move detail to `references/`. Put runnable helpers
  in the skill's `scripts/` and cover them with tests.
- Use `.scratch/` for temporary files and directories.
