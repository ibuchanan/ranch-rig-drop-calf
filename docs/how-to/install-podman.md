# Install Podman as a fallback on macOS

Use Podman if [Apple Container](install-apple-container.md) isn't available
or you want an alternative.
Start with a [working Homebrew installation](install-homebrew.md).

1.  Install Podman:

    ```bash
    brew install podman
    podman machine list
    ```

2.  Initialize the default Linux VM
    only if you don't already have a machine.
    Start it if it's stopped:

    ```bash
    podman machine init
    podman machine start
    ```

    For an existing named VM,
    use `podman machine start <name>` instead.
    See `podman system connection list`
    if the client still can't connect.

3.  Confirm readiness:

    ```bash
    podman version
    podman info
    ```

    `podman version` should show both **Client** and **Server**,
    and `podman info` should succeed.

4.  After [installing Dagger](install-dagger.md),
    opt in from the shell
    that will run the bootstrap or Dagger CLI:

    ```bash
    export DAGGER_ENGINE='image+podman://'
    export DAGGER_NO_NAG=1
    printf '%s\n' '{ version }' | dagger query --no-load-module
    ```

    Dagger picks the engine image matching its CLI version.
    Expect JSON with the engine's version.
    The bootstrap leaves explicitly selected runners alone,
    so start the Podman machine before running it.
