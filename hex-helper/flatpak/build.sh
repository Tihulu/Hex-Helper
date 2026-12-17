#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
set -euo pipefail
cd "$(dirname "$0")/.."
tools="$PWD/target/flatpak-tools"
mkdir -p "$tools/pulse" "$tools/licenses"
# GNOME SDK includes most media libraries; prefer the corresponding SDK tools.
if ! flatpak run --user --command=sh org.gnome.Sdk//49 -c 'test -x /usr/bin/pactl && test -x /usr/bin/parec'; then
  for tool in pactl parec; do
    install -m755 "$(command -v "$tool")" "$tools/pulse/$tool"
    cat > "$tools/$tool" <<SCRIPT
#!/bin/sh
export LD_LIBRARY_PATH="/app/lib/hex-pulse\${LD_LIBRARY_PATH:+:\$LD_LIBRARY_PATH}"
exec /app/lib/hex-pulse/$tool "\$@"
SCRIPT
    chmod 755 "$tools/$tool"
  done
  for lib in $(ldd "$(command -v pactl)" "$(command -v parec)" | awk '/libpulse.*=> \/.* / { print $3 }' | sort -u); do cp -L "$lib" "$tools/pulse/$(basename "$lib")"; done
  cp /usr/share/doc/pulseaudio-utils/copyright "$tools/licenses/pulseaudio"
  cp /usr/share/doc/libpulse0/copyright "$tools/licenses/libpulse"
fi
if ! flatpak run --user --command=sh org.gnome.Sdk//49 -c 'test -x /usr/bin/ffmpeg'; then
  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' EXIT
  (
    cd "$tmp"
    apt-get source ffmpeg
    cd ffmpeg-*/
    ./configure --disable-autodetect --disable-doc --disable-debug --disable-ffplay --disable-ffprobe --disable-network --disable-x86asm --disable-shared --enable-static
    make -j"$(nproc)" ffmpeg
    install -m755 ffmpeg "$tools/ffmpeg"
    cp COPYING.LGPLv2.1 "$tools/licenses/ffmpeg"
  )
fi
# Runtime smoke checks are mandatory before emitting a bundle.
flatpak-builder --user --force-clean --disable-rofiles-fuse --repo=target/flatpak-repo --install target/flatpak-build flatpak/io.github.Tihulu.HexHelper.json
flatpak run --user --command=sh io.github.Tihulu.HexHelper -c '
 set -eu
 hex-helper --version
 command -v pactl
 command -v parec
 pactl --version
 parec --version
 ffmpeg -version
 find /usr/lib -name libwebkit2gtk-4.1.so.0 | grep -q .
 test -r /app/bin/models/ggml-tiny-q5_1.bin
 /app/bin/runtimes/whisper-cli-cpu --help >/dev/null 2>&1
'
flatpak build-bundle target/flatpak-repo ../Hex-Helper-Linux-x86_64.flatpak io.github.Tihulu.HexHelper stable
