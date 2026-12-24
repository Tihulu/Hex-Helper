# Hex Helper 0.12.10 for Apple Silicon

Use macOS 13.3 or later on an Apple Silicon Mac. This build uses the 0.12.9 engine and desktop from the Apple Silicon source package. The main repository branch at the time of this port contained 0.12.6. For captions, project editing, slides, research and model settings see the [desktop manual](hex-helper/README.md).

## Start the app

Open **Hex Helper.app** in Applications. The native window uses AppKit and WebKit. It connects to the Rust engine on this computer. Use **File → Open in Default Browser** or **⌥⌘B** for the browser view. The build has a local ad-hoc signature and no Apple notarization. Verify the source before opening or installing it.

For a first recording choose **Local Whisper → Auto**. Allow microphone access when recording from a microphone. Importing a file works without that permission. **System audio** uses the built-in ScreenCaptureKit input or an existing loopback input. It can hear other applications. With ScreenCaptureKit, approve Screen & System Audio Recording under System Settings → Privacy & Security. On older releases look for Screen Recording. Reopen the app if prompted. Only audio is sent to the engine. Meeting captions process the microphone and system output separately. Headphones help keep the streams separate. Camera preview needs separate camera permission. Use Clean preview with OBS for a virtual camera.

Browser extensions live under `~/Library/Application Support/jarvis/hex-helper/browser`. Choose the Brave or Firefox folder for your browser, reload the extension and refresh existing tabs after an upgrade. For a first installation see the portable guide.

## Build or install from source

In a native arm64 Terminal, open the extracted source directory and run one of these commands.

- `bash Build.command --install` builds and verifies the app, backs up an existing Hex Helper at the same path, installs to `~/Applications/Hex Helper.app` and opens it in Finder.
- `bash Build.command` builds the app and a read-only disk image in a fresh directory under `hex-helper/target`. Finder selects the app. Existing applications stay in place.

Save drafts and end capture sessions before upgrading. An active recording blocks the installer. Existing preferences, journal entries and model downloads stay in the Application Support directory. The supplied installer does not change a separate copy in /Applications.

The build needs internet access and Apple's Command Line Tools. If macOS prompts for those tools, finish installing them and rerun the command. The script reuses a native Rust 1.88+ toolchain and CMake 3.20+ or downloads temporary verified copies. Cargo uses Cargo.lock. The packager verifies whisper.cpp 1.9.5, the multilingual Tiny model, the compiled Tiny encoder and FFmpeg 9.1 by SHA-256. FFmpeg is an independent executable with AVFoundation capture, local file import and networking disabled. Its matching source, license and build instructions are in Contents/Resources/FFmpeg.

Homebrew, a Hex account, external FFmpeg and Python are unnecessary for ordinary local speech once installed. Optional Argos, NLLB and MADLAD translation engines use a compatible Python 3.10–3.12 environment. The optional HTTPS full-control server needs OpenSSL with support for req -addext or a configured certificate and key. Installing openssl@3 is one way to enable it. Core speech and captions do not depend on that server.

## Choose a speech engine

In **AI Market → Local models**, select **ggml-tiny-q5_1.bin** and save with **Use selected models**. The Apple speech encoder control also appears under **Local Whisper**.

| Setting | What happens |
| --- | --- |
| Auto | Prefer a matching Core ML encoder with Metal. Try regular Metal if the encoder fails. Automatic compute can fall back to CPU. |
| Core ML + Metal | Require both a completed Core ML prediction and a Metal backend. A missing encoder or failed prediction produces an error. |
| Metal only | Skip Core ML. Choose GPU only under Compute as well to require a verified GPU. |
| CPU only under Compute | Override the Apple setting. Run the separate standard Whisper binary with GPU disabled. |

The Tiny model ships with a matching encoder. Other models can use the standard Metal runtime. For additional Core ML models, put a matching compiled encoder beside the weights following [whisper.cpp's naming convention](https://github.com/ggml-org/whisper.cpp/tree/v1.9.5#core-ml-support). For example, `ggml-base-q5_1.bin` uses `ggml-base-encoder.mlmodelc`. Keep language variants separate. Restart the session after switching.

## Verify acceleration

The build checks the arm64 architecture and runs one second of silence through both engines. An Apple Silicon virtual machine may have no Metal device. Repeat **AI Market → GPU & runtime → Test GPU** on the destination Mac. **Test EN** exercises the speech translation path. Both tests run without microphone access.

**GPU · Metal + Core ML** confirms the Metal backend and a completed Core ML prediction. Core ML can schedule the encoder on the Neural Engine or CPU. A successful decode cannot establish how much work ran on the Neural Engine. First use may take longer. The decoder uses Metal. The app preserves full encoder input for short caption segments.

For NLLB and MADLAD, install a compatible native PyTorch runtime in AI Market and use **GPU only** in the translation test. Check for **Apple MPS** and shared memory. The GGUF size suggestion uses one third of total unified memory as an estimate. Close other large models when memory pressure is high.
