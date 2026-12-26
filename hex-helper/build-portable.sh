#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
set -euo pipefail
cd "$(dirname "$0")"
out="$PWD/target/Hex-Helper-$(uname -s)-$(uname -m)"
if [[ $(uname -s) == Darwin ]]; then
 export MACOSX_DEPLOYMENT_TARGET=13.3
 if [[ $(uname -m) == arm64 && $(rustc -vV) != *"host: aarch64-apple-darwin"* ]]; then
  echo "Use a native Apple Silicon Rust toolchain." >&2
  exit 1
 fi
fi
cargo build --release --locked --target-dir "$PWD/target"
mkdir -p "$out"
install -m 755 target/release/hex-helper "$out/hex-helper"
bash build-speech.sh "$out"
if [[ $(uname -s)-$(uname -m) == Darwin-arm64 ]]; then
 # Only the distributed engines, notices and starter weights need to be read
 # across accounts. Leave other user-installed model files alone.
 chmod 755 "$out"/{runtimes,speech,models}
 chmod 644 "$out/models/ggml-tiny-q5_1.bin" "$out/speech/"{whisper.cpp-LICENSE,WHISPER-LICENSE}
 chmod -R a+rX "$out/models/ggml-tiny-encoder.mlmodelc"
 bash macos/test-speech.sh "$out"
 mkdir -p "$out/macos"
 cp macos/README.md "$out/macos/"
fi
cp ../LICENSE README.md PORTABLE.md "$out"
"$out/hex-helper" app-icon "$out/icon.png" --large
if [[ $(uname -s) == Linux ]]; then
 bash package-linux-installer.sh "$out"
fi
echo "Portable build created at $out"
