#!/bin/bash
# SPDX-License-Identifier: AGPL-3.0-only
# Build an independent, offline-only FFmpeg for capture and common file formats.
set -euo pipefail
[[ $(uname -s)-$(uname -m) == Darwin-arm64 ]] || exit 1
export MACOSX_DEPLOYMENT_TARGET=13.3
script=$(cd "$(dirname "$0")" && pwd)/build-ffmpeg.sh
dest=${1:?Specify the output directory}
mkdir -p "$dest"
dest=$(cd "$dest" && pwd)
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
cd "$scratch"
version=9.1
archive=ffmpeg-$version.tar.xz
sha=1a4d394ae63d190a526cd052eb4415c156b5c5e2df37efab41a7de0b8fde2433
curl --proto '=https' --proto-redir '=https' -fLsS --retry 3 --max-time 300 \
  "https://ffmpeg.org/releases/$archive" -o "$archive"
echo "$sha  $archive" | shasum -a 256 -c -
tar xf "$archive"
cd "ffmpeg-$version"
# No Homebrew libraries or paths may be needed on the user's Mac.
./configure --arch=arm64 --cc=clang --disable-shared --enable-static \
  --disable-doc --disable-debug --disable-autodetect --disable-network \
  --disable-ffplay --disable-ffprobe --disable-everything --enable-ffmpeg \
  --enable-avfoundation --enable-indev=avfoundation --enable-zlib \
  --enable-protocol=file,pipe,fd \
  --enable-demuxer=aac,ac3,aiff,amr,ape,asf,au,caf,dts,eac3,flac,flv,matroska,mov,mp3,mpegps,mpegts,ogg,wav,w64,wv,avi \
  --enable-parser=aac,aac_latm,ac3,dca,flac,mpegaudio,opus,vorbis \
  --enable-decoder='aac,aac_latm,ac3,alac,amrnb,amrwb,ape,dca,eac3,flac,mp1,mp1float,mp2,mp2float,mp3,mp3float,opus,vorbis,wavpack,wmav1,wmav2,wmapro,wmalossless,pcm_*,adpcm_*' \
  --enable-encoder=pcm_s16le --enable-muxer=pcm_s16le,wav \
  --enable-filter=aresample,aformat,anull,atrim,pan \
  --extra-cflags='-mmacosx-version-min=13.3' --extra-ldflags='-mmacosx-version-min=13.3' >config-summary || {
    tail -100 ffbuild/config.log
    exit 1
  }
grep -q '^#define CONFIG_AVFOUNDATION_INDEV 1' config_components.h
make -j "${HEX_BUILD_JOBS:-3}" ffmpeg >build.log || { tail -60 build.log; exit 1; }
./ffmpeg -version
./ffmpeg -hide_banner -devices 2>&1 | grep -i avfoundation
# Decode a second of silence without asking the build machine for mic access.
python3 - <<'PY'
import wave
with wave.open('silence.wav', 'wb') as w:
    w.setparams((2,2,48000,0,'NONE',''))
    w.writeframes(bytes(48000*4))
PY
./ffmpeg -nostdin -loglevel error -i silence.wav -vn -ac 1 -ar 16000 -f s16le pipe:1 > decoded.pcm
test "$(wc -c < decoded.pcm | tr -d ' ')" = 32000
mkdir -p "$dest/source"
install -m 755 ffmpeg "$dest/ffmpeg"
cp COPYING.LGPLv2.1 LICENSE.md "../$archive" "$dest/source/"
cp "$script" "$dest/source/build-ffmpeg.sh"
