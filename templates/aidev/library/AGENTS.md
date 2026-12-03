# Agent guidance

Use npm as the package manager.

- During iteration, run `npm run test`.
- Before handoff, run `npm run check`.

- Develop against Node.js 22, the lowest supported Forge consumer runtime.
  Do not use newer Node APIs or raise this baseline without approval.
- Preserve ESM and CommonJS consumer compatibility and TypeScript declarations.
- Do not publish packages without explicit approval.
