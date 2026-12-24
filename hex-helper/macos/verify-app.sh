#!/bin/bash
# SPDX-License-Identifier: AGPL-3.0-only
# Test with a clean profile, using only macOS system commands in PATH.
set -euo pipefail
app=$1
version=$2
exe="$app/Contents/MacOS/hex-helper"
test -x "$app/Contents/MacOS/HexHelper"
"$app/Contents/Helpers/hex-system-audio" --self-test
codesign --verify --strict --deep "$app"
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
test "$("$exe" --version)" = "$version"
test -s "$app/Contents/Resources/llama.cpp/llama.cpp-LICENSE"
env -i HOME="$scratch" TMPDIR="$scratch/" PATH=/usr/bin:/bin:/usr/sbin:/sbin "$app/Contents/Helpers/llama-server" --version
env -i HOME="$scratch" TMPDIR="$scratch/" PATH=/usr/bin:/bin:/usr/sbin:/sbin "$exe" speech-inventory >"$scratch/inventory.json"
python3 - "$scratch/inventory.json" "$app" <<'PY'
import json,sys
from pathlib import Path
data = json.loads(Path(sys.argv[1]).read_text())
assert data["arch"]=="aarch64" and data["platform"]=="macos"
assert {"Metal","Core ML"}.issubset(data["accelerators"]),data["accelerators"]
tiny=Path(sys.argv[2])/"Contents/Resources/models/ggml-tiny-q5_1.bin"
assert any(Path(m["id"]).resolve()==tiny.resolve() and m["coreml"] and m["cpu"]
           for m in data["models"]), "Bundled Tiny with CPU and Core ML unavailable"
print("Verified self-contained Apple Silicon speech inventory.")
PY
env -i HOME="$scratch" PATH=/usr/bin:/bin "$app/Contents/Helpers/ffmpeg" -hide_banner -devices 2>&1 | grep -i avfoundation
