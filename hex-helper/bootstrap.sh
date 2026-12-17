#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Only install the individually verified Rust sources in this manifest.
(
 set -euo pipefail
 umask 077
 revision=0bc68ca3bae624349f6907acd9ae678df96e7081
 repo=Tihulu/Hex-Helper
 # A source archive carries the exact manifest. Prefer that local copy.
 local_root=
 if [[ -n ${BASH_SOURCE[0]:-} && -f ${BASH_SOURCE[0]:-} ]]; then
   here=$(cd "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
   if [[ -f "$here/Cargo.toml" && -f "$here/../LICENSE" ]]; then local_root=$(cd "$here/.." && pwd); fi
 fi
 tmp=$(mktemp -d)
 trap 'rm -rf -- "$tmp"' EXIT
 cd "$tmp"
 cat > checksums <<'SUMS'
0d96a4ff68ad6d4b6f1f30f713b18d5184912ba8dd389f86aa7710db079abcb0  LICENSE
b2fa9b06e81791da597c3a6ceed2e2d1ddf471342b3656cb5966cdd7570e60de  hex-helper/.gitignore
da060a23bef4b39539b425e35f07f25a2bd60ff576b3af5470d8cfd94a261305  hex-helper/Cargo.lock
a252716f4a651d4f77ebcd27cf50878fdf772f5630bfa749940d9a98e42e7d66  hex-helper/Cargo.toml
b18d4889fca16d3edbfe02ee8cb7138155299af0f6c1b292828ca19db4178e01  hex-helper/INSTALL.md
a740187be3372b59a2d38aa05f2ed6d21b8765bb2072512d59cb3d3f2396513a  hex-helper/PORTABLE.md
ba8600007c21ab819d4a2a4438b9be7ea6992bfd148a2e4f43bee60a1c049eaa  hex-helper/README.md
b5d65a59060e68c4ff940e1eddfa6f94b2d68fdf58ed7f4dd57721c997e35e9d  hex-helper/WHISPER-LICENSE
1dcaabe1dd60607d7f66b0327a06ec75edca6d77265aac144c39b87b77f1d09f  hex-helper/build-portable.ps1
cddc4e2da049258c9d25c02b4eb462ad58f48e1ce77bfe33da4544b6b8c4ccab  hex-helper/build-portable.sh
3f22afd1e12a904bcf36aeff8735cb4bc24bb0aa42e1db25f029b24874530ca3  hex-helper/build-speech.sh
71915253b171d8bd3103816c39617d9c753dd654debd01a0e77d8ed019ddd15b  hex-helper/extension/appearance.css
dd902ddd21206b8d5dace10b307b87703a750f6cd188782ff8caca20a6be77b4  hex-helper/extension/appearance.js
702b654429f17cc0b7125e33f9e4aaf88d749e5e0f439b4c91e5621ba61e41f7  hex-helper/extension/brave.json
6f7ad6f2263619e03b5da6a1b3c084958450b5b0dba5a00d7985e114194b0f7b  hex-helper/extension/bridge.js
9f00b17db1705bcef80fc173db9f380c66ecd90aaf2a31070a2c0aba58eb38ca  hex-helper/extension/firefox.json
3f7cbe241ff86638084799c31c6b12fee82834eb0285f39d0737f7f271ed0a46  hex-helper/extension/popup.html
1ae99f61afe9b7c281fe0df81134df2ae4b109582d88a1bf995e77046602095a  hex-helper/extension/popup.js
ab12296a5dc5f8c9e95bf9051c63440c56e548864ca883c717cb6cfae1c1abd6  hex-helper/extension/transport.js
6fbdea5c8930aad49c8ce56bb334fb1dd63c30d79aba02fda61972e923d18671  hex-helper/extension/video.js
f5a30d4a331d8b41c6dbd7a38f98696518ffd9aefde34d204c2a60b78b20050c  hex-helper/gpu-build.sh
1e1808156f88a02d3735c3dc87fc2397f872985ce1fae3a2c72b0e4317d19a5e  hex-helper/install.sh
865eb987318565ea24d5e1ac1810be3fe079765d66233c5b79721c869ca3fdf4  hex-helper/macos/Info.plist
c8299b62bbb27126e6980e6aba7d5c6a05e23e5bbd851ad340e84c92d51a7bf2  hex-helper/src/accelerator.rs
65b550ff1798ed2b56573f651bea5162a453c929ac09fda1c456eb2cf7453867  hex-helper/src/accounts.rs
34d76205483caf00d1014acc7c67e18fe9ca8cc654de38344c0cc7805e86c95f  hex-helper/src/audio.rs
ca82fe5e0b7c030f38214efdd75b27cc9a8f96b4bad01953bd588db804f40da4  hex-helper/src/browser.rs
f20b56c3ff914cff419ed8296a5f192cbcd5c76a065ea908a661697aafcbb03b  hex-helper/src/browser_link.rs
77a3c6ce27406a118a09b790bfdd155ae03c389b2bc91f6741f30831631dfdde  hex-helper/src/common.rs
e7692af20a179764a9383b9c13f21f62673e6c18e502f668ac22924d8f77c3f4  hex-helper/src/documents.rs
fec63322066ad8d7518eb48b648c93c8dda0f6fccbd76018a68d68a066e78fd2  hex-helper/src/extract_pair.py
07c14000dbb519da8490cefa1a22c8328128e186f997aa7560a0a95114e83ed0  hex-helper/src/layout.rs
30273936db004ae8919231fdcee553797defd4feeacc0ffcbb7477501390bfcb  hex-helper/src/main.rs
95279a8df30bc5f16854e7e8373bbd312f67bfb4e6d028b51c949e1e773435f9  hex-helper/src/market.rs
3f818f2e95fe64f42b63b4a2a98c9eb5ca517e22975d12633298f3f04015e66b  hex-helper/src/mcp.rs
e2dd99dbf2772eb21ab79781011663726c2202c35cfb64a67ccb6467c8bbc171  hex-helper/src/media.rs
5ef528ea4ee6a4c035425b4c1b696c1ddf33d4f499bd3e799321eda40c823ba5  hex-helper/src/memory.rs
73bc6d2e1de7df7fdd3fd362ad0837a05b034248448cbd988a2390ab64090e33  hex-helper/src/monitor.rs
dc79eefa514acb19ebcc5f60fb54508a57f17329cbdee2f33f92c1783550e27e  hex-helper/src/neural.py
10c1f2bb1586359a5c1ce32e6dc3ac1ef60db4c2c74e75128ac07bbf628d3787  hex-helper/src/neural.rs
ad290aab39171922aceb08716a9ee9d61418ef92a6e2643daed89f7534a2ec99  hex-helper/src/portable.rs
eb33d047262b5fbcedc104e05aef24e031762717ecc4fb34e5831f1b154c5874  hex-helper/src/portable_audio.rs
d1060eb08b63268dc68b3bd3aa568194ca1dc98d5ca6e4e61c03672dbff378c3  hex-helper/src/prepare_neural.py
924a6f2fb325cf7b122166dd70379f490a8126c1dda1bcd1432aa79395a1c7ab  hex-helper/src/prepare_translation.py
ff8cfe253acea1dd4a1132a4d1529b4018593c59767311c3f297bf18bb3af815  hex-helper/src/providers.rs
1cb5f049c361bd831a12d28fc9c2526b11dbd16d68f14f7590d96526d445e9b6  hex-helper/src/registration.rs
bf642ed5f15eef61560d8f6e3fcec9015b6a6568d0c24b2e134b261077d7f5e5  hex-helper/src/schema.sql
432e8732a6b2d763a8e6003114f95afa477ba517063938972f83be00f68e7f73  hex-helper/src/server.rs
824eb21072efb5ec0d31c9e990f28c8f6c0143f8a029834fed06852c0e7d04b9  hex-helper/src/store.rs
3b15186c142ab5c06043b404e1706653ec30ddae1493bfa777cb6eea855fa914  hex-helper/src/studio.rs
baf8c411062a6bc85688a41e37933922a61c832dc447e285753bab73a2a59042  hex-helper/src/subtitles.rs
057f571af6ae180a02df2193e1bd65a3125918aa88353947547625faaab31ff2  hex-helper/src/translate.py
6d53832857ece710f8caeca6d293488829221bb872cbf28ae3d42f741b08b30f  hex-helper/tests/appearance_qa.py
b7e799696b111325b4911aae01e508b2189cc9792a73d6178c8a89a68ed858c4  hex-helper/tests/audio_clock.test.cjs
d50f015daf0e91671afa9ace86f408594500761b45e357c244f93239dcd4fdcb  hex-helper/tests/browser_link.test.cjs
3806e442a972e75bdea0a1c58c88c507327932cf45f8ff48afc7556bf88e8223  hex-helper/tests/browser_qa.py
752f355a0509f086c0e187df8fce0fad3b46ab19a19a584bb3034e4ecf04c57d  hex-helper/tests/language_timing.test.cjs
8a4da2a3d603f9597805936efea7f22662e828cd28c73206cbaeebbae9ad682d  hex-helper/tests/monitor_qa.py
97cbc723ebf4c094dff8ad65d313c81fe57a6e5e9002eb80b9de07e03f2848ba  hex-helper/tests/playback_qa.py
74e834b8fd1663d729495248feb4c36a5900933becb82e3059d51ff8d7f5ae09  hex-helper/tests/stop_bridge.test.cjs
9a33d7b825fc8f3120193876b7d193d8317c1b2d202ac53059759ada186591ef  hex-helper/tests/test_caption_stop.py
5e8ea0cec5ceb47fe672a677f4470e9cf775788bbd7780df77b22271de2c3234  hex-helper/tests/test_helper.py
27d68aa7bae96f091d0e3005885a29c961dc20b4dcd08ccf0bdd74e939d48b3b  hex-helper/tests/ui.test.cjs
59d75d119dd3d8dbf8b3529ac1d6eff3f9c02a9ec50cc6590496126c52b3f3da  hex-helper/toolchain.sh
4cd1689fc569db078bc18cc872e152b88966c0145cb74dc428aa09b4c9fd34df  hex-helper/ui/app.js
47094bb450feb669b8d28423decd8c1dec163e794f88a5f2353c206b14850898  hex-helper/ui/create.css
45673cbed7071a4ec84e419d1b3bee113524ec2377635f67d00797152f7dbd09  hex-helper/ui/create.js
7bb5eff5c5c2706fbb92d3ecd5ebcb501401a081cbbca53045d5cd4b99ca92c5  hex-helper/ui/icon.svg
af0fb67cf3adad9b6cc58ca7656d25d27e1113fb8f3cbe3fc97a58f65e8ff5f2  hex-helper/ui/index.html
a446538050ea56ffb9d03446f3252c9e4efd9fc658407c8359f58840ef34f198  hex-helper/ui/lesson.html
0327666a182b922cf021dbb863516afde3b98dac6c10ae8ec17a0d2cef671d46  hex-helper/ui/market.js
b752a67780495826d6663f86e3e3da68e8960ceb2e3e6a6405dc051e0ffadaea  hex-helper/ui/studio.js
369a63b3d7c749b46b31da4ffb94b1924c7578cd3be83db045f8f10f9d19e2cc  hex-helper/ui/style.css
5f5f613a7035a25325fd0c0b650e276b81e0d371b5de35c01e4ce3ba88a4e58b  hex-helper/ui/workspace.js
8d5f70294377afc9a7d0a2ae6a4d5ea7ce5ae7854e36e157962aa458b2180b9d  hex-helper/whisper-framework.c
SUMS
 paths=()
 while read -r hash file; do
   [[ $hash =~ ^[0-9a-f]{64}$ && $file =~ ^(LICENSE|hex-helper/[A-Za-z0-9./_-]+)$ && $file != *..* ]] || { echo "Invalid file manifest." >&2; exit 1; }
   paths+=("$file")
 done < checksums
 [[ ${#paths[@]} -eq 75 ]] || { echo 'Incomplete file manifest.' >&2; exit 1; }
 fetch=(curl --proto '=https' --proto-redir '=https' -fsSL --retry 2)
 if [[ -n "$local_root" ]]; then
   for path in "${paths[@]}"; do
     [[ -f "$local_root/$path" && ! -L "$local_root/$path" ]] || { echo "Missing file $path" >&2; exit 1; }
     mkdir -p "$(dirname "$path")"
     cp -- "$local_root/$path" "$path"
   done
 elif "${fetch[@]}" --max-time 150 "https://codeload.github.com/$repo/tar.gz/$revision" -o repo.tar.gz; then
   prefix=$(tar -tzf repo.tar.gz | sed -n '1{s#/.*##;p;}')
   [[ $prefix =~ ^[A-Za-z0-9._-]+$ && $prefix != . && $prefix != .. ]] || exit 1
   entries=()
   for path in "${paths[@]}"; do entries+=("$prefix/$path"); done
   tar -xzf repo.tar.gz --no-same-owner --no-same-permissions --strip-components=1 -- "${entries[@]}"
 else
   echo 'Retrying the pinned source files individually…'
   for path in "${paths[@]}"; do
     mkdir -p "$(dirname "$path")"
     "${fetch[@]}" --max-time 40 "https://raw.githubusercontent.com/$repo/$revision/$path" -o "$path"
   done
 fi
 for path in "${paths[@]}"; do
   [[ -f $path && ! -L $path ]] || { echo "Missing file $path" >&2; exit 1; }
 done
 sha256sum --check --strict --quiet checksums
 if [[ -z "$local_root" ]]; then
   # Only this explicit online installer can opt into a first-time speech build.
   current="${XDG_DATA_HOME:-$HOME/.local/share}/jarvis/hex-helper/current"
   if [[ -z ${HEX_HELPER_BUILD_SPEECH+x} && ! -x "$current/runtimes/whisper-cli-cpu" ]]; then
     if command -v c++ >/dev/null && { command -v cmake >/dev/null || { [[ ${HEX_HELPER_BUILD_GPU:-0} == 1 ]] && command -v make >/dev/null; }; }; then
       echo "Checking installed models and adding missing local Whisper components."
       export HEX_HELPER_BUILD_SPEECH=1
     else
       echo "No CMake or C++ compiler. Use your existing Hex or Media Center model, player subtitles, or the prebuilt Linux package for bundled speech."
     fi
   fi
 fi
 echo "Installing Hex Helper 0.10.0 in the current user account."
 bash hex-helper/install.sh
)
