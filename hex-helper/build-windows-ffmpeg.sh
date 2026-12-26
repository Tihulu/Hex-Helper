#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Build the Windows decoder on a Linux host with MinGW-w64. Bundle its matching
# source and rebuild instructions. The native Windows job runs the decoder.
set -euo pipefail
script=$(realpath "$0")
dest=${1:?Specify the output directory}
mkdir -p "$dest/source"
dest=$(realpath "$dest")
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
cd "$scratch"
version=9.1
archive=ffmpeg-$version.tar.xz
sha=1a4d394ae63d190a526cd052eb4415c156b5c5e2df37efab41a7de0b8fde2433
curl --proto '=https' --proto-redir '=https' -fLsS --retry 3 --max-time 300 \
  "https://ffmpeg.org/releases/$archive" -o "$archive"
echo "$sha  $archive" | sha256sum --strict -c -
tar xf "$archive"
cd "ffmpeg-$version"
./configure --enable-cross-compile --target-os=mingw32 --arch=x86_64 \
  --cross-prefix=x86_64-w64-mingw32- --disable-x86asm --extra-ldflags=-static \
  --disable-shared --enable-static --disable-doc --disable-debug \
  --disable-autodetect --disable-network --disable-ffplay --disable-ffprobe \
  --disable-everything --enable-ffmpeg --enable-indev=dshow \
  --enable-protocol=file,pipe,fd \
  --enable-demuxer=aac,ac3,aiff,amr,ape,asf,au,caf,dts,eac3,flac,flv,matroska,mov,mp3,mpegps,mpegts,ogg,wav,w64,wv,avi \
  --enable-parser=aac,aac_latm,ac3,dca,flac,mpegaudio,opus,vorbis \
  --enable-decoder='aac,aac_latm,ac3,alac,amrnb,amrwb,ape,dca,eac3,flac,mp1,mp1float,mp2,mp2float,mp3,mp3float,opus,vorbis,wavpack,wmav1,wmav2,wmapro,wmalossless,pcm_*,adpcm_*' \
  --enable-encoder=pcm_s16le --enable-muxer=pcm_s16le,wav \
  --enable-filter=aresample,aformat,anull,atrim,pan >config-summary || {
    tail -100 ffbuild/config.log
    exit 1
  }
grep -q '^#define CONFIG_DSHOW_INDEV 1' config_components.h
make -j "${HEX_BUILD_JOBS:-3}" ffmpeg.exe >build.log || { tail -60 build.log; exit 1; }
x86_64-w64-mingw32-objdump -p ffmpeg.exe >headers
grep 'DLL Name:' headers
if grep -Eiq 'DLL Name: (libgcc|libwinpthread|libstdc)' headers; then
  echo 'Unexpected MinGW runtime dependency' >&2
  exit 1
fi
install -m 755 ffmpeg.exe "$dest/ffmpeg.exe"
cp COPYING.LGPLv2.1 LICENSE.md "../$archive" "$dest/source/"
cp "$script" "$dest/source/build-windows-ffmpeg.sh"
