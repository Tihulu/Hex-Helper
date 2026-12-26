#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Supply the browser add-ons and installer alongside the portable Linux engine.
set -euo pipefail
out=$(realpath "${1:?Portable Linux directory required}")
cd "$(dirname "$0")"
[[ $(uname -s) == Linux && -x "$out/hex-helper" && "$out" != "$PWD" ]]
install -m 755 install.sh gpu-build.sh "$out/"
install -m 644 ../LICENSE README.md PORTABLE.md "$out/"
mkdir -p "$out/ui" "$out/extension"
install -m 644 ui/icon.svg "$out/ui/"
install -m 644 extension/* "$out/extension/"
cd "$out"
sha256sum hex-helper install.sh gpu-build.sh LICENSE README.md PORTABLE.md \
  extension/* ui/icon.svg runtimes/whisper-cli-* models/ggml-tiny-q5_1.bin speech/* >portable.sha256
sha256sum --strict --check --quiet portable.sha256
