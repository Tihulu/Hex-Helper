#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Only install the individually verified Rust sources in this manifest.
(
 set -euo pipefail
 umask 077
 revision=ff89a7a4c40630d095c90842e6cc302202b7fc5e
 manifest_sha=3216d115895bde08e9cd8fa8ca6f5a48f342a5e2363b650ad4c67230db711232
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
21c64f1efd9f11cd9cd82b8b3b7ef6ffe2922c48a64b191badce69b4d234a6e1  hex-helper/Cargo.lock
95cbf178c447089b6b14005a4f63a7e59ebd81e1e224b38a6fd3a841384ce1e6  hex-helper/Cargo.toml
e570c447a35245e18b799a68f61d013e7c15d5c426a131da22129fada0e56665  hex-helper/INSTALL.md
ced0d5a14902013b25cc416c7e9137f7a4fd84672b10cc713483a7ca56a20877  hex-helper/PORTABLE.md
a80ad77f0060a6d94dc3c42c8b52832e28a537eced44eabce5457bd430a10fc5  hex-helper/README.md
b5d65a59060e68c4ff940e1eddfa6f94b2d68fdf58ed7f4dd57721c997e35e9d  hex-helper/WHISPER-LICENSE
e5682391b820bfcb740423cf7edcbefcc4e7981ba97b4b0f3a5341f7b597fb27  hex-helper/build-portable.ps1
5d8b49f2c287fac07cbd55fc06315698bb1fcd50e47963e238b4454de18577c0  hex-helper/build-portable.sh
aacd1ea6b9b79c3d02321e71757dbebb4ca8c89c450d71a418385a8498c65e25  hex-helper/build-speech.sh
5ffec7f848528d6e88d1c44d055120bbe21a070b7959af8eca2b7c56f3cb7e6c  hex-helper/build.rs
71915253b171d8bd3103816c39617d9c753dd654debd01a0e77d8ed019ddd15b  hex-helper/extension/appearance.css
dd902ddd21206b8d5dace10b307b87703a750f6cd188782ff8caca20a6be77b4  hex-helper/extension/appearance.js
56019bcbcc5937b81f30714003b17e1989dd47951550fd8ee8f343a5d75a42dd  hex-helper/extension/brave.json
6f7ad6f2263619e03b5da6a1b3c084958450b5b0dba5a00d7985e114194b0f7b  hex-helper/extension/bridge.js
5f8bed3d31ab1a128fa870b08089934ff258731e7363c6ae5d5dcd639fb11952  hex-helper/extension/firefox.json
7758d3a441c2b4ed0936410ca0ce565212c519c5a0d68d3951af688ec6f910ce  hex-helper/extension/popup.html
5c639905fd630322a794df52acd641b85ceb9f096d68dd453f27dbc2638f51a5  hex-helper/extension/popup.js
ab12296a5dc5f8c9e95bf9051c63440c56e548864ca883c717cb6cfae1c1abd6  hex-helper/extension/transport.js
bf0c44215e950f63abcece07eab9cafb84c6932837a7829dba552eaf8f21fb53  hex-helper/extension/video.js
0d6f687b2e8275cf05815a76871da92b2f11479ef5dc24e5d5d8c0dbbeb99c71  hex-helper/flatpak/build.sh
3eb08c401827d7c9a4c9406842bba8cb8c019e3bb0a105ba58da4818ec91d517  hex-helper/flatpak/io.github.Tihulu.HexHelper.desktop
a1ca3ff7e3125587c8bcf3939ea23e541dbaa463187e06bf622a354731f297b6  hex-helper/flatpak/io.github.Tihulu.HexHelper.json
1a66b6a14cc4f899ca3c52fcc56d5b6e6201ca7abdb454a43b2129a5f84d897f  hex-helper/flatpak/io.github.Tihulu.HexHelper.metainfo.xml
f5a30d4a331d8b41c6dbd7a38f98696518ffd9aefde34d204c2a60b78b20050c  hex-helper/gpu-build.sh
147049468869330c731a42bd2523f56985fb6fd5c7f7adf802f33d4252094761  hex-helper/install.sh
b3329e3eba982af96947434e27434a868cea9836e4c69f7feded950800e16f8e  hex-helper/macos/Build.command
3ef11fca7b5aedf3ff12b7fa81547e69a353483f6c526d6fc6028ae661e7297f  hex-helper/macos/HexHelper.swift
529c3a168927560fc95aba1360b62b24dba1fd2bca5ad2c14a5c9bff25e65e22  hex-helper/macos/Info.plist
2d5a264db0b14fc2087fbe64ea2e6a9c23996ea93443e9c930b7f220f435eee2  hex-helper/macos/README.md
1b96daab407592f31e84b71c3464086531c47b82f41f4bca8bddd0c4c9aa4c7d  hex-helper/macos/SystemAudio.swift
b8320a0f3afaf3f19edabf7a1d23d78f27ec14f7ae54097b86a68d0adf9b2b08  hex-helper/macos/bootstrap.sh
72c8c3411cbd976b5f6a43d51ddc0b8e290c3b2b3c1ccae524859dd3c5b85dd8  hex-helper/macos/build-app.sh
60b334e1b995de0c84365667a3b42a90130fc29026bac090e1dccfeb4b614134  hex-helper/macos/build-ffmpeg.sh
795516fb6d0e1ae4d1af565b4da2de19528c4746ad6302fd8c18a922a1071218  hex-helper/macos/build-llama.sh
d1d738e2d8dafd07cfbc9b0e3f6d07ba88974ee5814c70c7ca6483bc702a9cd7  hex-helper/macos/coreml.py
8f245d8bb744ceb93ccd1b704c49759046537dbab73ca5fd79ff3e4565c89c66  hex-helper/macos/test-speech.sh
cf2a48300018754e021ad57ed481bacfc0e90c07398c45b290c0d85036f73f8a  hex-helper/macos/test-text-model.sh
1100f0f3fd94979950d53be1873944afb1e75847cf7196b49183df31599689cc  hex-helper/macos/test-whisper-market.sh
c8dd2886dd7d8b59b489105cae17963d2849437ea38e2a399d9dc5287e1e3ab9  hex-helper/macos/verify-app.sh
1d6a3fe53245882f3922b460fc23990b2da3fb66c1a8065e6df1781e5f2de2a3  hex-helper/src/accelerator.rs
e7db8eec2cf297defe8c1bdfc9e3e71b3f6ba768e5f4ff940568a350318472cf  hex-helper/src/accounts.rs
812a500f4e00792bd40f4e552420848e0991dac1d5adf087bda01ad1c5355bfb  hex-helper/src/audio.rs
ca82fe5e0b7c030f38214efdd75b27cc9a8f96b4bad01953bd588db804f40da4  hex-helper/src/browser.rs
f20b56c3ff914cff419ed8296a5f192cbcd5c76a065ea908a661697aafcbb03b  hex-helper/src/browser_link.rs
4694e92cea68de54160133dfdf0cc6670597abb4bad5675cb0d0f5bb2a7ea453  hex-helper/src/catalog.rs
3da0be5eea67c457bd581aeb4ae1a816b58bccf92f483942b41c02b73f2610d2  hex-helper/src/common.rs
eba89f8adbe9d839f0aa65fedd801c11d2f9b358cd3bf98fa889cf77490e176d  hex-helper/src/control.rs
e48983dcc704ddf57dc65fc084acbd2df6f9e1c2838e522263a8a8bed77150ed  hex-helper/src/deck.rs
085dff6cd64d543554cbb665865dbc88152beee2b533443166a646a05a16b485  hex-helper/src/design.rs
09910435a50091857e6190bacdcbcd2e21300bbde87df286472f37b0b18f409a  hex-helper/src/desktop.rs
c5a4f208870c961ff1c267c85f0ffa4ec05e28d77d2f59489ecc70f952f7de42  hex-helper/src/documents.rs
82845a22df9f5f13031baab1a05714697ef2c9128be88fc1aaedffd13c794a6f  hex-helper/src/download_neural.py
36e50de353b7ffa29a3de5b5b4efa679a7b74bbcd1e942b2e44b8976e3962484  hex-helper/src/faster.py
34542e967c581634ef688d1e90dc59452cab53662a0aa918ae8541577b79eceb  hex-helper/src/illustrations.rs
703530e14df6d50b78d3f17c432efc447b7e928d656d47df5ce288383014b7aa  hex-helper/src/lan.rs
07c14000dbb519da8490cefa1a22c8328128e186f997aa7560a0a95114e83ed0  hex-helper/src/layout.rs
ae4bdfdfeee78edfe2a3555a81a74b798d0be809681b6e5fdf2034bb7dd73dde  hex-helper/src/main.rs
1e86fc79c59edbc4db3c2a2e9f62483a8610ee8b29b5386eeb13adbacb077ee3  hex-helper/src/market.rs
1922faec3cacb8a126535bff56f0ae00b24feaa84320866190d75c6c340a91be  hex-helper/src/mcp.rs
06c7aa9a76db098ae8fd54081567be67c895761275180b4a3d669ded5cffc464  hex-helper/src/media.rs
50f4b82551860e8570ad833222098564e59b02c3f95bb1ac981a6eb554906e5a  hex-helper/src/meeting.rs
67ed2e77ad2c29048d8493d4110181a66bf30e743b2f7690bc2ce444cfa06d40  hex-helper/src/memory.rs
c7e74003fffc14e2d4fb66cd1d24860923b925f90f9d13995a4abb42b02fb6f4  hex-helper/src/model_storage.rs
73bc6d2e1de7df7fdd3fd362ad0837a05b034248448cbd988a2390ab64090e33  hex-helper/src/monitor.rs
e8dfcaaff9e333cc72dc226918d7d7b3972dea88d94cdc308add3311f88b18fc  hex-helper/src/native_window.rs
613f18dcb7e34296d0096819d89170c13f2358d921239f5febdb17f8d33d1da0  hex-helper/src/neural.py
4f7dbbac820e2b0f25dce083131cc1fb1f4f7436f823c8c7f6e7bc6c7d5b003c  hex-helper/src/neural.rs
96745e35dc47c8471feef02dcf5738b4c9f10a7afb0cd5e20d3d2fae05740851  hex-helper/src/pair_archive.rs
36fecdc6bb60669dadac51f7cbfabc492cd5d538d2f1076718a68a0fc0c5ddfc  hex-helper/src/picture_search.rs
ad290aab39171922aceb08716a9ee9d61418ef92a6e2643daed89f7534a2ec99  hex-helper/src/portable.rs
5565cff4f9923bb6ae49d163f8aade2305a65fbe8c8b7ff9224e77153e0d6324  hex-helper/src/portable_audio.rs
8b02d5d17bfb0e7bce8f73fb0031678eaf218ac6516158080c29aa61e3efe2a2  hex-helper/src/ppt_import.rs
dedbc90c39ccbd288dd7d8553d94e9a6fb3cf198f1a369d0b02f4623635a5351  hex-helper/src/providers.rs
1cb5f049c361bd831a12d28fc9c2526b11dbd16d68f14f7590d96526d445e9b6  hex-helper/src/registration.rs
e3712501c4276bad8e713ec5e993bc070ec4850fd055f97b51493c063bdc21d2  hex-helper/src/runtime.rs
4aeda56d519b8d2015ab27233669664c196d091c1edeadf617a7c395b10b2b4e  hex-helper/src/schema.sql
1bb9856f2ef81ab67f9bb76d6df36751cceef37b112848218da17bf2248d56ba  hex-helper/src/server.rs
4d037a4ed60e496a2d584df826a0ba31e4c7f8eeda84c7f5df44d517186cb6bb  hex-helper/src/store.rs
b6c94dfedcdf838a8da97e0f572832f4c91a8e8c361237ed35bd9c14ad4bf10a  hex-helper/src/studio.rs
a9b0cbf63055660acde13c17c2112a16eaa263dadb756f970e6e7005ff76094d  hex-helper/src/subtitles.rs
b10bac478373520ed35a1048d2a992b7c37852418c29c3284df26c37914ff2ee  hex-helper/src/translate.py
b0ea19ed14a50d7bd1647e13aa9640264bfaeee8b6a1cb385fd3b987be788fb7  hex-helper/src/web_sources.rs
366bad42850ffdfce259c936fa5d7868ffebc5ad4117a9888983e92469de848d  hex-helper/src/whisper-models.json
dad5e2708fd41db8fdad179b29f1b8f5bd0c921b36d30736440523a39e098da1  hex-helper/src/whisper_market.rs
4c291633a959fdfa830adbef737a3cb90dbbe264f5886fa4ccd9a07196299ba2  hex-helper/tests/appearance_qa.py
b7e799696b111325b4911aae01e508b2189cc9792a73d6178c8a89a68ed858c4  hex-helper/tests/audio_clock.test.cjs
d50f015daf0e91671afa9ace86f408594500761b45e357c244f93239dcd4fdcb  hex-helper/tests/browser_link.test.cjs
3806e442a972e75bdea0a1c58c88c507327932cf45f8ff48afc7556bf88e8223  hex-helper/tests/browser_qa.py
cd9e08a9a267f29df51a3085e2322805137c5c8254ff24028be285abe037cc03  hex-helper/tests/lan_qa.py
42b3e0fae2391026fd4773cf4178fb8ca2b1564681b26ebf6fcefe08459c39f0  hex-helper/tests/language_timing.test.cjs
08721f6a00471fbe41b494b74e8028fa50339eebaa858d0748c54fe450fb2fce  hex-helper/tests/mac_bridge.test.cjs
c054ef81c7c2f7b0111870694562775fa737787a9a054e5c96c9fa273a4a2b53  hex-helper/tests/market_device_qa.py
8a4da2a3d603f9597805936efea7f22662e828cd28c73206cbaeebbae9ad682d  hex-helper/tests/monitor_qa.py
922771b212d9a2ee341b20e98bc51c7a40b81a42f24e668fd864607d2db39b72  hex-helper/tests/pairing.test.cjs
97cbc723ebf4c094dff8ad65d313c81fe57a6e5e9002eb80b9de07e03f2848ba  hex-helper/tests/playback_qa.py
1c67f72091b8f2f3d4e14e71b0926a40d7f0e57ab9ff0ad6cd69ad7ad90621b0  hex-helper/tests/popup_devices.test.cjs
69093cee773736adcd3bba4b9087af70ae0216ab59e7ab29584ce5fd6ff0d36d  hex-helper/tests/project.test.cjs
1d9b0ea47a27ac70b704679e0822545a8f262b8ac09d54828aed1764f69d5f57  hex-helper/tests/review_qa.py
74e834b8fd1663d729495248feb4c36a5900933becb82e3059d51ff8d7f5ae09  hex-helper/tests/stop_bridge.test.cjs
18a8465d0a1add46b966340fee798987f40ed31a08f1aede2d4f487be029ed15  hex-helper/tests/storage.test.cjs
87dac8dcd7b7a39d6fdd83180497d5a623c05c415ff4c12a68d028e473b16b97  hex-helper/tests/studio_regression_qa.py
eebab03510c18d80070b3f8156a0e4d12f1c102ac7175823f4a5d1c4e71475b6  hex-helper/tests/test_caption_stop.py
912a324aa378523030aafa3d1835baaa2f500f4b6bfba404babb70d63cfc6a80  hex-helper/tests/test_helper.py
44c0943101a7d6d007cbadaf99cfd955008115020e879801605cbcacadf75771  hex-helper/tests/test_model_storage.py
5dd484c2de92c5d01333c3005a3c8c59f4e5199a95bbca82db90161bce2e55ef  hex-helper/tests/test_translation_runtime.py
eedc91b7742ff2fbc4372144812f9104678123e747ae87f96a83757d15c622a8  hex-helper/tests/ui.test.cjs
59d75d119dd3d8dbf8b3529ac1d6eff3f9c02a9ec50cc6590496126c52b3f3da  hex-helper/toolchain.sh
5c2991459213d9842519d933b4d17616e6426ae5e474be8f4d2444e5523fed60  hex-helper/ui/app.js
3620ef1d588da87be1bf0fe7ce46cae58f847d5f33648ee07a9d26536950ec5e  hex-helper/ui/catalog.css
8c1cbdf02e807cae711b361d3d3ba051a53e7444d4ed57c7c2c3ab440ae6f329  hex-helper/ui/catalog.js
caeb69762a70a8f88283458a44843cb4827b2ca2f6d0a766d17820ee517f35ed  hex-helper/ui/connections.css
c8d355ba0026195068d6f6f23af6b9f8b1a16c377d6722e12b3193e50a81894c  hex-helper/ui/control.css
2dd613ff0a95ab66c2b506dfe157594a1dcd5182b3f7e87fde2219b862979e2f  hex-helper/ui/control.js
21cd80d41162d95b78c22be60aac27f2f442ac41bdce6bb5c372044ff8da7c95  hex-helper/ui/create.css
7517a303575aa2e18349a10aebae7476c843d7fe85b55cfb7057a4fd36b9968c  hex-helper/ui/create.js
8b96307779be05b2dd67ea421d66bc15981cedf7f8b73c94542b6ee35e903106  hex-helper/ui/icon-256.png.b64
f88d7d9d9be92cccaca33f92935af70533ef956b14934d2a70399be0ab99b126  hex-helper/ui/icon-512.png.b64
7bb5eff5c5c2706fbb92d3ecd5ebcb501401a081cbbca53045d5cd4b99ca92c5  hex-helper/ui/icon.svg
b5db1136a683b4876274ad9126b6352414a3ccfdf63c8781e773ef728b6b402f  hex-helper/ui/index.html
bf4616580a72f7c95db457f60006d69dfdc0282652dcedaa8591f6622af65077  hex-helper/ui/lan.html
ce3e6385d54b4d13346230b37a3a4cca743067f8fada505d3d0f9d493b7dc17a  hex-helper/ui/lesson.html
776e9589a22bfa0d625822bfd3a7a1e14b90b963b18c16574650d7ecf8f0f0a3  hex-helper/ui/market.js
a77e2d100190371e0ebb1ca139fbaddee72094cd201e6d6f69222e9c6921d942  hex-helper/ui/meeting.js
9e4894b31abe1f1d04d8772c3da6023f99ba059c6789d29f0930bd4734104f0e  hex-helper/ui/pairing.js
beb7963fddc11a50e09945560a0ab8ebab18fc9100f9fb514d9f22d615243ab9  hex-helper/ui/photos.js
f001e37bef5df1d60426d53c71868f6446d574b65a502e8f76801274d85fa8b0  hex-helper/ui/ppt-import.js
b406e5bba2ca4ba658c86f872cc61e9dcbe35e1d770f7328702c7bbfc94698ec  hex-helper/ui/project.js
eed8d56ae4df6490ba5b41d17e876ba4a5c920cafa8c353f4e73075cdf310352  hex-helper/ui/remote.css
ff917e77b5b56fd9ac77be38fa60a5fc49eb88be98604e091c68c0cd48b2b8cd  hex-helper/ui/remote.js
1cdaf84c06966a7dab9e75eb67c958856ef5cd576fa3c758bafa558b45e81661  hex-helper/ui/review.js
aab0996f46d5aad4aaf4d59a94f518774656dd087583d76393bfd4086a1e2e7a  hex-helper/ui/studio.js
51c16c34f9e5459d29c4e74610770b6d541aef38c156890c007018cbac5844e2  hex-helper/ui/style.css
cad9c619c08488faf2d6c5b4e7c7295dd29fba9f3fb5bcee4b5a7272c6a291c7  hex-helper/ui/visual-example.js
e2d407064bce3a8b4a7f547ae7c8d730f68cdb0efecc749b05b00997b2f0ccbf  hex-helper/ui/visual.css
be67b50b0f83296408a29ae9b948373cb112854d1da647829325cf0fd19af6ec  hex-helper/ui/visual.js
51a7c2ccb72a5388d084358aa9bec6c1b9b14e0a419da027d88ff178753301d8  hex-helper/ui/workspace.js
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
 echo "Installing Hex Helper 0.12.15 in the current user account."
 bash hex-helper/install.sh
)
