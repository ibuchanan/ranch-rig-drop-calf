#!/usr/bin/env bash
set -euo pipefail

# On macOS, run from the project directory to initialize.
# Set DROP_CALF_MODULE to a local checkout path to avoid fetching from GitHub.
module="${DROP_CALF_MODULE:-github.com/ibuchanan/ranch-rig-drop-calf}"
owner="${DROP_CALF_OWNER:-$(id -un)}"
kind="${1:-forge-app}"

fail() {
  printf 'drop-calf-init: %s\n' "$*" >&2
  exit 1
}

command -v dagger >/dev/null || fail 'Install Dagger and add it to PATH first.'
export DAGGER_NO_NAG="${DAGGER_NO_NAG:-1}"

# Manage only the default runner; leave explicit selections to the caller.
if [[ -z "${DAGGER_ENGINE:-}${DAGGER_CLOUD_ENGINE:-}${_EXPERIMENTAL_DAGGER_RUNNER_HOST:-}" &&
      "$(uname -m)" == arm64 ]]; then
  command -v container >/dev/null || fail 'Install Apple Container with brew install container.'
  version=$(dagger version --quiet)
  version=${version%%+*}
  name="drop-calf-engine-$version"

  if ! running=$(container list --quiet 2>/dev/null); then
    container system start --enable-kernel-install --timeout 60
    running=$(container list --quiet)
  fi
  if ! grep -Fxq -- "$name" <<<"$running"; then
    existing=$(container list --all --quiet)
    if grep -Fxq -- "$name" <<<"$existing"; then
      container start "$name"
    else
      # image+apple:// does not pass this guest boot argument in beta.33.
      container run -d --name "$name" --cpus 4 --memory 8G --cap-add ALL \
        --kernel-arg sysctl.net.ipv4.ip_forward=1 "registry.dagger.io/engine:$version"
    fi
  fi
  for ((attempt = 0; attempt < 30; attempt++)); do
    if container exec "$name" test -S /run/dagger/engine.sock >/dev/null 2>&1; then
      break
    fi
    running=$(container list --quiet)
    grep -Fxq -- "$name" <<<"$running" ||
      fail "Engine $name stopped. Check: container logs $name"
    sleep 1
  done
  if ((attempt == 30)); then
    fail "Engine $name did not expose its socket. Check: container logs $name"
  fi
  export DAGGER_ENGINE="container+apple://$name"
fi

dagger call \
  -m "$module" init-changes \
  --directory . \
  --kind "$kind" \
  --owner "$owner" \
  export --path .
