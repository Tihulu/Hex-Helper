#!/bin/bash
# SPDX-License-Identifier: AGPL-3.0-only
# Hex Helper for Apple Silicon. The outer group keeps a piped install atomic
# with respect to shell parsing. No commands run until the group is complete.
(
set -euo pipefail
export PATH=/usr/bin:/bin:/usr/sbin:/sbin
umask 077
fail() { printf '%s\n' "$*" >&2; exit 1; }
[[ $(uname -s) == Darwin ]] || fail 'Hex Helper requires macOS 13.3 or later on Apple Silicon.'
[[ $(uname -m) == arm64 ]] || fail 'Use an Apple Silicon Mac and quit Rosetta before running Terminal.'
[[ $EUID -ne 0 ]] || fail 'Run as your own account without sudo.'
[[ ${HOME:-} == /* && $HOME != / ]] || fail 'A user home directory is required.'
IFS=. read -r major minor patch <<<"$(sw_vers -productVersion)"
(( major > 13 || (major == 13 && minor >= 3) )) || fail 'macOS 13.3 or later is required.'

version=0.12.10
sha=0628998dc2cfd48cc4c08c5b665fdc5989c965a09c59111b6b5d57e51d903ea7
[[ $sha =~ ^[0-9a-f]{64}$ ]] || fail 'The release checksum is missing.'
url="https://github.com/Tihulu/Hex-Helper/releases/download/v$version-macos/Hex-Helper-$version-arm64.dmg"
base="$HOME/Applications"
dest="$base/Hex Helper.app"
bundle_id=com.tihulu.hex-helper
check_existing() {
    [[ ! -L "$dest" ]] || fail "An existing symbolic link was left untouched at $dest."
    if [[ -e "$dest" ]]; then
        local id
        id=$(plutil -extract CFBundleIdentifier raw "$dest/Contents/Info.plist" 2>/dev/null || true)
        [[ $id == "$bundle_id" ]] || fail "An unrelated item was left untouched at $dest."
    fi
}
check_existing

work=$(mktemp -d "${TMPDIR:-/tmp}/hex-helper.XXXXXXXX")
image="$work/release.dmg"
mount="$work/mount"
stage=''
backup=''
attached=0
cleanup() {
    local rc=$?
    trap - EXIT INT TERM HUP
    set +e
    if [[ -n "$backup" && -d "$backup" && ! -e "$dest" && ! -L "$dest" ]]; then
        mv -n "$backup" "$dest" || printf 'The previous app is available at %s\n' "$backup" >&2
    fi
    if [[ -n "$stage" ]]; then rm -rf -- "$stage"; fi
    if [[ $attached == 1 ]]; then
        hdiutil detach "$mount" >/dev/null || { printf 'Eject %s in Finder.\n' "$mount" >&2; exit "$rc"; }
    fi
    rm -f -- "$image"
    rmdir "$mount" "$work" 2>/dev/null || true
    exit "$rc"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
trap 'exit 129' HUP

printf 'Downloading Hex Helper %s for Apple Silicon…\n' "$version"
curl -q --proto '=https' --proto-redir '=https' -fLsS --retry 3 --max-time 900 "$url" -o "$image"
digest=$(shasum -a 256 "$image")
[[ ${digest%% *} == "$sha" ]] || fail 'The disk image checksum failed. Your existing app was left in place.'
mkdir "$mount"
hdiutil attach -readonly -nobrowse -mountpoint "$mount" "$image" >/dev/null
attached=1
source_app="$mount/Hex Helper.app"
[[ -d "$source_app" && ! -L "$source_app" ]] || fail 'The disk image does not contain Hex Helper.app.'
codesign --verify --deep --strict "$source_app"
mkdir -p "$base"
stage=$(mktemp -d "$base/.hex-helper.XXXXXXXX")
candidate="$stage/Hex Helper.app"
ditto --rsrc --extattr --qtn "$source_app" "$candidate"
hdiutil detach "$mount" >/dev/null
attached=0

codesign --verify --deep --strict "$candidate"
contents="$candidate/Contents"
plist="$contents/Info.plist"
engine="$contents/MacOS/hex-helper"
[[ $(plutil -extract CFBundleIdentifier raw "$plist") == "$bundle_id" &&
   $(plutil -extract CFBundleShortVersionString raw "$plist") == "$version" &&
   $(plutil -extract CFBundleExecutable raw "$plist") == HexHelper ]] || fail 'Unexpected app identity or version.'
for binary in "$contents/MacOS/"{HexHelper,hex-helper} "$contents/Helpers/"{ffmpeg,whisper-cli-coreml,whisper-cli-metal,hex-system-audio}; do
    [[ -x "$binary" ]] || fail "Missing component at $binary."
done
[[ -s "$contents/Resources/models/ggml-tiny-q5_1.bin" &&
   -d "$contents/Resources/models/ggml-tiny-encoder.mlmodelc" ]] || fail 'The bundled Whisper model is incomplete.'
[[ $("$engine" --version) == "$version" ]] || fail 'Unexpected engine version.'

check_existing
if [[ -d "$dest" ]] && cmp -s "$dest/Contents/MacOS/HexHelper" "$contents/MacOS/HexHelper" &&
   cmp -s "$dest/Contents/_CodeSignature/CodeResources" "$contents/_CodeSignature/CodeResources" &&
   codesign --verify --deep --strict "$dest" >/dev/null 2>&1; then
    printf 'Hex Helper %s is already installed.\n' "$version"
else
    "$engine" prepare-upgrade
    if [[ -e "$dest" ]]; then
        backup="$base/Hex Helper Backup $(date +%Y%m%d-%H%M%S)-$$.app"
        [[ ! -e "$backup" && ! -L "$backup" ]] || fail 'Backup already exists.'
        mv -n "$dest" "$backup"
        printf 'Previous app saved at %s\n' "$backup"
    fi
    [[ ! -e "$dest" && ! -L "$dest" ]] || fail 'Installation location changed. Please retry.'
    mv -n "$candidate" "$dest"
    [[ ! -e "$candidate" && -x "$dest/Contents/MacOS/HexHelper" ]] || fail 'Could not install Hex Helper.'
fi
printf 'Hex Helper %s  •  %s\n' "$version" "$dest"
if [[ ${HEX_HELPER_NO_LAUNCH:-0} == 1 ]]; then exit 0; fi
open -R "$dest" || true
open "$dest" || fail 'Installed. Open Hex Helper from Finder and review any macOS security prompts.'
) </dev/null
