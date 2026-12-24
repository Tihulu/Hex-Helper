#!/bin/bash
# SPDX-License-Identifier: AGPL-3.0-only
# Build the one offline, text-only server needed by the desktop app.
set -euo pipefail
[[ $(uname -s)-$(uname -m) == Darwin-arm64 ]] || exit 1
export MACOSX_DEPLOYMENT_TARGET=13.3
dest=${1:?Specify the output directory}
mkdir -p "$dest"
dest=$(cd "$dest" && pwd)
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
cd "$scratch"
revision=7b923e60af99239b876f33c192b736623ab573cf
git clone --quiet --single-branch --branch v1.2.0 --depth 1 https://github.com/ggml-org/llama.cpp.git source
test "$(git -C source rev-parse HEAD)" = "$revision"
# Embed Metal and statically link llama, ggml and the HTTP implementation.
# No Homebrew runtime, web client, router subprocesses or external TLS libraries.
cmake -S source -B build -DCMAKE_BUILD_TYPE=Release \
  -DCMAKE_OSX_ARCHITECTURES=arm64 -DCMAKE_OSX_DEPLOYMENT_TARGET=13.3 \
  -DBUILD_SHARED_LIBS=OFF -DGGML_NATIVE=OFF -DGGML_OPENMP=OFF \
  -DGGML_ACCELERATE=ON -DGGML_METAL=ON -DGGML_METAL_EMBED_LIBRARY=ON \
  -DLLAMA_BUILD_UI=OFF -DLLAMA_USE_PREBUILT_UI=OFF -DLLAMA_BUILD_APP=OFF \
  -DLLAMA_BUILD_TESTS=OFF -DLLAMA_BUILD_EXAMPLES=OFF -DLLAMA_BUILD_TOOLS=ON \
  -DLLAMA_BUILD_SERVER=ON -DLLAMA_SUBPROCESS=OFF -DLLAMA_OPENSSL=OFF
cmake --build build --config Release --target llama-server --parallel "${HEX_BUILD_JOBS:-3}"
bin=build/bin/llama-server
test "$(lipo -archs "$bin")" = arm64
otool -L "$bin"
otool -L "$bin" | awk 'NR > 1 && $1 !~ /^\/(System\/Library|usr\/lib)\// {exit 1}'
"$bin" --version
install -m 755 "$bin" "$dest/llama-server"
mkdir -p "$dest/notices"
cp source/LICENSE "$dest/notices/llama.cpp-LICENSE"
for pkg in cpp-httplib hash/rotate-bits hash/sha256 hash/xxhash wuffs; do
  for notice in source/vendor/"$pkg"/LICENSE*; do
    cp "$notice" "$dest/notices/${pkg##*/}-LICENSE"
  done
done
cp source/licenses/LICENSE-jsonhpp "$dest/notices/"
echo "https://github.com/ggml-org/llama.cpp/tree/$revision" > "$dest/notices/Source.txt"
