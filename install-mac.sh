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

version=0.12.16
sha=c3f6a0e923a5fc1a00a53727794bbeaec7a4ea3f253e1a98c4dfb6e945310c6b
[[ $sha =~ ^[0-9a-f]{64}$ ]] || fail 'The release checksum is missing.'
url="https://github.com/Tihulu/Hex-Helper/releases/download/v$version-macos/Hex-Helper-$version-arm64.dmg"
bundle_id=com.tihulu.hex-helper
user_apps="$HOME/Applications"
shared_apps=/Applications
[[ ! -L "$user_apps" ]] || fail "Refusing to follow a symbolic link at $user_apps."
# Only recognize regular Hex Helper bundles owned by this user. Never run
# anything from an old copy to find its version.
app_version() {
    local app=$1 info="$1/Contents/Info.plist" program value
    [[ -d "$app" && -O "$app" && ! -L "$app" && ! -L "$app/Contents" &&
       -f "$info" && ! -L "$info" && ! -L "$app/Contents/MacOS" &&
       -x "$app/Contents/MacOS/hex-helper" && ! -L "$app/Contents/MacOS/hex-helper" ]] || return 1
    [[ $(plutil -extract CFBundleIdentifier raw "$info" 2>/dev/null) == "$bundle_id" ]] || return 1
    program=$(plutil -extract CFBundleExecutable raw "$info" 2>/dev/null) || return 1
    [[ $program == HexHelper || $program == hex-helper ]] || return 1
    value=$(plutil -extract CFBundleShortVersionString raw "$info" 2>/dev/null) || return 1
    [[ $value =~ ^[0-9]{1,6}\.[0-9]{1,6}\.[0-9]{1,6}$ ]] || return 1
    printf '%s\n' "$value"
}
older() {
    local a b c x y z
    IFS=. read -r a b c <<<"$1"
    IFS=. read -r x y z <<<"$2"
    (( 10#$a < 10#$x || (10#$a == 10#$x && (10#$b < 10#$y ||
       (10#$b == 10#$y && 10#$c < 10#$z))) ))
}
# Upgrade a writable, user-owned Finder installation in place. Otherwise
# keep the original per-user location. Never request administrator access.
base=$user_apps
shared="$shared_apps/Hex Helper.app"
if [[ -d "$shared_apps" && ! -L "$shared_apps" && -w "$shared_apps" ]] &&
   app_version "$shared" >/dev/null; then
    base=$shared_apps
elif [[ -e "$shared" || -L "$shared" ]]; then
    printf 'Leaving the unmanaged or protected copy in place at %s\n' "$shared" >&2
fi
dest="$base/Hex Helper.app"
check_existing() {
    local current
    [[ ! -L "$base" && ! -L "$dest" ]] || fail "A symbolic link was left untouched at $dest."
    if [[ -e "$dest" ]]; then
        current=$(app_version "$dest") || fail "Unrecognized application left untouched at $dest."
        if older "$version" "$current"; then fail "A newer version ($current) is already installed at $dest."; fi
    fi
}
check_existing

work=$(mktemp -d "${TMPDIR:-/tmp}/hex-helper.XXXXXXXX")
image="$work/release.dmg"
mount="$work/mount"
stage=''
previous=''
candidate=''
candidate_id=''
committed=0
attached=0
identity() { stat -f '%d:%i' "$1"; }
cleanup() {
    local rc=$?
    trap - EXIT INT TERM HUP
    set +e
    # Roll back only our own replacement. Never overwrite another install.
    if [[ -n "$previous" && -d "$previous" && $committed == 0 ]]; then
        if [[ ! -e "$candidate" && ! -L "$dest" && -d "$dest" &&
              $(identity "$dest") == "$candidate_id" ]]; then
            mv -n "$dest" "$candidate"
        fi
        if [[ ! -e "$dest" && ! -L "$dest" ]]; then
            mv -n "$previous" "$dest"
        fi
        if [[ -d "$previous" ]]; then
            printf 'Previous app retained at %s\n' "$previous" >&2
            stage=''
        else
            printf 'Restored the previous app at %s\n' "$dest" >&2
        fi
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
if [[ -n ${HEX_HELPER_DMG_PATH:-} ]]; then
    [[ $HEX_HELPER_DMG_PATH == /* && -f "$HEX_HELPER_DMG_PATH" ]] || fail 'Choose a local disk image using its full path.'
    cp "$HEX_HELPER_DMG_PATH" "$image"
else
    curl -q --proto '=https' --proto-redir '=https' -fLsS --retry 3 --max-time 900 "$url" -o "$image"
fi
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
for binary in "$contents/MacOS/"{HexHelper,hex-helper} "$contents/Helpers/"{llama-server,ffmpeg,whisper-cli-coreml,whisper-cli-metal,hex-system-audio}; do
    [[ -x "$binary" ]] || fail "Missing component at $binary."
done
[[ -s "$contents/Resources/models/ggml-tiny-q5_1.bin" &&
   -d "$contents/Resources/models/ggml-tiny-encoder.mlmodelc" ]] || fail 'The bundled Whisper model is incomplete.'
[[ $("$engine" --version) == "$version" ]] || fail 'Unexpected engine version.'

# Enumerate only the exact names used by older installers. Check the
# version inside each app, including on an otherwise idempotent install.
is_old_copy() {
    local path=$1 name=${1##*/} v numeric dated
    [[ $path != "$dest" && -d "$path" && ! -L "$path" ]] || return 1
    numeric='^Hex Helper [0-9]+\.[0-9]+\.[0-9]+\.app$'
    dated='^Hex Helper Backup [0-9]{8}-[0-9]{6}(-[0-9]+)?\.app$'
    [[ $name == 'Hex Helper.app' || $name =~ $numeric || $name =~ $dated ]] || return 1
    v=$(app_version "$path") || return 1
    older "$v" "$version"
}
old_count=0
for dir in "$user_apps" "$shared_apps"; do
    [[ -d "$dir" && -w "$dir" && ! -L "$dir" ]] || continue
    for copy in "$dir/Hex Helper.app" "$dir/Hex Helper "[0-9]*.app "$dir/Hex Helper Backup "*.app; do
        if is_old_copy "$copy"; then
            old_paths[$old_count]=$copy
            old_ids[$old_count]=$(identity "$copy")
            old_count=$((old_count+1))
        fi
    done
done
check_existing
same=0
if [[ -d "$dest" ]] && cmp -s "$dest/Contents/MacOS/HexHelper" "$contents/MacOS/HexHelper" &&
   cmp -s "$dest/Contents/_CodeSignature/CodeResources" "$contents/_CodeSignature/CodeResources" &&
   codesign --verify --deep --strict "$dest" >/dev/null 2>&1; then
    same=1
    printf 'Hex Helper %s is already installed.\n' "$version"
fi
if (( !same || old_count > 0 )); then "$engine" prepare-upgrade; fi
if (( !same )); then
    check_existing
    candidate_id=$(identity "$candidate")
    if [[ -e "$dest" ]]; then
        previous="$stage/previous.app"
        mv -n "$dest" "$previous"
        [[ -d "$previous" && ! -e "$dest" ]] || fail 'Could not stage the previous app.'
    fi
    [[ ! -e "$dest" && ! -L "$dest" ]] || fail 'Installation location changed. Please retry.'
    mv -n "$candidate" "$dest"
    [[ ! -e "$candidate" && $(identity "$dest") == "$candidate_id" ]] || fail 'Could not install Hex Helper.'
fi
codesign --verify --deep --strict "$dest"
[[ $(app_version "$dest") == "$version" && $("$dest/Contents/MacOS/hex-helper" --version) == "$version" ]] ||
    fail 'The installed app failed its version check.'
if [[ ${HEX_HELPER_NO_LAUNCH:-0} != 1 ]]; then
    open "$dest" || fail 'Cannot open Hex Helper. Review any macOS security prompts.'
fi
# The previous canonical app is still recoverable until this point.
committed=1
if [[ -n "$previous" ]]; then
    rm -rf -- "$previous"
    printf 'Removed the previous installation.\n'
fi
for ((i=0; i<old_count; ++i)); do
    copy=${old_paths[$i]}
    if [[ ! -L ${copy%/*} ]] && is_old_copy "$copy" && [[ $(identity "$copy") == "${old_ids[$i]}" ]]; then
        if rm -rf -- "$copy"; then
            printf 'Removed older Hex Helper copy at %s\n' "$copy"
        else
            printf 'Could not fully remove %s. The current version is installed.\n' "$copy" >&2
        fi
    fi
done
printf 'Hex Helper %s  •  %s\n' "$version" "$dest"
if [[ ${HEX_HELPER_NO_LAUNCH:-0} != 1 ]]; then open -R "$dest" || true; fi
) </dev/null
