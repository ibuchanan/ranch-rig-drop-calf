# Agent guidance

This repository is an
[Atlassian Forge app](https://go.atlassian.com/forge).
Read `manifest.yml` before
changing modules, functions, scopes, or external permissions.
Prefer Forge's built-in authentication and storage to custom services;
check authorization when using app-level access.

Use npm as the package manager.

- During iteration, run `npm run test`.
- Before handoff, run `npm run check`.

Review scope or egress changes before deploying;
do not deploy or install without approval.
