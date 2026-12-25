# Install Homebrew on macOS

Use [Homebrew](https://brew.sh/)
to install the local Dagger CLI
and its container runtime.

1.  If `brew --version` already works,
    skip installation.
    Otherwise, run the official interactive installer:

    ```bash
    /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
    ```

    Follow the prompts,
    including installing the Xcode Command Line Tools if requested.

2.  Follow the installer's **Next steps** to put `brew` on `PATH`.
    On Apple silicon the usual line is below.
    Add it to `~/.zprofile` (Zsh)
    or `~/.bash_profile` (Bash)
    if it isn't already present,
    and run it in the current terminal or open a new one.

    ```bash
    eval "$(/opt/homebrew/bin/brew shellenv)"
    ```

3.  Confirm readiness:

    ```bash
    command -v brew
    brew --version
    brew doctor
    ```

    The first two commands should show
    the Homebrew executable and version.
    Review any `brew doctor` warnings relevant to package installation.

Next: [Install Apple Container](install-apple-container.md).
