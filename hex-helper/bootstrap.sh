#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Only install the individually verified Rust sources in this manifest.
(
 set -euo pipefail
 umask 077
 revision=fb3b361c108572b141a42f74e0ddae4bb6b3e3a6
 manifest_sha=7f1faa32de6aed9d042ae03898978f81d44e6549f035a779101889f817f89c79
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
07ad7f4dff65c8d00e3f3b91055a24e07db93ac54c0c9266c1579aab926bf8a0  hex-helper/Cargo.lock
87902b9a11f88c6aee14ade63c17f6aceea0ec5e85fc63eaffb6ae53c20553d9  hex-helper/Cargo.toml
df24d65cd5882df23f32836431d52ec9619d3fc2be85031b697232cb60466593  hex-helper/INSTALL.md
d4fa2e2bcc92220acba957757abec66940d584d84cdb2f342a9540d16718408e  hex-helper/PORTABLE.md
b450702b8e356d3711a09dc0b3270111509e4265c36a17022ee28cc5c61d2bae  hex-helper/README.md
b5d65a59060e68c4ff940e1eddfa6f94b2d68fdf58ed7f4dd57721c997e35e9d  hex-helper/WHISPER-LICENSE
e5682391b820bfcb740423cf7edcbefcc4e7981ba97b4b0f3a5341f7b597fb27  hex-helper/build-portable.ps1
e62fa950349e4a959456c8f77fba1f85c0220c7092f166471e79ef1b0eeaff4c  hex-helper/build-portable.sh
3f22afd1e12a904bcf36aeff8735cb4bc24bb0aa42e1db25f029b24874530ca3  hex-helper/build-speech.sh
5ffec7f848528d6e88d1c44d055120bbe21a070b7959af8eca2b7c56f3cb7e6c  hex-helper/build.rs
71915253b171d8bd3103816c39617d9c753dd654debd01a0e77d8ed019ddd15b  hex-helper/extension/appearance.css
dd902ddd21206b8d5dace10b307b87703a750f6cd188782ff8caca20a6be77b4  hex-helper/extension/appearance.js
d654507f538cffdc493048e78898ef51b6a97254fd0382051f75c6bcd2073f69  hex-helper/extension/brave.json
6f7ad6f2263619e03b5da6a1b3c084958450b5b0dba5a00d7985e114194b0f7b  hex-helper/extension/bridge.js
ed03dbdff0c5ce2243d6c8ee6bcf1be05ed02d22fd4d15ad43e5cc8b2bf22962  hex-helper/extension/firefox.json
7758d3a441c2b4ed0936410ca0ce565212c519c5a0d68d3951af688ec6f910ce  hex-helper/extension/popup.html
8f62468f6e55cc7b479bdaa349f1b57810106e498c4dfd83b62f3bdae893c5c6  hex-helper/extension/popup.js
ab12296a5dc5f8c9e95bf9051c63440c56e548864ca883c717cb6cfae1c1abd6  hex-helper/extension/transport.js
bf0c44215e950f63abcece07eab9cafb84c6932837a7829dba552eaf8f21fb53  hex-helper/extension/video.js
0d6f687b2e8275cf05815a76871da92b2f11479ef5dc24e5d5d8c0dbbeb99c71  hex-helper/flatpak/build.sh
3eb08c401827d7c9a4c9406842bba8cb8c019e3bb0a105ba58da4818ec91d517  hex-helper/flatpak/io.github.Tihulu.HexHelper.desktop
a1ca3ff7e3125587c8bcf3939ea23e541dbaa463187e06bf622a354731f297b6  hex-helper/flatpak/io.github.Tihulu.HexHelper.json
ad89d2e369441a120a924673c15784cd9137a7f8e43f6b53aad4996884eaf168  hex-helper/flatpak/io.github.Tihulu.HexHelper.metainfo.xml
f5a30d4a331d8b41c6dbd7a38f98696518ffd9aefde34d204c2a60b78b20050c  hex-helper/gpu-build.sh
c6ae9e0a2304cf403c0a55dd9acb40197f173f6ec8c984ccdb3b8b0a551308d9  hex-helper/install.sh
8a71828547917535691648e46ba573ed349f338cfb5fa599c342425a06eb1f77  hex-helper/macos/Info.plist
ee16ea4604c955a7fc31ddba908053e4e3e2b61c84b56f8a255a7ba6c42c6b3c  hex-helper/src/accelerator.rs
e51273981630a99b7c9efb608cf34fcc9ecf42f3767e9c1340146e9ecac4ecb5  hex-helper/src/accounts.rs
a61ccd04cdadc379d622bb14904878de29947d0180c8be651a472dc1989e7210  hex-helper/src/audio.rs
ca82fe5e0b7c030f38214efdd75b27cc9a8f96b4bad01953bd588db804f40da4  hex-helper/src/browser.rs
f20b56c3ff914cff419ed8296a5f192cbcd5c76a065ea908a661697aafcbb03b  hex-helper/src/browser_link.rs
78d6b5c3a0cb366c2365c9793b553546f8a54d8d5c8bec7f233cd1468aa5c35e  hex-helper/src/catalog.rs
5dea654153422ddbf397b4683838fb26fab5e1a0550ffa41d59da659df1329e4  hex-helper/src/common.rs
25438d007ea9d8eeee57ba7bf0769e8a99a9439a17b3a23f4896787508540006  hex-helper/src/deck.rs
085dff6cd64d543554cbb665865dbc88152beee2b533443166a646a05a16b485  hex-helper/src/design.rs
09910435a50091857e6190bacdcbcd2e21300bbde87df286472f37b0b18f409a  hex-helper/src/desktop.rs
c5a4f208870c961ff1c267c85f0ffa4ec05e28d77d2f59489ecc70f952f7de42  hex-helper/src/documents.rs
82845a22df9f5f13031baab1a05714697ef2c9128be88fc1aaedffd13c794a6f  hex-helper/src/download_neural.py
36e50de353b7ffa29a3de5b5b4efa679a7b74bbcd1e942b2e44b8976e3962484  hex-helper/src/faster.py
e268f3838f050775b3aba45a7a4da891dd0a954575a4939061a7e567a07c49cb  hex-helper/src/illustrations.rs
cad803d03c33b92ac6af8bb9dc7203f01740a069587495bedbef6dab77cf3774  hex-helper/src/lan.rs
07c14000dbb519da8490cefa1a22c8328128e186f997aa7560a0a95114e83ed0  hex-helper/src/layout.rs
56b74d5c85e4395292e2a4ec8858a23ac619f92c3a513b166f4c7c564a1e181a  hex-helper/src/main.rs
31e5b1fe72efd18982b34cacd7ba02c335e910c765aacb1089052379df770de9  hex-helper/src/market.rs
1922faec3cacb8a126535bff56f0ae00b24feaa84320866190d75c6c340a91be  hex-helper/src/mcp.rs
353cbbf2cca2dc4bfba4a22fe40c196ef771693ae00391a212f6cfbde511c841  hex-helper/src/media.rs
2bf9fb65de1f3bc43e1feeb1f97235dba90c155a717bda6563136da1c8ae72e3  hex-helper/src/meeting.rs
67ed2e77ad2c29048d8493d4110181a66bf30e743b2f7690bc2ce444cfa06d40  hex-helper/src/memory.rs
73bc6d2e1de7df7fdd3fd362ad0837a05b034248448cbd988a2390ab64090e33  hex-helper/src/monitor.rs
e8dfcaaff9e333cc72dc226918d7d7b3972dea88d94cdc308add3311f88b18fc  hex-helper/src/native_window.rs
606766f1fbcdeabc58def8a21a2a8416858db5e3d664707dd522d2dd4fc86661  hex-helper/src/neural.py
db861ad5f9977a384599f4473637e5140018ef53a64377cb1f49f42ee4c8d500  hex-helper/src/neural.rs
96745e35dc47c8471feef02dcf5738b4c9f10a7afb0cd5e20d3d2fae05740851  hex-helper/src/pair_archive.rs
8c96a1b27e23fe97a42164c414c535beef1c478927468864c545a7512c2d6f02  hex-helper/src/picture_search.rs
ad290aab39171922aceb08716a9ee9d61418ef92a6e2643daed89f7534a2ec99  hex-helper/src/portable.rs
eb33d047262b5fbcedc104e05aef24e031762717ecc4fb34e5831f1b154c5874  hex-helper/src/portable_audio.rs
8b02d5d17bfb0e7bce8f73fb0031678eaf218ac6516158080c29aa61e3efe2a2  hex-helper/src/ppt_import.rs
ae4b68d981f398b415d8b0f0f13c7d196404850f3ec24bc1058452bb48a84895  hex-helper/src/providers.rs
1cb5f049c361bd831a12d28fc9c2526b11dbd16d68f14f7590d96526d445e9b6  hex-helper/src/registration.rs
6b3ee46faa4fb0d43917421a9c43203cdb2af420b86942bcc2749c4ba693aa96  hex-helper/src/runtime.rs
4aeda56d519b8d2015ab27233669664c196d091c1edeadf617a7c395b10b2b4e  hex-helper/src/schema.sql
2783fbe4e3f305dd65e8c4652c437a1cf2226c7a0995d41d3f811f8a4c92535e  hex-helper/src/server.rs
5c05594895468fba89c62d5bb15d8cd1600ccc2b567c3d35eef7f181772bddf8  hex-helper/src/store.rs
b6c94dfedcdf838a8da97e0f572832f4c91a8e8c361237ed35bd9c14ad4bf10a  hex-helper/src/studio.rs
64249655234e9339e24e90c49a86593ebf364fefddd96236423cf8b451e9422e  hex-helper/src/subtitles.rs
b10bac478373520ed35a1048d2a992b7c37852418c29c3284df26c37914ff2ee  hex-helper/src/translate.py
b0ea19ed14a50d7bd1647e13aa9640264bfaeee8b6a1cb385fd3b987be788fb7  hex-helper/src/web_sources.rs
300567da842fe23c0b933945f5a70fe493519fb09bbec3c6f6b8b666ba7d67eb  hex-helper/tests/appearance_qa.py
b7e799696b111325b4911aae01e508b2189cc9792a73d6178c8a89a68ed858c4  hex-helper/tests/audio_clock.test.cjs
d50f015daf0e91671afa9ace86f408594500761b45e357c244f93239dcd4fdcb  hex-helper/tests/browser_link.test.cjs
3806e442a972e75bdea0a1c58c88c507327932cf45f8ff48afc7556bf88e8223  hex-helper/tests/browser_qa.py
b240d77c747a8b1fabad4838a8d7adc04d21d0593aecdb4c749204af1ce89a4e  hex-helper/tests/lan_qa.py
42b3e0fae2391026fd4773cf4178fb8ca2b1564681b26ebf6fcefe08459c39f0  hex-helper/tests/language_timing.test.cjs
c054ef81c7c2f7b0111870694562775fa737787a9a054e5c96c9fa273a4a2b53  hex-helper/tests/market_device_qa.py
8a4da2a3d603f9597805936efea7f22662e828cd28c73206cbaeebbae9ad682d  hex-helper/tests/monitor_qa.py
97cbc723ebf4c094dff8ad65d313c81fe57a6e5e9002eb80b9de07e03f2848ba  hex-helper/tests/playback_qa.py
1c67f72091b8f2f3d4e14e71b0926a40d7f0e57ab9ff0ad6cd69ad7ad90621b0  hex-helper/tests/popup_devices.test.cjs
69093cee773736adcd3bba4b9087af70ae0216ab59e7ab29584ce5fd6ff0d36d  hex-helper/tests/project.test.cjs
5924a8e4074b1fec95f423a1f92485b313c710b2d42805db741ed4d54c4ee8eb  hex-helper/tests/review_qa.py
74e834b8fd1663d729495248feb4c36a5900933becb82e3059d51ff8d7f5ae09  hex-helper/tests/stop_bridge.test.cjs
87dac8dcd7b7a39d6fdd83180497d5a623c05c415ff4c12a68d028e473b16b97  hex-helper/tests/studio_regression_qa.py
eebab03510c18d80070b3f8156a0e4d12f1c102ac7175823f4a5d1c4e71475b6  hex-helper/tests/test_caption_stop.py
1ee48056eeb32331946f1b95b7c59acf65cb6fe7076debdd71b3f2472539ab3e  hex-helper/tests/test_helper.py
af658ef44a416304aa883b845a5fc19aaba7205e0c8be04fdaec77bb68025882  hex-helper/tests/test_translation_runtime.py
985883e8cab6533241dd52bc7d03e568023a616ab7de0ccf5904287fe17d5b03  hex-helper/tests/ui.test.cjs
59d75d119dd3d8dbf8b3529ac1d6eff3f9c02a9ec50cc6590496126c52b3f3da  hex-helper/toolchain.sh
ad5b1357cc29565a2f815b109722fc48f089bce2d010b078796abc31917a825b  hex-helper/ui/app.js
27af66b2fae0834c0f53664edab22282b5c50a182207e0d41b73d4704940a204  hex-helper/ui/catalog.css
faa2f48f5692ab9a0bc585a8e268d16e3af119b0b10e562cf02fdbb267e868f4  hex-helper/ui/catalog.js
3361e8265320ef3f550841dd6bea9f306f54def58e2646fa88769289b725ade1  hex-helper/ui/connections.css
de6ed7d91cf6d527a72e2ade51620b4da138641028f8dfb6f619f8dd5dd12df6  hex-helper/ui/create.css
9c35680e6c8467e093c8b51239c01db8d86c0c4cb5fe90a6b42b1d78e94e60ec  hex-helper/ui/create.js
8b96307779be05b2dd67ea421d66bc15981cedf7f8b73c94542b6ee35e903106  hex-helper/ui/icon-256.png.b64
f88d7d9d9be92cccaca33f92935af70533ef956b14934d2a70399be0ab99b126  hex-helper/ui/icon-512.png.b64
7bb5eff5c5c2706fbb92d3ecd5ebcb501401a081cbbca53045d5cd4b99ca92c5  hex-helper/ui/icon.svg
15f844f33b213e5872bda0588b25c9a2d6a070ac08a92144f65e5a27cf517f23  hex-helper/ui/index.html
db2b732d210d8e9bd8570aaf42e00d77eca7d352644c63c70cd7b6a49a182d8f  hex-helper/ui/lan.html
ce3e6385d54b4d13346230b37a3a4cca743067f8fada505d3d0f9d493b7dc17a  hex-helper/ui/lesson.html
6143ccb8d2cdc70efb4b7ba3f072d526c594c9c2752bcdc3d706008c5c9904b4  hex-helper/ui/market.js
ca0d05e22f10113ceba0625fc1c211e43109b8cb84f303249fdb3a9ba6136213  hex-helper/ui/meeting.js
3f023dbf053062bb4e2d390fadc6cd87e1df2af3c55c7f99bb669ae7be50f577  hex-helper/ui/photos.js
f001e37bef5df1d60426d53c71868f6446d574b65a502e8f76801274d85fa8b0  hex-helper/ui/ppt-import.js
b406e5bba2ca4ba658c86f872cc61e9dcbe35e1d770f7328702c7bbfc94698ec  hex-helper/ui/project.js
41bd38077ba05f96ae127f400f0567c00ff65ddb41ca9083b2d2a959b3a9523d  hex-helper/ui/review.js
d819895e7a836b46c10709c703babfd160f133b9837e19f6ddb0894c5680baea  hex-helper/ui/studio.js
560083f28057caf734dadd77e71a561021476e2e9479c2a53e4a53b683344059  hex-helper/ui/style.css
cad9c619c08488faf2d6c5b4e7c7295dd29fba9f3fb5bcee4b5a7272c6a291c7  hex-helper/ui/visual-example.js
e2d407064bce3a8b4a7f547ae7c8d730f68cdb0efecc749b05b00997b2f0ccbf  hex-helper/ui/visual.css
be67b50b0f83296408a29ae9b948373cb112854d1da647829325cf0fd19af6ec  hex-helper/ui/visual.js
35358837f06d7d51445429b07c41d72afacd25848c32ac11292554b18846d397  hex-helper/ui/workspace.js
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
 echo "Installing Hex Helper 0.12.5 in the current user account."
 bash hex-helper/install.sh
)
