#!/bin/bash
# SPDX-License-Identifier: AGPL-3.0-only
# All missing build tools go into a disposable, unprivileged directory.
set -euo pipefail
cd "$(dirname "$0")/.."
fail() { echo "$*" >&2; exit 1; }
[[ $(uname -s) == Darwin ]] || fail 'Requires macOS 13.3 or later on Apple Silicon.'
[[ $(uname -m) == arm64 ]] || fail 'Run Terminal natively, without Rosetta.'
[[ $EUID -ne 0 ]] || fail 'Run as your user, without sudo.'
IFS=. read -r major minor patch <<<"$(sw_vers -productVersion)"
(( major > 13 || (major == 13 && minor >= 3) )) || fail 'Requires macOS 13.3 or later.'
if ! xcode-select -p >/dev/null 2>&1 || ! xcrun --find swiftc >/dev/null 2>&1; then
  xcode-select --install || true
  fail 'Complete the Apple Command Line Tools installation and run this installer again.'
fi
export PATH="$HOME/.cargo/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
tools=$(mktemp -d)
trap 'rm -rf -- "$tools"' EXIT
download() {
 local url=$1 file=$2 sha=$3
 curl --proto '=https' --proto-redir '=https' -fLsS --retry 3 --max-time 600 "$url" -o "$file"
 (cd "$tools" && echo "$sha  ${file##*/}" | shasum -a 256 -c -)
}
if ! command -v cmake >/dev/null || ! cmake --version | awk 'NR==1 { split($3,v,"."); exit !(v[1]>3 || (v[1]==3 && v[2]>=20)) }'; then
 echo "Preparing temporary CMake..."
 download https://github.com/Kitware/CMake/releases/download/v3.31.10/cmake-3.31.10-macos-universal.tar.gz \
   "$tools/cmake.tar.gz" be9f3faeeaf7921cc2d77cea711dd5e6f72c63af2810cacd9205b3ce8d1593c9
 tar -xf "$tools/cmake.tar.gz" -C "$tools"
 cmakepath=$(find "$tools" -type f -path '*/CMake.app/Contents/bin/cmake' -print)
 [[ -x "$cmakepath" ]] || fail 'The CMake archive has an unexpected layout.'
 export PATH="$(dirname "$cmakepath"):$PATH"
 cmake --version
fi
if ! cargo --version >/dev/null 2>&1 || ! rustc -vV 2>/dev/null | awk '
 /^host:/ {native=($2=="aarch64-apple-darwin")}
 /^release:/ {split($2,v,".");ok=(v[1]>1 || v[2]>=88)}
 END {exit !(native && ok)}'; then
 echo "Preparing a temporary native Rust toolchain..."
 while read -r part digest; do
   name="$part-1.100.1-aarch64-apple-darwin"
   download "https://static.rust-lang.org/dist/2026-11-27/$name.tar.xz" "$tools/$name.tar.xz" "$digest"
   tar xf "$tools/$name.tar.xz" -C "$tools"
   (cd "$tools/$name" && bash install.sh --disable-ldconfig --prefix="$tools/rust")
 done <<'PARTS'
cargo cac3f5071773bce283547d7077c6503762d416f30eaf6cfdb0fca7664bd1887f
rustc 48a4996564c1abca4cc127fb6c4a074fa3f30a5a4e28541352410507dd994201
rust-std 8095a1b29a4ea8cc9233515a47aacc7708c2ff79a5b9b914242ce4dff1627b84
PARTS
 export PATH="$tools/rust/bin:$PATH" CARGO_HOME="$tools/cargo-home"
fi
mkdir -p target
echo "Building Hex Helper for Apple Silicon. Keep Terminal open."
if [[ ${1:-} == --install ]]; then export HEX_INSTALL_DIRECT=1; fi
GITHUB_OUTPUT="$tools/output" CI=1 bash macos/build-app.sh
stage=$(sed -n 's/^stage=//p' "$tools/output")
app="$stage/Hex Helper.app"
[[ -d $app && -x "$app/Contents/MacOS/HexHelper" ]] || fail 'No app was built.'
codesign --verify --strict --deep "$app"
if [[ ${1:-} == --install ]]; then
 base="$HOME/Applications"
 mkdir -p "$base"
 dest="$base/Hex Helper.app"
 if [[ -L $dest ]]; then fail "Existing symlink left unchanged at $dest"; fi
 if [[ -e "$dest" ]]; then
  id=$(plutil -extract CFBundleIdentifier raw "$dest/Contents/Info.plist" 2>/dev/null || true)
  [[ $id == com.tihulu.hex-helper ]] || fail "An unrelated application already exists at $dest."
 fi
 "$app/Contents/MacOS/hex-helper" prepare-upgrade
 installDir=$(mktemp -d "$base/.hex-install.XXXXXXXX")
 ditto "$app" "$installDir/Hex Helper.app"
 codesign --verify --deep --strict "$installDir/Hex Helper.app"
 backup=''
 if [[ -e "$dest" ]]; then
  backup="$base/Hex Helper Backup $(date +%Y%m%d-%H%M%S).app"
  [[ ! -e "$backup" && ! -L "$backup" ]] || fail "Backup already exists."
  mv "$dest" "$backup"
  echo "Previous app saved at $backup"
 fi
 if ! mv -n "$installDir/Hex Helper.app" "$dest" || [[ -d "$installDir/Hex Helper.app" ]]; then
  if [[ -n "$backup" && ! -e "$dest" ]]; then mv "$backup" "$dest"; fi
  fail "Could not install the new app. Check $base."
 fi
 rmdir "$installDir"
 echo "Installed $dest"
 open -R "$dest"
 open "$dest"
else
 echo "$stage"
 open -R "$app"
fi
