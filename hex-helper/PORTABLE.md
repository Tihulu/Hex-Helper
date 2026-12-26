# Hex Helper 0.12.17 · Local speech on Linux, Windows and macOS

Start with **Speech engine → Automatic** and **Compute → Automatic** in the browser. Play a video with speech, select the spoken language or Auto-detect, then press **Start captions**. On the desktop choose **TIHULU Media Center → Auto** for local Whisper. This works independently of a Hex account. Choose **TR** in the extension or the globe in the desktop app for Turkish.

**Caption appearance** is available from **Aa Style** in the add-on, **Session → Aa · Caption style** on the desktop and **Aa** in the floating caption window. Choose a typeface, point size, weight, text edge and separate colors and opacity for the words and their background. The extension also has a bottom offset. Use **Reset** to restore automatic sizing. Desktop and browser styles are saved independently.

## External model storage

In **AI Market → Storage**, choose **Models** for weights or **Outputs** for [new transcripts and generated files](README.md#save-outputs-to-an-external-drive). Select an existing folder on a mounted drive. See [external storage](README.md#store-models-on-an-external-drive) for folder names and copying. The native Linux build uses your account’s regular file permissions. Flatpak users can grant just the chosen folder in Flatseal or with a per-user override. Replace the sample path with your actual model folder and restart Hex Helper.

```bash
flatpak override --user --filesystem="/media/$USER/My SSD/Hex Models" io.github.Tihulu.HexHelper
flatpak override --user --filesystem="/media/$USER/My SSD/Hex Outputs" io.github.Tihulu.HexHelper
```

## First use

| Package | Start | Local speech | Desktop recording |
| --- | --- | --- | --- |
| Linux x86_64 | Extract the tar.gz and run `./hex-helper` from its folder, or run `bash install.sh` there to add it to Applications. | Vulkan and a separate CPU executable. Compatible installed CUDA, HIP or SYCL builds are also candidates. | PulseAudio or PipeWire |
| Windows x64 preview | Extract the entire ZIP into a folder you own. Run hex-helper.exe there. | CPU included. Optional Vulkan, CUDA, HIP or SYCL executable. | Native WASAPI input and playback loopback, plus DirectShow through FFmpeg |
| macOS 13.3+ preview | Open the installed Hex Helper.app. | Apple Silicon supports Core ML + Metal with Tiny, standard Metal and CPU. See the [Mac guide](macos/README.md). | Bundled FFmpeg and optional ScreenCaptureKit system audio |

Windows uses the default browser. Apple Silicon uses a native window and an optional browser view. The macOS application uses an ad-hoc signature without notarization. The Windows preview is unsigned. Platform policies can prevent an untrusted app from opening. The release workflow compiles and packages the application on native Linux x86_64, Apple Silicon macOS and Windows x64 runners. Native device testing of the GUI, audio permissions, driver behavior and browser connections is still recommended. For a locally compiled version, including Intel Mac source builds, see the build instructions below.

On compatible x86-64 machines, CPU-only mode can use the optimized AVX2 code in the bundled Vulkan executable with GPU processing disabled. The baseline CPU executable remains available if that program cannot run. A slow model may miss speech during live transcription. Try the smaller starter model or a verified GPU backend if the overlay reports that the model is falling behind.

Keep the application running for the desktop link. Video audio comes from the enabled tab and does not require FFmpeg, a microphone, or a system audio loopback device. For protected players, the add-on first tries player subtitles. Optional computer audio in the app or browser requires an OS output monitor. On Windows, choose a WASAPI playback device for loopback. Older DirectShow-only packages need a loopback source such as Stereo Mix. The Apple Silicon app can use ScreenCaptureKit or BlackHole. Select the input explicitly. No driver is installed or changed by Hex Helper.

### Windows recording and installation

- Use the Windows ZIP and PowerShell installer **from the same release**. In the folder containing both, run `.\install-windows.ps1 -ArchivePath .\Hex-Helper-Windows-x64.zip`. The installer verifies the SHA-256 digest and adds **Hex Helper** to Start. Program files live under `%LOCALAPPDATA%\Programs\Hex Helper\0.12.17`. Keep your data folder at `%LOCALAPPDATA%\jarvis\hex-helper`.
- For a portable setup, extract the whole ZIP. Keep `runtimes` and `models` next to `hex-helper.exe`. Run `.\hex-helper.exe devices` or use the desktop source selectors. Microphone and system output are separate selections. **Default** follows the current Windows default at the start of each recording. Select a named endpoint to keep using it across sessions.
- To record the microphone, enable desktop microphone access in Windows Privacy settings. System audio captures apps playing through the selected output. If you switch from speakers to headphones, stop and reselect the output. Close apps using exclusive mode if Windows cannot open it.
- Under **AI Market → Storage**, use the **Drive** selector to choose a mounted drive. For example, select `D:\Hex Models` and `D:\Hex Outputs`. Re-select the folders on each machine if the drive gets a different letter.

## Browser add-ons

Open Hex Helper once. Use `hex-helper browsers` to print the exact paths. For Brave select **Developer mode → Load unpacked** at `brave://extensions` and choose the Brave directory. In Firefox use **This Firefox → Load Temporary Add-on** at `about:debugging` and select `firefox/manifest.json` next to that directory. This Firefox build is temporary and must be loaded again after a restart.

| Platform | Brave directory |
| --- | --- |
| Linux | `~/.local/share/jarvis/hex-helper/browser/brave` |
| Brave Flatpak on Linux | `~/.var/app/com.brave.Browser/data/hex-helper/brave` |
| Windows | `%LOCALAPPDATA%\jarvis\hex-helper\browser\brave` |
| macOS | `~/Library/Application Support/jarvis/hex-helper/browser/brave` |

The Flatpak package and the portable packages use a local desktop connection with a short-lived secret. Linux also supports native messaging. Never share an installed user profile or a generated desktop.json file. Use the clean package for distribution. Stop captions and finish any recording before upgrading. Quit the old engine, start the new version, reload the add-on and refresh open video tabs.

## What Auto checks

1. The installer supplies a multilingual Whisper Tiny Q5_1 starter model. The program first looks for a model chosen in settings and existing models including those in Media Center. Tiny can mistranscribe or invent words on short clips. For better recognition, select a trusted multilingual GGML model such as `ggml-small.bin`. An explicit choice is respected. If the file moved, select Auto again.
2. The program checks installed whisper.cpp executables and bundled runtimes. Depending on the platform it can try Metal, CUDA, ROCm/HIP, SYCL and Vulkan, then a general-purpose `whisper-cli`. An installed general-purpose CLI gets a chance to use its own device before CPU mode. It is not necessary to install all of these. For Vulkan the operating system needs a compatible Vulkan loader and driver. The packaged x64 Vulkan path requires AVX2, BMI2, FMA, F16C and SSE4.2.
3. **Checking GPU** means that the first decode has not been verified yet. **GPU · Vulkan**, **GPU · CUDA** or **GPU · Metal** appears after successful inference with a selected backend. A detected card, an executable name or a request for GPU mode alone cannot confirm acceleration. Some CPU work remains during GPU speech recognition. The separate Media Center Faster-Whisper worker uses its own CUDA service.
4. **Automatic** remembers the result within the current session. When acceleration is unavailable it can use CPU. **GPU only** reports an error if acceleration cannot be verified. **CPU only** explicitly disables Whisper GPU execution. **Desktop** inherits the desktop preference. Hex CLI and external model servers manage their own hardware.
5. The same Whisper selection is used for **Whisper → English**. This mode runs an additional pass over the audio. Other target languages require text translation models. Their device selection is independent.

For an offline speech check use **Test GPU**. For direct translation, choose **AI Market → GPU & runtime → Test EN**. It sends a three-second generated signal through Whisper with Turkish input and English output. No microphone or browser capture is needed. The standalone `gpu-check` command can run before the first desktop launch. An unsuccessful test exits with a nonzero status. See [Linux GPU setup](INSTALL.md#gpu-setup-on-linux).

```sh
hex-helper media
hex-helper test-gpu
hex-helper gpu-check --english
hex-helper browser-check
```

On Windows use `.\hex-helper.exe` in the extracted folder. On macOS use `"./Hex Helper.app/Contents/MacOS/hex-helper"`. If the result is CPU, check drivers, the loaded model and available backends. If a proprietary runtime omits device evidence, Auto can use verified CPU mode. Retry in a new caption session after installing a different runtime.

## Existing installations and source builds

Place a trusted model in the application's per-user `models` directory, alongside `browser`. A separate absolute model directory can be set using `HEX_HELPER_MODELS`. Supported runtime names in the adjacent `runtimes` directory include `whisper-cli`, `whisper-cli-vulkan`, `whisper-cli-metal`, `whisper-cli-cuda`, `whisper-cli-hip`, `whisper-cli-sycl` and `whisper-cli-cpu`, with .exe added on Windows. The program can also find these on PATH. Optional absolute paths include `HEX_HELPER_WHISPER_CLI`, `HEX_HELPER_WHISPER_CUDA`, `HEX_HELPER_WHISPER_VULKAN`, `HEX_HELPER_WHISPER_METAL`, `HEX_HELPER_WHISPER_HIP` and `HEX_HELPER_WHISPER_SYCL`. Only choose binaries you trust.

Run builds from the hex-helper folder in a checkout with the repository LICENSE in its parent. Rust 1.88+ with Cargo, CMake and a C++17 toolchain are required. The build downloads pinned [whisper.cpp](https://github.com/ggml-org/whisper.cpp/tree/v1.9.5) source and a [multilingual starter model](https://huggingface.co/ggerganov/whisper.cpp) and verifies their SHA-256 digests. Network access is required at build time. Normal local recognition does not download drivers, executables or models.

- For the native Mac app run `bash macos/Build.command`. For a command-line version on Linux and macOS run `bash build-portable.sh`. Launch the executable from the output directory. Apple builds use the native Metal CLI with embedded shaders. The current release workflow packages the native CLI. The upstream Whisper framework and the small WAV adapter in whisper-framework.c remain available for framework-based builds. An existing Homebrew installation of whisper.cpp can provide whisper-cli as well.
- For a source installation on Linux run `HEX_HELPER_BUILD_SPEECH=1 bash install.sh`. A plain source installation reuses existing local runtimes and models. The portable Linux archive already contains the speech components and an offline user installer.
- For Windows use a Visual Studio Developer PowerShell with C++ tools. Run `.\build-portable.ps1`. Launch `target\Hex-Helper-Windows\hex-helper.exe`. WASAPI and the CPU speech engine are included. For media imports, provide FFmpeg on PATH or build the offline decoder on Linux with MinGW-w64 using `bash build-windows-ffmpeg.sh windows-decoder`. Copy the output directory to Windows and pass `-FFmpegDir .\windows-decoder` to the PowerShell build. CI performs this step for release ZIPs.
- For Vulkan source builds install the Vulkan development headers, glslc and SPIRV-Headers before building. CUDA is optional when a suitable toolkit is present. If an accelerator build is skipped, check the compiler output. Linux and Windows builds include a separate CPU runtime.
- For application-only development use `cargo build --release --locked` and supply an existing speech runtime and model.

## Quick start for Turkish speech

Choose **Speech engine → Automatic** and **Compute → Automatic**. Set **Spoken language** to **Auto-detect** or **Turkish**. For English captions, select **English** as the target and **Whisper → English** as the translation engine. Enable **Also show the original** to display both languages. The active engine appears after the first caption. **GPU only** reports an error when a compatible backend cannot be verified. Use the desktop **Test GPU model** button to run a check without accessing the microphone.


## Standalone Flatpak preview

When the [release](https://github.com/Tihulu/Hex-Helper/releases) includes the verified `Hex-Helper-Linux-x86_64.flatpak`, install it using:

```bash
flatpak remote-add --user --if-not-exists flathub https://flathub.org/repo/flathub.flatpakrepo
flatpak install --user flathub org.gnome.Platform//49
flatpak install --user ./Hex-Helper-Linux-x86_64.flatpak
flatpak run io.github.Tihulu.HexHelper
```

The application ID, desktop file and icon use the same name. The package is independent from Brave Flatpak and from the native Hex Helper installation. It includes a starter Whisper model; compatible host models in the permitted locations are reused read-only. It can write to Documents, Downloads and ~/Hex-Notlar. The separate configuration and its model downloads live under ~/.var/app/io.github.Tihulu.HexHelper/. Native browser integration, system shortcuts and host-managed model servers are not automatically installed by this package. The network permission is needed for loopback model servers and explicitly requested online research. Check the release workflow before downloading; a failed sandbox smoke check suppresses the Flatpak asset rather than publishing an untested bundle.

## Meeting captions and virtual camera

The Meeting workspace uses independently selected microphone and system audio loopback devices. It does not delay meeting playback. Native direct virtual camera output uses an existing Linux v4l2loopback device. macOS and Windows use the clean preview with OBS Virtual Camera; OS-level permissions, available audio loopback support and camera capture compatibility must be verified on each host. See [Meeting setup](README.md#meeting-captions).
