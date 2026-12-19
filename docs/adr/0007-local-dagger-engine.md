# ADR 0007: Start the local Dagger engine with Apple Container

- **Status:** Accepted
- **Date:** 2026-12-19

## Context

Dagger `v1.0.0-beta.33` recognizes `image+apple://`, but its automatic launch
on Apple Container `1.8.0` did not pass the guest boot argument needed to
avoid a read-only `/proc/sys` error during Dagger's network setup.

## Decision

On Apple silicon Macs, the bootstrap defaults to a version-matched engine
started with Apple Container and `sysctl.net.ipv4.ip_forward=1`. Dagger connects
with `container+apple://`. The bootstrap assumes macOS and manages startup
only when it selects the engine itself. Explicit runners, including Podman,
are the caller's responsibility.

## Consequences

The bootstrap can start or reuse a named engine without opening a TCP port or
changing host networking. Users who run Dagger directly must start the engine
and select it in their shell. Revisit this workaround when automatic Apple
Container provisioning passes a smoke test.
