# Install Apple Container on macOS

Apple Container is the default local runtime
for Drop Calf's bootstrap on Apple silicon.
You need an Apple silicon Mac running macOS 26 or later and
[a working Homebrew installation](install-homebrew.md).

1.  Install the CLI:

    ```bash
    brew install container
    container --version
    ```

2.  Start the user service
    and allow the CLI to install its default Linux kernel if needed.

    ```bash
    container system start --enable-kernel-install
    ```

3.  Confirm the service reports `running`,
    then launch a disposable guest:

    ```bash
    container system status
    container run --rm docker.io/library/busybox:1.36 uname -m
    ```

    Expect `aarch64`.
    The first run may download the image.
    This checks that Apple Container can run a Linux guest;
    it does not check the Dagger API.

If the service is already running,
skip `container system start`.
Start it again after a reboot if it is stopped.
Next, follow [Install and configure Dagger](install-dagger.md)
for the Dagger-specific IPv4 forwarding workaround and API check.
