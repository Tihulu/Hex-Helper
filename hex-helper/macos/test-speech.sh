#!/bin/bash
# SPDX-License-Identifier: AGPL-3.0-only
# Run offline against either the portable build or a signed app bundle.
set -euo pipefail
out=${1:?Pass the portable directory or the path to Hex Helper.app}
if [[ -d "$out/Contents" ]]; then
 main="$out/Contents/MacOS/hex-helper"
 engines="$out/Contents/Helpers"
 models="$out/Contents/Resources/models"
else
 main="$out/hex-helper"
 engines="$out/runtimes"
 models="$out/models"
fi
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
for binary in "$main" "$engines/whisper-cli-"{metal,coreml}; do
 lipo "$binary" -verify_arch arm64
done
# Ensure the static builds link the requested frameworks even when the VM
# cannot run a Metal command. A missing Metal device is never a GPU pass.
for binary in "$engines/whisper-cli-"{metal,coreml}; do
 otool -L "$binary" >"$tmp/deps"
 grep -F 'Metal.framework/' "$tmp/deps" >/dev/null
 if grep -E '^[[:space:]]+(/opt/|/usr/local/|@rpath/)' "$tmp/deps"; then
  echo "Unexpected dependency in $binary" >&2
  exit 1
 fi
done
grep -F 'CoreML.framework/' "$tmp/deps" >/dev/null
python3 - "$tmp/probe.wav" <<'PY'
import sys, wave
with wave.open(sys.argv[1],"wb") as w:
    w.setparams((1,2,16000,0,"NONE",""))
    w.writeframes(bytes(32000))
PY
probe() {
 local name=$1 engine=$2
 shift 2
 "$engines/whisper-cli-$engine" -f "$tmp/probe.wav" -m "$models/ggml-tiny-q5_1.bin" \
   -l en -otxt -of "$tmp/$name" -bs 3 -bo 3 -nf -t 3 -ojf "$@" >"$tmp/$name.log" 2>&1 ||
   { cat "$tmp/$name.log" >&2; return 1; }
 test -f "$tmp/$name.txt" && test -s "$tmp/$name.json" ||
   { cat "$tmp/$name.log" >&2; echo "Missing output in $name" >&2; return 1; }
 python3 - "$tmp/$name.json" <<'PY'
import json, sys
with open(sys.argv[1]) as f:
    data = json.load(f)
if not data["model"]["multilingual"] or not isinstance(data["transcription"], list):
    raise SystemExit("Expected multilingual Whisper JSON output")
PY
 if [[ $engine == coreml ]]; then
  grep -Fq 'hex_helper: Core ML encoder completed' "$tmp/$name.log" ||
    { cat "$tmp/$name.log" >&2; return 1; }
 elif grep -Fq 'Core ML model loaded' "$tmp/$name.log"; then
  echo "The independent Metal/CPU engine unexpectedly used Core ML." >&2
  return 1
 fi
}
# The pinned ggml Metal backend registers a device even on some virtual
# machines. Disable its registration for CPU checks, independent of -ng.
GGML_METAL_DEVICES=0 probe cpu metal -ng -ac 320
GGML_METAL_DEVICES=0 probe coreml_cpu coreml -ng
echo 'Verified arm64, CPU decoding and a completed Core ML prediction.'
metal_available=$(python3 - <<'PY'
import ctypes
metal = ctypes.CDLL("/System/Library/Frameworks/Metal.framework/Metal")
metal.MTLCreateSystemDefaultDevice.restype = ctypes.c_void_p
print(int(bool(metal.MTLCreateSystemDefaultDevice())))
PY
)
if [[ $metal_available == 1 ]]; then
 probe metal metal -ac 320
 probe coreml_gpu coreml
 for log in "$tmp/metal.log" "$tmp/coreml_gpu.log"; do
  if ! grep -Ei 'whisper_backend_init(_gpu)?: using (Metal|MTL)[0-9]* backend' "$log" ||
     grep -Ei 'failed to initialize|no GPU found' "$log"; then
   cat "$log" >&2
   exit 1
  fi
 done
 echo 'Verified Metal decoding in both modes.'
else
 echo 'No Metal device exposed. Check GPU & runtime on the destination Mac.'
fi
