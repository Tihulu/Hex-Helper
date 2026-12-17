#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Only install the individually verified Rust sources in this manifest.
(
 set -euo pipefail
 umask 077
 revision=3e9555c280eb6b70621cdc2428f56475b40f3242
 manifest_sha=c9c916f828ffa67c26c2bc37f3bfcfdd15c0e01fad1016fec20c6d64d3bd1c7e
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
80e4d60710fa6cdf5b0195cc1b12d4d673226fadcb106eba174255ec2236be74  hex-helper/Cargo.lock
4e5b7fa1b56c5e7a4dbb96818ec84ec465b07c0318b276d8438950a7f8b0cfe4  hex-helper/Cargo.toml
742b648eb3375267bdab49cf05e1a6aa05747988b7e5befc7eccc9c982059f89  hex-helper/INSTALL.md
063d97c28cc0245535cad6f5c108e91d5646bbfe35880bd12430ffb01555cdf0  hex-helper/PORTABLE.md
2d8c2248beb3daa193a95de0e88c9845bcefdb6e9b2822d2bedcd8d97b68ccca  hex-helper/README.md
b5d65a59060e68c4ff940e1eddfa6f94b2d68fdf58ed7f4dd57721c997e35e9d  hex-helper/WHISPER-LICENSE
e5682391b820bfcb740423cf7edcbefcc4e7981ba97b4b0f3a5341f7b597fb27  hex-helper/build-portable.ps1
e62fa950349e4a959456c8f77fba1f85c0220c7092f166471e79ef1b0eeaff4c  hex-helper/build-portable.sh
3f22afd1e12a904bcf36aeff8735cb4bc24bb0aa42e1db25f029b24874530ca3  hex-helper/build-speech.sh
5ffec7f848528d6e88d1c44d055120bbe21a070b7959af8eca2b7c56f3cb7e6c  hex-helper/build.rs
71915253b171d8bd3103816c39617d9c753dd654debd01a0e77d8ed019ddd15b  hex-helper/extension/appearance.css
dd902ddd21206b8d5dace10b307b87703a750f6cd188782ff8caca20a6be77b4  hex-helper/extension/appearance.js
4a4e8accbd407d244def9c4450fbc843a442490a2d4ce2f8d8ceacee8ec8e326  hex-helper/extension/brave.json
6f7ad6f2263619e03b5da6a1b3c084958450b5b0dba5a00d7985e114194b0f7b  hex-helper/extension/bridge.js
ff900a7be180bc107d85df88265e977320cfc2734a73445e72e7041df9923190  hex-helper/extension/firefox.json
3f7cbe241ff86638084799c31c6b12fee82834eb0285f39d0737f7f271ed0a46  hex-helper/extension/popup.html
759111f319bbb9533d2a4c1afef3f64f5def2f2c0fb9b0ad726a41021207010a  hex-helper/extension/popup.js
ab12296a5dc5f8c9e95bf9051c63440c56e548864ca883c717cb6cfae1c1abd6  hex-helper/extension/transport.js
6fbdea5c8930aad49c8ce56bb334fb1dd63c30d79aba02fda61972e923d18671  hex-helper/extension/video.js
0d6f687b2e8275cf05815a76871da92b2f11479ef5dc24e5d5d8c0dbbeb99c71  hex-helper/flatpak/build.sh
3eb08c401827d7c9a4c9406842bba8cb8c019e3bb0a105ba58da4818ec91d517  hex-helper/flatpak/io.github.Tihulu.HexHelper.desktop
a1ca3ff7e3125587c8bcf3939ea23e541dbaa463187e06bf622a354731f297b6  hex-helper/flatpak/io.github.Tihulu.HexHelper.json
2f38688955606f2638f5d7d8a3b792b905febb2209feae8e5d0d1c7ab0c60f7d  hex-helper/flatpak/io.github.Tihulu.HexHelper.metainfo.xml
f5a30d4a331d8b41c6dbd7a38f98696518ffd9aefde34d204c2a60b78b20050c  hex-helper/gpu-build.sh
5ab780956b1f97c92d4356cf77f5ffe2630156ea01e9c743458db67af41d836f  hex-helper/install.sh
77ec687730e85e5f3b3e2466233b3da26af6f3a98d721bc8727f17dd7b0e5bc6  hex-helper/macos/Info.plist
ee16ea4604c955a7fc31ddba908053e4e3e2b61c84b56f8a255a7ba6c42c6b3c  hex-helper/src/accelerator.rs
e51273981630a99b7c9efb608cf34fcc9ecf42f3767e9c1340146e9ecac4ecb5  hex-helper/src/accounts.rs
a61ccd04cdadc379d622bb14904878de29947d0180c8be651a472dc1989e7210  hex-helper/src/audio.rs
ca82fe5e0b7c030f38214efdd75b27cc9a8f96b4bad01953bd588db804f40da4  hex-helper/src/browser.rs
f20b56c3ff914cff419ed8296a5f192cbcd5c76a065ea908a661697aafcbb03b  hex-helper/src/browser_link.rs
df4df1aa6f2d29f1d092a009c3e766d994a05ade5df6b109a3292bbfb13434fa  hex-helper/src/catalog.rs
e73abd2a9599bd8a2ce8299f6c9b1b64c8887d196a1667faff8b148538fa120e  hex-helper/src/common.rs
25438d007ea9d8eeee57ba7bf0769e8a99a9439a17b3a23f4896787508540006  hex-helper/src/deck.rs
085dff6cd64d543554cbb665865dbc88152beee2b533443166a646a05a16b485  hex-helper/src/design.rs
09910435a50091857e6190bacdcbcd2e21300bbde87df286472f37b0b18f409a  hex-helper/src/desktop.rs
8ab65f5243d012f73afefd1118dc148901bc85242e39a1745709c51fb9ab8329  hex-helper/src/documents.rs
82845a22df9f5f13031baab1a05714697ef2c9128be88fc1aaedffd13c794a6f  hex-helper/src/download_neural.py
36e50de353b7ffa29a3de5b5b4efa679a7b74bbcd1e942b2e44b8976e3962484  hex-helper/src/faster.py
e268f3838f050775b3aba45a7a4da891dd0a954575a4939061a7e567a07c49cb  hex-helper/src/illustrations.rs
b9ae3cad2e3bc35c831a90eb3027d128d7417781837ab865250f15e7558da58c  hex-helper/src/lan.rs
07c14000dbb519da8490cefa1a22c8328128e186f997aa7560a0a95114e83ed0  hex-helper/src/layout.rs
56b74d5c85e4395292e2a4ec8858a23ac619f92c3a513b166f4c7c564a1e181a  hex-helper/src/main.rs
61c4013d58024ff4c7aa5d6fa26a75f0083b7c3502e8e56da89131bc213fafe4  hex-helper/src/market.rs
1922faec3cacb8a126535bff56f0ae00b24feaa84320866190d75c6c340a91be  hex-helper/src/mcp.rs
7abb9863b712075e25865d2c305c128c589fbf16a9d4b9dd7e7cb4c3163d9e86  hex-helper/src/media.rs
2bf9fb65de1f3bc43e1feeb1f97235dba90c155a717bda6563136da1c8ae72e3  hex-helper/src/meeting.rs
67ed2e77ad2c29048d8493d4110181a66bf30e743b2f7690bc2ce444cfa06d40  hex-helper/src/memory.rs
73bc6d2e1de7df7fdd3fd362ad0837a05b034248448cbd988a2390ab64090e33  hex-helper/src/monitor.rs
e8dfcaaff9e333cc72dc226918d7d7b3972dea88d94cdc308add3311f88b18fc  hex-helper/src/native_window.rs
fdea45b2235bbcf2f3b7007b869116e9b12bdf50e54ac220970c908c4cb64bb2  hex-helper/src/neural.py
4f1575149804ff98bf3456414096c90d53a8b5210177c5e8cdff779118cef695  hex-helper/src/neural.rs
96745e35dc47c8471feef02dcf5738b4c9f10a7afb0cd5e20d3d2fae05740851  hex-helper/src/pair_archive.rs
8c96a1b27e23fe97a42164c414c535beef1c478927468864c545a7512c2d6f02  hex-helper/src/picture_search.rs
ad290aab39171922aceb08716a9ee9d61418ef92a6e2643daed89f7534a2ec99  hex-helper/src/portable.rs
eb33d047262b5fbcedc104e05aef24e031762717ecc4fb34e5831f1b154c5874  hex-helper/src/portable_audio.rs
8b02d5d17bfb0e7bce8f73fb0031678eaf218ac6516158080c29aa61e3efe2a2  hex-helper/src/ppt_import.rs
ae4b68d981f398b415d8b0f0f13c7d196404850f3ec24bc1058452bb48a84895  hex-helper/src/providers.rs
1cb5f049c361bd831a12d28fc9c2526b11dbd16d68f14f7590d96526d445e9b6  hex-helper/src/registration.rs
4d3a50c2cd0219ca4df4ea94ae798f44a4fb798ea1b8962264d3781ba2be7c18  hex-helper/src/runtime.rs
4aeda56d519b8d2015ab27233669664c196d091c1edeadf617a7c395b10b2b4e  hex-helper/src/schema.sql
7f217f5feca1522fa37c9eb8ba39cdafd39ba5840d8750fcae4881c303b4726a  hex-helper/src/server.rs
f6b105f5c7aa4f194c2fdf7c9c001831d742ecb54b39071b860ab16de283cc82  hex-helper/src/store.rs
ff72f210d374dc470e72e9085f196ee5eb6835be3f49c996b38e20e4945f1c37  hex-helper/src/studio.rs
607b41ebd6964b55110a5700cb593391ebd98dc714f94100bf4e159d3b494396  hex-helper/src/subtitles.rs
ab5aec7bb210c77a8b002e0994b26175bbe694ef91bd5227bd2cd22ab944b261  hex-helper/src/translate.py
b0ea19ed14a50d7bd1647e13aa9640264bfaeee8b6a1cb385fd3b987be788fb7  hex-helper/src/web_sources.rs
9212069fa3920ed2c301e0f30c21d3e93708335191d743fcd5c78ff689aa4660  hex-helper/tests/appearance_qa.py
b7e799696b111325b4911aae01e508b2189cc9792a73d6178c8a89a68ed858c4  hex-helper/tests/audio_clock.test.cjs
d50f015daf0e91671afa9ace86f408594500761b45e357c244f93239dcd4fdcb  hex-helper/tests/browser_link.test.cjs
3806e442a972e75bdea0a1c58c88c507327932cf45f8ff48afc7556bf88e8223  hex-helper/tests/browser_qa.py
2d88d1d22d0ef0250cf352d47569fb1d5f7755e52a4722ac2a4f28d68d8127e2  hex-helper/tests/lan_qa.py
752f355a0509f086c0e187df8fce0fad3b46ab19a19a584bb3034e4ecf04c57d  hex-helper/tests/language_timing.test.cjs
8a4da2a3d603f9597805936efea7f22662e828cd28c73206cbaeebbae9ad682d  hex-helper/tests/monitor_qa.py
97cbc723ebf4c094dff8ad65d313c81fe57a6e5e9002eb80b9de07e03f2848ba  hex-helper/tests/playback_qa.py
69093cee773736adcd3bba4b9087af70ae0216ab59e7ab29584ce5fd6ff0d36d  hex-helper/tests/project.test.cjs
188a15f1b5c271bd695557b5c6ce2593e5f812ce747ecbf7e754df61ccd6b990  hex-helper/tests/review_qa.py
74e834b8fd1663d729495248feb4c36a5900933becb82e3059d51ff8d7f5ae09  hex-helper/tests/stop_bridge.test.cjs
9a33d7b825fc8f3120193876b7d193d8317c1b2d202ac53059759ada186591ef  hex-helper/tests/test_caption_stop.py
ad2891734089f0b8b7e8c00dcc11a259b2c107c8c42f24e66258b8a2ccb9bad9  hex-helper/tests/test_helper.py
d9ebab1a55d9f6df49453e52bed31d4fdf13281d91d2d2c4a6ddd9f80c097a3b  hex-helper/tests/test_translation_runtime.py
8d86406ec2d4f2b593ef57adede5e366735afdfd061a4eb107b27be3567c1264  hex-helper/tests/ui.test.cjs
59d75d119dd3d8dbf8b3529ac1d6eff3f9c02a9ec50cc6590496126c52b3f3da  hex-helper/toolchain.sh
2bcf0bfd72311c836ae115d32cb517ac1821227f3010056bccb942eb3813aaa4  hex-helper/ui/app.js
27af66b2fae0834c0f53664edab22282b5c50a182207e0d41b73d4704940a204  hex-helper/ui/catalog.css
6947aa446182598cdbbf25476abd1506a4060a5640db627e3a218d5555402b51  hex-helper/ui/catalog.js
3361e8265320ef3f550841dd6bea9f306f54def58e2646fa88769289b725ade1  hex-helper/ui/connections.css
b4f793ddffe7c40d91a7df5a30fe68ebdf12d8eef1611c9a22c8432be4196e70  hex-helper/ui/create.css
4293354d3bfcb5b876ae3b51092c7acd34bcbfc5a08fc2b35305094991f795ac  hex-helper/ui/create.js
8b96307779be05b2dd67ea421d66bc15981cedf7f8b73c94542b6ee35e903106  hex-helper/ui/icon-256.png.b64
f88d7d9d9be92cccaca33f92935af70533ef956b14934d2a70399be0ab99b126  hex-helper/ui/icon-512.png.b64
7bb5eff5c5c2706fbb92d3ecd5ebcb501401a081cbbca53045d5cd4b99ca92c5  hex-helper/ui/icon.svg
18b1bff2bda9047ff1c41f829b7756abf84aa96bff497cf628a396dee13e4882  hex-helper/ui/index.html
395fa25600588044844f7f276d4a4232fe6ae1bcaef535ab0ab285d1a971e896  hex-helper/ui/lan.html
ce3e6385d54b4d13346230b37a3a4cca743067f8fada505d3d0f9d493b7dc17a  hex-helper/ui/lesson.html
c273618df646a28e5d97e322f442a1770246cd3fb1222285d98c288c86feb8af  hex-helper/ui/market.js
ca0d05e22f10113ceba0625fc1c211e43109b8cb84f303249fdb3a9ba6136213  hex-helper/ui/meeting.js
3f023dbf053062bb4e2d390fadc6cd87e1df2af3c55c7f99bb669ae7be50f577  hex-helper/ui/photos.js
d3162e7e238d56919be2a97ce69e4babe5c368bb7e658cd19ca7d2c1bdcba9df  hex-helper/ui/ppt-import.js
b406e5bba2ca4ba658c86f872cc61e9dcbe35e1d770f7328702c7bbfc94698ec  hex-helper/ui/project.js
b0aa3f06a8cc585d0c7302316769fda9e892e062797e0b8d119d85b272108f06  hex-helper/ui/review.js
d819895e7a836b46c10709c703babfd160f133b9837e19f6ddb0894c5680baea  hex-helper/ui/studio.js
58a4811b9a07be96d6dda9b0a3416fecd3086e8ecf842c0ca10b37b1c02d9027  hex-helper/ui/style.css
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
 echo "Installing Hex Helper 0.11.9 in the current user account."
 bash hex-helper/install.sh
)
