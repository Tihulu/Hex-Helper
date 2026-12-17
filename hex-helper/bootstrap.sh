#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Only install the individually verified Rust sources in this manifest.
(
 set -euo pipefail
 umask 077
 revision=ecb66402a10f792c4dd98d83330f11571ea77cc0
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
ef6b876ae330cd6edd8463a6110c0fba9fae5dbe38e5682a5eb13ab12cb3dd3d  hex-helper/Cargo.lock
8d9775e986b42a5c116646c0ad6c66f8c2859c5ee18430a7db8bddb0578f5ea4  hex-helper/Cargo.toml
2b7acf8433a070aed27b9d7a6ba251fcf9a80026bc40d01044c880af2015b356  hex-helper/INSTALL.md
558467fcd671876fc2d3659a5c70f0bd179ae50f9abfb4fa0016590c2e5347d3  hex-helper/PORTABLE.md
63e14d2f1d2c02f004f0cb3dc1fdec1ec9c0e684771a656f4c1d9e317d1ec487  hex-helper/README.md
b5d65a59060e68c4ff940e1eddfa6f94b2d68fdf58ed7f4dd57721c997e35e9d  hex-helper/WHISPER-LICENSE
e5682391b820bfcb740423cf7edcbefcc4e7981ba97b4b0f3a5341f7b597fb27  hex-helper/build-portable.ps1
e62fa950349e4a959456c8f77fba1f85c0220c7092f166471e79ef1b0eeaff4c  hex-helper/build-portable.sh
3f22afd1e12a904bcf36aeff8735cb4bc24bb0aa42e1db25f029b24874530ca3  hex-helper/build-speech.sh
5ffec7f848528d6e88d1c44d055120bbe21a070b7959af8eca2b7c56f3cb7e6c  hex-helper/build.rs
71915253b171d8bd3103816c39617d9c753dd654debd01a0e77d8ed019ddd15b  hex-helper/extension/appearance.css
dd902ddd21206b8d5dace10b307b87703a750f6cd188782ff8caca20a6be77b4  hex-helper/extension/appearance.js
0d2ec55da8f820abb15296f055336fdec85dd98387e0dae75288173b4e4f403c  hex-helper/extension/brave.json
6f7ad6f2263619e03b5da6a1b3c084958450b5b0dba5a00d7985e114194b0f7b  hex-helper/extension/bridge.js
67a9cd7d1390b357e127f7d46517f2746fc06994f7fcf9dbe3bc589a13490e4b  hex-helper/extension/firefox.json
3f7cbe241ff86638084799c31c6b12fee82834eb0285f39d0737f7f271ed0a46  hex-helper/extension/popup.html
6a942a9927f9260e8ad922704578fc25aa24efa0e74eb77537071377b82e5d65  hex-helper/extension/popup.js
ab12296a5dc5f8c9e95bf9051c63440c56e548864ca883c717cb6cfae1c1abd6  hex-helper/extension/transport.js
6fbdea5c8930aad49c8ce56bb334fb1dd63c30d79aba02fda61972e923d18671  hex-helper/extension/video.js
0d6f687b2e8275cf05815a76871da92b2f11479ef5dc24e5d5d8c0dbbeb99c71  hex-helper/flatpak/build.sh
3eb08c401827d7c9a4c9406842bba8cb8c019e3bb0a105ba58da4818ec91d517  hex-helper/flatpak/io.github.Tihulu.HexHelper.desktop
a1ca3ff7e3125587c8bcf3939ea23e541dbaa463187e06bf622a354731f297b6  hex-helper/flatpak/io.github.Tihulu.HexHelper.json
1ad6c33e25bd395014bf6e2ac772c8e362ef8cbbe5566eb26930a9c801aa51bc  hex-helper/flatpak/io.github.Tihulu.HexHelper.metainfo.xml
f5a30d4a331d8b41c6dbd7a38f98696518ffd9aefde34d204c2a60b78b20050c  hex-helper/gpu-build.sh
84d897f30d46bed00faa7eed8ca6cf711778abacce4b74dc9ad44f75acd4cb2e  hex-helper/install.sh
1af9c38bed889fb431bf1dd591c51bb3d202242d165dff5302c7d7f385580f7a  hex-helper/macos/Info.plist
ee16ea4604c955a7fc31ddba908053e4e3e2b61c84b56f8a255a7ba6c42c6b3c  hex-helper/src/accelerator.rs
65b550ff1798ed2b56573f651bea5162a453c929ac09fda1c456eb2cf7453867  hex-helper/src/accounts.rs
34d76205483caf00d1014acc7c67e18fe9ca8cc654de38344c0cc7805e86c95f  hex-helper/src/audio.rs
ca82fe5e0b7c030f38214efdd75b27cc9a8f96b4bad01953bd588db804f40da4  hex-helper/src/browser.rs
f20b56c3ff914cff419ed8296a5f192cbcd5c76a065ea908a661697aafcbb03b  hex-helper/src/browser_link.rs
5c28df0040640c663ac0ccd041fc5d91b8f3736c545ed19a7139c3a42aeff335  hex-helper/src/common.rs
09910435a50091857e6190bacdcbcd2e21300bbde87df286472f37b0b18f409a  hex-helper/src/desktop.rs
e7692af20a179764a9383b9c13f21f62673e6c18e502f668ac22924d8f77c3f4  hex-helper/src/documents.rs
82845a22df9f5f13031baab1a05714697ef2c9128be88fc1aaedffd13c794a6f  hex-helper/src/download_neural.py
07c14000dbb519da8490cefa1a22c8328128e186f997aa7560a0a95114e83ed0  hex-helper/src/layout.rs
5ae2946e977e5381565eb6ab809f51ca8c95d7f359995833527895d082f288c3  hex-helper/src/main.rs
5584326a87165d2c3e15724ed61bbf8c5ac61554a61ee4483efad8486910556d  hex-helper/src/market.rs
3f818f2e95fe64f42b63b4a2a98c9eb5ca517e22975d12633298f3f04015e66b  hex-helper/src/mcp.rs
e2dd99dbf2772eb21ab79781011663726c2202c35cfb64a67ccb6467c8bbc171  hex-helper/src/media.rs
5ef528ea4ee6a4c035425b4c1b696c1ddf33d4f499bd3e799321eda40c823ba5  hex-helper/src/memory.rs
73bc6d2e1de7df7fdd3fd362ad0837a05b034248448cbd988a2390ab64090e33  hex-helper/src/monitor.rs
e8dfcaaff9e333cc72dc226918d7d7b3972dea88d94cdc308add3311f88b18fc  hex-helper/src/native_window.rs
dc79eefa514acb19ebcc5f60fb54508a57f17329cbdee2f33f92c1783550e27e  hex-helper/src/neural.py
5e92f40166462ebfbba9a8a0ac67cdb5cf2440ce41141a9881db708cc5b76824  hex-helper/src/neural.rs
96745e35dc47c8471feef02dcf5738b4c9f10a7afb0cd5e20d3d2fae05740851  hex-helper/src/pair_archive.rs
ad290aab39171922aceb08716a9ee9d61418ef92a6e2643daed89f7534a2ec99  hex-helper/src/portable.rs
eb33d047262b5fbcedc104e05aef24e031762717ecc4fb34e5831f1b154c5874  hex-helper/src/portable_audio.rs
b7944eb25d33b49bb37dc1155b86fa80c9243f3b7470458e97ef67c73b84bcc6  hex-helper/src/providers.rs
1cb5f049c361bd831a12d28fc9c2526b11dbd16d68f14f7590d96526d445e9b6  hex-helper/src/registration.rs
0b7045363f50588aeac925985ed288eba9d12889bdb71683e588cb19ecbd1e89  hex-helper/src/runtime.rs
bf642ed5f15eef61560d8f6e3fcec9015b6a6568d0c24b2e134b261077d7f5e5  hex-helper/src/schema.sql
33c5fdd43f2f4d78c3e45043f9201972f0294e3887eed92dd52ae32fc14b02a5  hex-helper/src/server.rs
30ca3670516040d1f74cf57d7fb0027269ab4e0db6d9513979c2f8b41d117c78  hex-helper/src/store.rs
20aa5d462a52c683a2d4ddf0b8943c9c8f39891fd01cf29f5bb7faf5e771cdee  hex-helper/src/studio.rs
b5ade3ed90c449a52fdf0d367a89bc5c6e47400722fdc21adc70abd3afbaa960  hex-helper/src/subtitles.rs
057f571af6ae180a02df2193e1bd65a3125918aa88353947547625faaab31ff2  hex-helper/src/translate.py
a2a983ec53f50029c29f140e7009148534164720b362089c5e3c2a154c9b36a7  hex-helper/tests/appearance_qa.py
b7e799696b111325b4911aae01e508b2189cc9792a73d6178c8a89a68ed858c4  hex-helper/tests/audio_clock.test.cjs
d50f015daf0e91671afa9ace86f408594500761b45e357c244f93239dcd4fdcb  hex-helper/tests/browser_link.test.cjs
3806e442a972e75bdea0a1c58c88c507327932cf45f8ff48afc7556bf88e8223  hex-helper/tests/browser_qa.py
752f355a0509f086c0e187df8fce0fad3b46ab19a19a584bb3034e4ecf04c57d  hex-helper/tests/language_timing.test.cjs
8a4da2a3d603f9597805936efea7f22662e828cd28c73206cbaeebbae9ad682d  hex-helper/tests/monitor_qa.py
97cbc723ebf4c094dff8ad65d313c81fe57a6e5e9002eb80b9de07e03f2848ba  hex-helper/tests/playback_qa.py
74e834b8fd1663d729495248feb4c36a5900933becb82e3059d51ff8d7f5ae09  hex-helper/tests/stop_bridge.test.cjs
9a33d7b825fc8f3120193876b7d193d8317c1b2d202ac53059759ada186591ef  hex-helper/tests/test_caption_stop.py
8a56630ab894f4ffa71a8ea6bcf512bea1add20d5cead46f74a9ad2b7d2d8c72  hex-helper/tests/test_helper.py
0f1fff6708328bdb350ec15237fb6892d2dbba025150ebb4cee80b8fe92f5afb  hex-helper/tests/ui.test.cjs
59d75d119dd3d8dbf8b3529ac1d6eff3f9c02a9ec50cc6590496126c52b3f3da  hex-helper/toolchain.sh
faa76e6bf923b9f869819b249476575a8499be0dc13e48e91a2d143de75a8bdb  hex-helper/ui/app.js
a59d72258ef56008bb976f5953af51827388933602bd8c7310f1c76ed315405c  hex-helper/ui/create.css
4ede13d565f56f881c77c8af5d539ed2fbacbd208e499a29c204f2f963700a6b  hex-helper/ui/create.js
8b96307779be05b2dd67ea421d66bc15981cedf7f8b73c94542b6ee35e903106  hex-helper/ui/icon-256.png.b64
f88d7d9d9be92cccaca33f92935af70533ef956b14934d2a70399be0ab99b126  hex-helper/ui/icon-512.png.b64
7bb5eff5c5c2706fbb92d3ecd5ebcb501401a081cbbca53045d5cd4b99ca92c5  hex-helper/ui/icon.svg
e38ae05b562520f9a271207b8147d6cee3896c4078fa7f5c8e09ad5141bb309e  hex-helper/ui/index.html
a446538050ea56ffb9d03446f3252c9e4efd9fc658407c8359f58840ef34f198  hex-helper/ui/lesson.html
5c30dcd8ef10b1be96c69cea527d433ad3eb2daca4f7258557fb08e23b337c0b  hex-helper/ui/market.js
c68fba22ad6f1cb248ea2a5e7fe4b698293fffb91b63e17eb7232538d576063d  hex-helper/ui/studio.js
3047ccb320087c2d9cef0f9c2da9b1a48adad3fa6405cb120837391384340d9f  hex-helper/ui/style.css
5f5f613a7035a25325fd0c0b650e276b81e0d371b5de35c01e4ce3ba88a4e58b  hex-helper/ui/workspace.js
8d5f70294377afc9a7d0a2ae6a4d5ea7ce5ae7854e36e157962aa458b2180b9d  hex-helper/whisper-framework.c
SUMS
 paths=()
 while read -r hash file; do
   [[ $hash =~ ^[0-9a-f]{64}$ && $file =~ ^(LICENSE|hex-helper/[A-Za-z0-9./_-]+)$ && $file != *..* ]] || { echo "Invalid file manifest." >&2; exit 1; }
   paths+=("$file")
 done < checksums
 [[ ${#paths[@]} -eq 84 ]] || { echo 'Incomplete file manifest.' >&2; exit 1; }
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
 echo "Installing Hex Helper 0.10.2 in the current user account."
 bash hex-helper/install.sh
)
