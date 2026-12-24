#!/bin/bash
# SPDX-License-Identifier: AGPL-3.0-only
set -euo pipefail
cd "$(dirname "$0")/.."
[[ $(uname -s)-$(uname -m) == Darwin-arm64 ]] || { echo "Use a native Apple Silicon terminal on macOS 13.3 or later." >&2; exit 1; }
export PATH="$PATH:$HOME/.cargo/bin:/opt/homebrew/bin"
export MACOSX_DEPLOYMENT_TARGET=13.3
export LC_ALL=C
xcode-select -p >/dev/null || { echo 'Install Command Line Tools with xcode-select --install' >&2; exit 1; }
for tool in cargo rustc python3 cmake xcrun; do
 command -v "$tool" >/dev/null || { echo "Missing $tool. See macos/README.md" >&2; exit 1; }
done
version=$(awk -F'"' '/^version = /{print $2;exit}' Cargo.toml)
test -n "$version"
mkdir -p target
stage=$(mktemp -d "$PWD/target/Mac.XXXXXXXX")
app="$stage/Hex Helper.app"
res="$app/Contents/Resources"
bin="$app/Contents/MacOS"
helpers="$app/Contents/Helpers"
mkdir -p "$bin" "$res" "$helpers"
cp macos/Info.plist "$app/Contents/"
plutil -lint "$app/Contents/Info.plist"
test "$(plutil -extract CFBundleShortVersionString raw "$app/Contents/Info.plist")" = "$version"
xcrun swiftc -swift-version 5 -parse-as-library -O -target arm64-apple-macosx13.3 macos/HexHelper.swift -o "$bin/HexHelper"
xcrun swiftc -swift-version 5 -parse-as-library -O -target arm64-apple-macosx13.3 macos/SystemAudio.swift -o "$helpers/hex-system-audio"
out="$PWD/target/Hex-Helper-Darwin-arm64"
if [[ ${HEX_PREBUILT_SPEECH:-0} == 1 ]]; then
 # The matching CI job has already verified the speech runtimes for this source.
 if [[ ${HEX_PREBUILT_ENGINE:-0} != 1 ]]; then cargo build --release --locked --target-dir "$PWD/target"; fi
 install -m 755 target/release/hex-helper "$bin/hex-helper"
else
 bash build-portable.sh
 install -m 755 "$out/hex-helper" "$bin/hex-helper"
fi
for name in metal coreml; do
 install -m 755 "$out/runtimes/whisper-cli-$name" "$helpers/"
done
mkdir -p "$res/models" "$res/speech"
cp "$out/models/ggml-tiny-q5_1.bin" "$res/models/"
cp -R "$out/models/ggml-tiny-encoder.mlmodelc" "$res/models/"
cp "$out/speech/"{whisper.cpp-LICENSE,WHISPER-LICENSE} "$res/speech/"
cp ../LICENSE macos/README.md "$res/"
ffmpeg="$PWD/target/macos-ffmpeg"
if [[ ${HEX_PREBUILT_FFMPEG:-0} != 1 ]]; then
 bash macos/build-ffmpeg.sh "$ffmpeg"
fi
install -m 755 "$ffmpeg/ffmpeg" "$helpers/"
cp -R "$ffmpeg/source" "$res/FFmpeg"
llama="$PWD/target/macos-llama"
if [[ ${HEX_PREBUILT_LLAMA:-0} != 1 ]]; then
 bash macos/build-llama.sh "$llama"
fi
install -m 755 "$llama/llama-server" "$helpers/"
cp -R "$llama/notices" "$res/llama.cpp"
iconset="$stage/HexHelper.iconset"
mkdir "$iconset"
"$bin/hex-helper" app-icon "$stage/icon.png" --large
for size in 16 32 128 256 512; do
 sips -z "$size" "$size" "$stage/icon.png" --out "$iconset/icon_${size}x${size}.png" >/dev/null
 sips -z "$((size*2))" "$((size*2))" "$stage/icon.png" --out "$iconset/icon_${size}x${size}@2x.png" >/dev/null
done
iconutil -c icns "$iconset" -o "$res/HexHelper.icns"
# Anything installed in /Applications has to be readable by the second user too.
chmod -R a+rX,go-w "$app"
for exe in "$bin/"* "$helpers/"*; do
 [[ $(lipo -archs "$exe") == arm64 ]] || { echo "Unexpected architecture in $exe" >&2; exit 1; }
 deps=$(otool -L "$exe")
 if grep -Eq '^[[:space:]]+(/opt/|/usr/local/|/Users/|/private/|/Volumes/)' <<<"$deps"; then
   echo "Non-system dependency in $exe" >&2; echo "$deps" >&2; exit 1
 fi
 codesign --force --sign - "$exe"
done
codesign --force --sign - "$app"
codesign --verify --deep --strict --verbose=2 "$app"
bash macos/verify-app.sh "$app" "$version"
bash macos/test-speech.sh "$app"
if [[ -n ${GITHUB_OUTPUT:-} ]]; then echo "stage=$stage" >>"$GITHUB_OUTPUT"; fi
# A direct installation copies the verified .app and needs no disk image.
if [[ ${HEX_INSTALL_DIRECT:-0} == 1 ]]; then exit 0; fi
base="Hex-Helper-$version-arm64"
mkdir "$stage/image"
ditto "$app" "$stage/image/Hex Helper.app"
ln -s /Applications "$stage/image/Applications"
cp ../BASLA.txt "$stage/image/"
# Make a read-only image, then test the copy that would actually be distributed.
hdiutil create -quiet -volname "Hex Helper $version" -srcfolder "$stage/image" -format UDZO -fs HFS+ "$stage/$base.dmg"
hdiutil verify "$stage/$base.dmg"
mkdir "$stage/mount"
hdiutil attach -nobrowse -readonly -mountpoint "$stage/mount" "$stage/$base.dmg" >/dev/null
trap 'hdiutil detach "$stage/mount" >/dev/null' EXIT
bash macos/verify-app.sh "$stage/mount/Hex Helper.app" "$version"
hdiutil detach "$stage/mount" >/dev/null
trap - EXIT
(cd "$stage" && shasum -a 256 "$base.dmg" > "$base.dmg.sha256")
echo "Built $stage/$base.dmg"
if [[ -z ${CI:-} ]]; then open -R "$stage/$base.dmg"; fi
