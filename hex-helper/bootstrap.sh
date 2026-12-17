#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Only install the individually verified Rust sources in this manifest.
(
 set -euo pipefail
 umask 077
 revision=43cf0cec9f67b90db80a623651c0c00962ce7162
 manifest_sha=f79bd46b33458564f76d76d69f55dfbbf70b1568c20763ae8340fd26c8241d3b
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
19a301d7ca7c3d17efab05448978dbdff03e9bf7d627f56ed3802d5ff2629bbb  hex-helper/Cargo.lock
52451f20b0cffa1c237f61089642a731e59de58afa4f63d399955c6b2d5f8fbc  hex-helper/Cargo.toml
9d974001d1aa0b9b6c8811e38cd460647ec96199d5a52698596db3b66cab6f79  hex-helper/INSTALL.md
8fc75012667794dd24d6ce76a74cf57803ee01075552e4ead8aba0984fe2c980  hex-helper/PORTABLE.md
32a57ba80735ba901e5da73b5f8e11c298d8edef99d2a252bb01bb16f7ce9c25  hex-helper/README.md
b5d65a59060e68c4ff940e1eddfa6f94b2d68fdf58ed7f4dd57721c997e35e9d  hex-helper/WHISPER-LICENSE
e5682391b820bfcb740423cf7edcbefcc4e7981ba97b4b0f3a5341f7b597fb27  hex-helper/build-portable.ps1
e62fa950349e4a959456c8f77fba1f85c0220c7092f166471e79ef1b0eeaff4c  hex-helper/build-portable.sh
3f22afd1e12a904bcf36aeff8735cb4bc24bb0aa42e1db25f029b24874530ca3  hex-helper/build-speech.sh
5ffec7f848528d6e88d1c44d055120bbe21a070b7959af8eca2b7c56f3cb7e6c  hex-helper/build.rs
71915253b171d8bd3103816c39617d9c753dd654debd01a0e77d8ed019ddd15b  hex-helper/extension/appearance.css
dd902ddd21206b8d5dace10b307b87703a750f6cd188782ff8caca20a6be77b4  hex-helper/extension/appearance.js
965350e6376d0516627e1fa25fc68c417a709cafa6129cf0c44a752ec4142699  hex-helper/extension/brave.json
6f7ad6f2263619e03b5da6a1b3c084958450b5b0dba5a00d7985e114194b0f7b  hex-helper/extension/bridge.js
ea3d64ac1ea85a69d4b7da71d8905ed2fbfb45a689fe0e6a581e045d757484da  hex-helper/extension/firefox.json
3f7cbe241ff86638084799c31c6b12fee82834eb0285f39d0737f7f271ed0a46  hex-helper/extension/popup.html
eb528852437a67caf7cdc358bb8f8073a8abeb99894097203300265625b7417c  hex-helper/extension/popup.js
ab12296a5dc5f8c9e95bf9051c63440c56e548864ca883c717cb6cfae1c1abd6  hex-helper/extension/transport.js
6fbdea5c8930aad49c8ce56bb334fb1dd63c30d79aba02fda61972e923d18671  hex-helper/extension/video.js
0d6f687b2e8275cf05815a76871da92b2f11479ef5dc24e5d5d8c0dbbeb99c71  hex-helper/flatpak/build.sh
3eb08c401827d7c9a4c9406842bba8cb8c019e3bb0a105ba58da4818ec91d517  hex-helper/flatpak/io.github.Tihulu.HexHelper.desktop
a1ca3ff7e3125587c8bcf3939ea23e541dbaa463187e06bf622a354731f297b6  hex-helper/flatpak/io.github.Tihulu.HexHelper.json
96cb46bde494fe980b4fd158d23f46bf537f742ebf419e489f05810d066e74bf  hex-helper/flatpak/io.github.Tihulu.HexHelper.metainfo.xml
f5a30d4a331d8b41c6dbd7a38f98696518ffd9aefde34d204c2a60b78b20050c  hex-helper/gpu-build.sh
566622fedebccc139bd9dce73f3e71d92d7d923de85184f44755ea67551b9c2a  hex-helper/install.sh
f774331a09057280411c2c23d244e4ba2b2e1989fe2edd15570a631288167f96  hex-helper/macos/Info.plist
ee16ea4604c955a7fc31ddba908053e4e3e2b61c84b56f8a255a7ba6c42c6b3c  hex-helper/src/accelerator.rs
65b550ff1798ed2b56573f651bea5162a453c929ac09fda1c456eb2cf7453867  hex-helper/src/accounts.rs
a61ccd04cdadc379d622bb14904878de29947d0180c8be651a472dc1989e7210  hex-helper/src/audio.rs
ca82fe5e0b7c030f38214efdd75b27cc9a8f96b4bad01953bd588db804f40da4  hex-helper/src/browser.rs
f20b56c3ff914cff419ed8296a5f192cbcd5c76a065ea908a661697aafcbb03b  hex-helper/src/browser_link.rs
5c28df0040640c663ac0ccd041fc5d91b8f3736c545ed19a7139c3a42aeff335  hex-helper/src/common.rs
09910435a50091857e6190bacdcbcd2e21300bbde87df286472f37b0b18f409a  hex-helper/src/desktop.rs
015157644b9e0e106ed01b1f161b7eb6a86389fb4269154793e52a604ab4d87e  hex-helper/src/documents.rs
82845a22df9f5f13031baab1a05714697ef2c9128be88fc1aaedffd13c794a6f  hex-helper/src/download_neural.py
36e50de353b7ffa29a3de5b5b4efa679a7b74bbcd1e942b2e44b8976e3962484  hex-helper/src/faster.py
94111786842a88699891cfe6676fcba37247cf0bd219070c2b74d01adb829bb9  hex-helper/src/illustrations.rs
07c14000dbb519da8490cefa1a22c8328128e186f997aa7560a0a95114e83ed0  hex-helper/src/layout.rs
787a371f4468bd3d08df8ab1e5a3870ea12cb93b9b7bf3b4ac6ae19193cd6da0  hex-helper/src/main.rs
ca0494ae44bde6a40d2b41444764c7146ad790f81e36f3f315f9b1293bb024f9  hex-helper/src/market.rs
3f818f2e95fe64f42b63b4a2a98c9eb5ca517e22975d12633298f3f04015e66b  hex-helper/src/mcp.rs
7abb9863b712075e25865d2c305c128c589fbf16a9d4b9dd7e7cb4c3163d9e86  hex-helper/src/media.rs
2bf9fb65de1f3bc43e1feeb1f97235dba90c155a717bda6563136da1c8ae72e3  hex-helper/src/meeting.rs
67ed2e77ad2c29048d8493d4110181a66bf30e743b2f7690bc2ce444cfa06d40  hex-helper/src/memory.rs
73bc6d2e1de7df7fdd3fd362ad0837a05b034248448cbd988a2390ab64090e33  hex-helper/src/monitor.rs
e8dfcaaff9e333cc72dc226918d7d7b3972dea88d94cdc308add3311f88b18fc  hex-helper/src/native_window.rs
dc79eefa514acb19ebcc5f60fb54508a57f17329cbdee2f33f92c1783550e27e  hex-helper/src/neural.py
c7762efb49db73dc2195610ed6c880ee71c6ba5aff0ec2bf37ff2a4237f30c1e  hex-helper/src/neural.rs
96745e35dc47c8471feef02dcf5738b4c9f10a7afb0cd5e20d3d2fae05740851  hex-helper/src/pair_archive.rs
ad290aab39171922aceb08716a9ee9d61418ef92a6e2643daed89f7534a2ec99  hex-helper/src/portable.rs
eb33d047262b5fbcedc104e05aef24e031762717ecc4fb34e5831f1b154c5874  hex-helper/src/portable_audio.rs
b6168dc37c6198f6faa3d6e57bac6bf7c9f27f7cafd39faa378738b6ffebb2bb  hex-helper/src/providers.rs
1cb5f049c361bd831a12d28fc9c2526b11dbd16d68f14f7590d96526d445e9b6  hex-helper/src/registration.rs
4388166d4a84159ad0a1d6a75045f2a797ae1e7f6de4e7433d281dbb394fb87b  hex-helper/src/runtime.rs
4aeda56d519b8d2015ab27233669664c196d091c1edeadf617a7c395b10b2b4e  hex-helper/src/schema.sql
8371dcef2696da44bc6886bc901cd70b71e9deac5a42e13752b3414aac852e3a  hex-helper/src/server.rs
f6b105f5c7aa4f194c2fdf7c9c001831d742ecb54b39071b860ab16de283cc82  hex-helper/src/store.rs
5b0c7f40a7ebbd0f27b98579fc33b7236a3ffa769578c11b6c55e2eb3120925c  hex-helper/src/studio.rs
594bc93afd6e9ca5b89d6349f6a130d0e60cf165cdaccb1634928b39eb234d8a  hex-helper/src/subtitles.rs
057f571af6ae180a02df2193e1bd65a3125918aa88353947547625faaab31ff2  hex-helper/src/translate.py
15db07ad1695629445f2dc2e968137da26ce3323a242013b4b19df834aa9ca12  hex-helper/tests/appearance_qa.py
b7e799696b111325b4911aae01e508b2189cc9792a73d6178c8a89a68ed858c4  hex-helper/tests/audio_clock.test.cjs
d50f015daf0e91671afa9ace86f408594500761b45e357c244f93239dcd4fdcb  hex-helper/tests/browser_link.test.cjs
3806e442a972e75bdea0a1c58c88c507327932cf45f8ff48afc7556bf88e8223  hex-helper/tests/browser_qa.py
752f355a0509f086c0e187df8fce0fad3b46ab19a19a584bb3034e4ecf04c57d  hex-helper/tests/language_timing.test.cjs
8a4da2a3d603f9597805936efea7f22662e828cd28c73206cbaeebbae9ad682d  hex-helper/tests/monitor_qa.py
97cbc723ebf4c094dff8ad65d313c81fe57a6e5e9002eb80b9de07e03f2848ba  hex-helper/tests/playback_qa.py
74e834b8fd1663d729495248feb4c36a5900933becb82e3059d51ff8d7f5ae09  hex-helper/tests/stop_bridge.test.cjs
9a33d7b825fc8f3120193876b7d193d8317c1b2d202ac53059759ada186591ef  hex-helper/tests/test_caption_stop.py
b87f6fe883c9c326d7df0749dd03f6f2481d524b407d71193c47bb3ed22de69b  hex-helper/tests/test_helper.py
a64cb3ee09d2d5671080ca344dfaba85d43ffa3264c11ba10e57ffc04f59c7af  hex-helper/tests/ui.test.cjs
59d75d119dd3d8dbf8b3529ac1d6eff3f9c02a9ec50cc6590496126c52b3f3da  hex-helper/toolchain.sh
5e7de78d5847ce6036b8174cfed9e42bb3a67e83803e0d386e5457abd4fb3247  hex-helper/ui/app.js
f0bd285197f593c35a512464e60c0003d2a9374cb04ee073f5edad388fcf2458  hex-helper/ui/create.css
50a41c409cd48b3f5aad20134283c910971ba2fb69493e3a847243ee7188d8da  hex-helper/ui/create.js
8b96307779be05b2dd67ea421d66bc15981cedf7f8b73c94542b6ee35e903106  hex-helper/ui/icon-256.png.b64
f88d7d9d9be92cccaca33f92935af70533ef956b14934d2a70399be0ab99b126  hex-helper/ui/icon-512.png.b64
7bb5eff5c5c2706fbb92d3ecd5ebcb501401a081cbbca53045d5cd4b99ca92c5  hex-helper/ui/icon.svg
d58fe44e723f2846abf2f25e799fa2054f051e0c730f2dbfc684c1bc5d4815f7  hex-helper/ui/index.html
abc44f1be2cf621cde8eb799ef04719a7992caacf0b630502478834d9a2a8d21  hex-helper/ui/lesson.html
4c75746b8371a5e2c0a4840c78d66defca49c256ed3b2e98ef427994bb5b75a7  hex-helper/ui/market.js
ca0d05e22f10113ceba0625fc1c211e43109b8cb84f303249fdb3a9ba6136213  hex-helper/ui/meeting.js
aae3ca7f41d09af08ac7709d9b1cd8d4c19abfd138bde35c18c01bb7ea86624a  hex-helper/ui/photos.js
d819895e7a836b46c10709c703babfd160f133b9837e19f6ddb0894c5680baea  hex-helper/ui/studio.js
58a4811b9a07be96d6dda9b0a3416fecd3086e8ecf842c0ca10b37b1c02d9027  hex-helper/ui/style.css
fef95bf1d982093c4d549541f3a500e20e4b796256c34030671154e654469012  hex-helper/ui/visual-example.js
585fb7aa743c9f94cb9580c78492c99e0a6af45c2c18ea8b190ba58dc60324ad  hex-helper/ui/visual.css
d1be184a241e93bfcbb453023f54b4ea4b4df3375163eff43b1cd0bcf82bca2b  hex-helper/ui/visual.js
89396612d3b6b4552fcc365c3f729a57ae8bdbc522706f14a52da89e3bf4a90f  hex-helper/ui/workspace.js
8d5f70294377afc9a7d0a2ae6a4d5ea7ce5ae7854e36e157962aa458b2180b9d  hex-helper/whisper-framework.c
SUMS
 paths=()
 while read -r hash file; do
   [[ $hash =~ ^[0-9a-f]{64}$ && $file =~ ^(LICENSE|hex-helper/[A-Za-z0-9./_-]+)$ && $file != *..* ]] || { echo "Invalid file manifest." >&2; exit 1; }
   paths+=("$file")
 done < checksums
 # Verify the exact manifest, not an outdated fixed file count.
 printf '%s  checksums\n' "$manifest_sha" | sha256sum --check --strict --quiet - || { echo 'Incomplete or invalid file manifest.' >&2; exit 1; }
 [[ ${#paths[@]} -gt 0 ]] || { echo 'Empty file manifest.' >&2; exit 1; }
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
 echo "Installing Hex Helper 0.11.7 in the current user account."
 bash hex-helper/install.sh
)
