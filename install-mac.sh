#!/bin/bash
# SPDX-License-Identifier: AGPL-3.0-only
# Hex Helper 0.12.9 for Apple Silicon. Download and verify the source archive.
(
set -euo pipefail
umask 077
die() { echo "$*" >&2; exit 1; }
[[ $(uname -s) == Darwin ]] || die 'macOS 13.3+ required.'
[[ $(uname -m) == arm64 ]] || die 'Run Terminal natively on Apple Silicon, without Rosetta.'
[[ $EUID != 0 ]] || die 'Run as your regular user, without sudo.'
version=$(sw_vers -productVersion)
IFS=. read -r major minor rest <<< "$version"
(( major > 13 || (major == 13 && minor >= 3) )) || die 'macOS 13.3+ required.'
export PATH="/opt/homebrew/bin:$HOME/.cargo/bin:$PATH"
xcode-select -p >/dev/null 2>&1 || die 'Run xcode-select --install first. Retry after installation.'
dest="$HOME/Applications/Hex Helper.app"
if [[ -e "$dest" || -L "$dest" ]]; then dest="$HOME/Applications/Hex Helper 0.12.9.app"; fi
[[ ! -e "$dest" && ! -L "$dest" ]] || die "Already exists, leaving unchanged: $dest"
tmp=$(mktemp -d "${TMPDIR:-/tmp}/hex-build.XXXXXXXX")
trap 'rm -rf -- "$tmp"' EXIT
curl --proto '=https' --proto-redir '=https' -fLsS --retry 2 --max-time 180 \
  'https://raw.githubusercontent.com/Tihulu/Hex-Helper/27d8bc7d4440f226648075fd551fe0fb5be9f9cf/Hex-Helper-0.12.9-AppleSilicon-Builder.zip' -o "$tmp/src.zip"
digest=$(shasum -a 256 "$tmp/src.zip")
[[ ${digest%% *} == b4f9bb182a9fbb44c99b774b11300f422ee3bbfbd4540cf8a3e81d5d42db2d93 ]] || die 'Archive checksum failed.'
ditto -x -k "$tmp/src.zip" "$tmp/source"
cd "$tmp/source/Hex-Helper-0.12.9-AppleSilicon-Builder"
packages=()
if ! command -v cargo >/dev/null || ! command -v rustc >/dev/null; then packages+=(rust); fi
command -v cmake >/dev/null || packages+=(cmake)
command -v ffmpeg >/dev/null || packages+=(ffmpeg)
command -v python3.12 >/dev/null || packages+=(python@3.12)
[[ -x /opt/homebrew/opt/openssl@3/bin/openssl ]] || packages+=(openssl@3)
if (( ${#packages[@]} )); then
 command -v brew >/dev/null || die 'Install Homebrew from https://brew.sh and try again.'
 echo "Homebrew packages: ${packages[*]}"
 brew install "${packages[@]}"
fi
echo 'Building Hex Helper 0.12.9 with Metal and Core ML…'
CI=1 bash Build.command </dev/null
apps=(hex-helper/target/Mac.*/"Hex Helper.app")
[[ ${#apps[@]} == 1 && -d "${apps[0]}" ]] || die 'Expected a single application bundle.'
app="${apps[0]}"
codesign --verify --deep --strict "$app"
[[ $("$app/Contents/MacOS/hex-helper" --version) == "0.12.9" ]] || die 'Unexpected application version.'
mkdir -p "$HOME/Applications"
mv -n "$app" "$dest"
[[ ! -e "$app" ]] || die 'Destination already exists.'
echo "Installed $dest"
open "$dest"
)
