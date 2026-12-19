# Install and configure Dagger on macOS

Start with [Homebrew](install-homebrew.md)
and a running [Apple Container service](install-apple-container.md).
If using Podman as a fallback from Apple Container,
follow the [Podman fallback](install-podman.md).

## Install the CLI

```bash
brew tap dagger/tap
brew install dagger/tap/dagger
dagger version
```

If Homebrew asks you to trust the formula,
review the official tap,
then run `brew trust --formula dagger/tap/dagger`
and retry installation.
Drop Calf needs Dagger `v1.0.0-beta.1` or later.

## Configure the default Apple Container engine

The [Drop Calf bootstrap](../../scripts/drop-calf-init.sh)
handles this setup when run from the project you want to initialize.
On an Apple silicon Mac without an explicit runner selection,
it starts the Apple Container service if needed,
starts or creates the matching engine,
and waits for its socket before running initialization.
It also defaults `DAGGER_NO_NAG` to `1`.
Its exports apply to the bootstrap and its child commands,
not to your interactive shell.

To use Dagger directly,
first run this Bash or Zsh snippet.
It preserves a running engine,
restarts an existing stopped engine, o
r creates it if missing:

```bash
version=$(dagger version --quiet)
version=${version%%+*}
name="drop-calf-engine-$version"

if container list --quiet | grep -Fxq -- "$name"; then
  : # Already running.
elif container list --all --quiet | grep -Fxq -- "$name"; then
  container start "$name"
else
  container run -d --name "$name" --cpus 4 --memory 8G --cap-add ALL \
    --kernel-arg sysctl.net.ipv4.ip_forward=1 \
    "registry.dagger.io/engine:$version"
fi
```

The guest boot argument works around the [Dagger startup issue][forwarding]
where `/proc/sys/net/ipv4/ip_forward` is read-only.
Use `container+apple://` to attach to the manually started engine,
not `image+apple://`,
which does not supply the boot argument.

## Confirm readiness

```bash
container list --quiet
dagger version
printf '%s\n' '{ version }' | dagger query --no-load-module
```

Expect the named engine to be running,
`dagger version` to show the `container+apple://` runner,
and the query to return JSON containing the engine version.
The first two commands alone do not prove Dagger can connect.
If the query stalls,
interrupt it and check `container logs -n 60 "$name"`
for the engine's startup error.

[forwarding]: https://github.com/dagger/dagger/issues/13857
