# Hex Helper 0.12.16 for Apple Silicon

Use macOS 13.3 or later on an Apple Silicon Mac. For captions, project editing, slides, research and model settings see the [desktop manual](../README.md).

## Install or update

Save drafts, stop recordings and quit Hex Helper. Run this in Terminal as your regular user.

```bash
curl -fsSL https://raw.githubusercontent.com/Tihulu/Hex-Helper/main/install-mac.sh | /bin/bash
```

Open `~/Applications/Hex Helper.app` in Finder. If you already own a writable copy in `/Applications`, the installer can update it there. It verifies the new app before removing older copies and dated app backups you own. Your settings, recordings and models stay in place.

[Download the 0.12.16 DMG](https://github.com/Tihulu/Hex-Helper/releases/download/v0.12.16-macos/Hex-Helper-0.12.16-arm64.dmg) · [Release and checksum](https://github.com/Tihulu/Hex-Helper/releases/tag/v0.12.16-macos) · [Türkçe başlangıç](../../BASLA.txt)

## Start the app

Open **Hex Helper.app** in Applications. The native window uses AppKit and WebKit. It connects to the Rust engine on this computer. Use **File → Open in Default Browser** or **⌥⌘B** for the browser view. The build has a local ad-hoc signature and no Apple notarization. Verify the source before opening or installing it.

For a first recording choose **Local Whisper → Auto**. Allow microphone access when recording from a microphone. Importing a file works without that permission. **System audio** uses the built-in ScreenCaptureKit input or an existing loopback input. It can hear other applications. With ScreenCaptureKit, approve Screen & System Audio Recording under System Settings → Privacy & Security. On older releases look for Screen Recording. Reopen the app if prompted. Only audio is sent to the engine. Meeting captions process the microphone and system output separately. Headphones help keep the streams separate. Camera preview needs separate camera permission. Use Clean preview with OBS for a virtual camera.

Browser extensions live under `~/Library/Application Support/jarvis/hex-helper/browser`. Choose the Brave or Firefox folder for your browser, reload the extension and refresh existing tabs after an upgrade. For a first installation see [Browser add-ons](../PORTABLE.md#browser-add-ons).

## External SSD or USB drive

Connect the drive, create the folders in Finder and allow removable volume access if macOS asks. In **AI Market → Storage**, open the relevant tab, click **Choose folder**, select an existing folder and confirm with **Use this folder**.

| Tab | Example on a drive named My SSD | Use |
| --- | --- | --- |
| **Outputs** | `/Volumes/My SSD/Hex Outputs` | New transcripts, translations, saved audio clips, reports, presentations and HTML pages |
| **Models** | `/Volumes/My SSD/Hex Models` | Compatible speech, translation and text models |

You can set either folder on its own. To check a document export, open **Create → Save**, confirm **Destination**, then click **Save file**. The draft can remember a previous destination. The journal and settings stay in `~/Library/Application Support/jarvis/hex-helper`.

**Copy local models** verifies and copies downloaded Whisper and GGUF files while keeping the originals. Select the external copy before using it.

- For Whisper, open **AI Market → Local models**, choose the model marked **Selected folder** and click **Use selected models**.
- For a GGUF chat model, open **AI Market → Find models → On this computer**. Check the path on the drive and choose **Use in place**.

Before ejecting the drive in Finder, finish recordings and wait for queued jobs and downloads to complete. Stop any model server using the drive. If you reconnect the drive, click **Refresh**. If macOS mounted it at a different path, select the folder again. **Restore default** resets the selected tab and leaves the files on disk.

[Output destinations](../README.md#save-outputs-to-an-external-drive) · [Model folder layout](../README.md#store-models-on-an-external-drive) · [Harici diske kaydetme](../../README.md#harici-diske-kaydetme)

## Floating captions

Select **Captions** in the top bar or press **Option+C**. A separate window stays above the desktop. It waits for speech until you start a recording or select a transcript. Choose **Aa** for text style and **Translate** for the target language and display mode. Close the window or select **Captions** again. Closing it leaves the current recording running.

The app handles this window locally. You can leave your browser settings unchanged. If a separate window cannot open, the same controls appear in a panel inside Hex Helper. Use the up or down arrow to move the panel and **×** to dismiss it. **Focus** or **Option+G** enlarges the transcript in the main window.

The macOS package test opens the caption window from Studio, checks the floating window and its translation controls, closes it with the native close button, then reopens it and toggles it off. This test runs without microphone or camera access.

## Run a GGUF text model

1. Open **AI Market → Find models → On this computer**. Hex Helper automatically lists GGUF files from its own downloads folder and the selected model folder. For other folders use **Scan GGUF files**.
2. Select **Use in place** for a trusted model and confirm. The app opens the existing file with the bundled llama.cpp server. Wait for the model name to appear in Assistant and Create. The first load of a large model can take a while.
3. For a new model, use **Find online · Hugging Face**. Check the publisher and license. **Install & use** downloads and verifies the file before starting it. Keep Hex Helper open until the download finishes. **Install separately** downloads only.
4. To free memory, use **Stop managed server** in Create. Switching to another model prompts before replacing the current one. The GGUF stays on disk.

Use a single-file chat or instruction GGUF. A GGUF patch only contains changes for a base model and cannot run independently. Choose **Find a complete model** if a patch appears in your local scan. For example, Qwen3-VL 8B Q4_K_M can answer questions about text. This integration does not load a separate vision projector or accept image inputs. The app includes the server and Metal support. You choose the text model separately. Use Automatic first. A model needs memory for both its weights and its context. If memory is tight, close other models or choose a smaller one.

The bundled server listens only on 127.0.0.1 and uses a temporary key managed by Hex Helper. Loading an existing file and generating text work offline. Searching and downloading from Hugging Face require internet access. Cloud providers and web research are separate choices.

## Build or install from source

In a native arm64 Terminal, open the extracted source directory and run one of these commands.

- `bash Build.command --install` builds and verifies the app, backs up an existing Hex Helper at the same path, installs to `~/Applications/Hex Helper.app` and opens it in Finder.
- `bash Build.command` builds the app and a read-only disk image in a fresh directory under `hex-helper/target`. Finder selects the app. Existing applications stay in place.

Save drafts and end capture sessions before upgrading. An active recording blocks the installer. Existing preferences, journal entries and model downloads stay in the Application Support directory. The source build command leaves a separate copy in `/Applications` untouched. The [one-line updater](#install-or-update) also checks that folder for older installations.

The build needs internet access and Apple's Command Line Tools. If macOS prompts for those tools, finish installing them and rerun the command. The script reuses a native Rust 1.88+ toolchain and CMake 3.20+ or downloads temporary verified copies. Cargo uses Cargo.lock. The packager verifies whisper.cpp 1.9.5, the multilingual Tiny model, the compiled Tiny encoder and FFmpeg 9.1 by SHA-256. FFmpeg is an independent executable with AVFoundation capture, local file import and networking disabled. Its matching source, license and build instructions are in Contents/Resources/FFmpeg.

The build verifies the pinned [llama.cpp v1.2.0 source](https://github.com/ggml-org/llama.cpp/tree/7b923e60af99239b876f33c192b736623ab573cf) and builds a standalone arm64 server with embedded Metal kernels. Notices are in Contents/Resources/llama.cpp. The release workflow tests the app on a separate copy of the Qwen3-VL 8B Instruct Q4_K_M GGUF, then removes that fixture.

Homebrew, a Hex account, external FFmpeg and Python are unnecessary for ordinary local speech once installed. Optional Argos, NLLB and MADLAD translation engines use a compatible Python 3.10–3.12 environment. The optional HTTPS full-control server needs OpenSSL with support for req -addext or a configured certificate and key. Installing openssl@3 is one way to enable it. Core speech and captions do not depend on that server.

## Search for a Whisper model

Open **AI Market → Get models → Search Whisper**. The built-in catalog contains 21 multilingual and 12 English-only GGML files, including smaller Q5 and Q8 versions. Typing filters the catalog on this Mac. Choose **Search Hugging Face** to send a search query or a public publisher/repository name. Check the publisher and license before choosing a community model.

- **Turkish speech** shows the 21 multilingual choices. Confirm **Download & use** or **Use model** to set Turkish as the spoken language. For automatic detection, choose **Spoken language → Auto-detect**.
- **Download & use** checks the size, SHA-256 and Whisper header before installing. The app selects the model for the next session when idle. If you have an active session, finish it and choose **Use model**. **Download** saves the model without changing your selection.
- **Large v3 Turbo Q5** is a 574 MB multilingual transcription option. For direct speech-to-English translation, choose **Large v3 Q5** (1.08 GB) or **Medium Q5** (539 MB). English-only files are marked with `.en`.
- **Local models → Whisper → English** sets the direct translation model independently. With automatic selection, the app looks for a compatible multilingual model when the transcription model is Turbo or English-only.
- By default, downloads live in the app's `models` directory under Application Support. If the file already exists, verification can reuse it without another download. Stop an in-progress transfer with **Cancel**. The app leaves the previous selection in place if verification fails.

The Mac release test downloads Large v3 Turbo Q5 through the app and checks automatic detection and fixed Turkish on a [Google FLEURS Turkish development clip](https://huggingface.co/datasets/google/fleurs) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), converted to mono PCM for testing). It also transcribes a short [whisper.cpp speech fixture](https://github.com/ggml-org/whisper.cpp/tree/v1.9.5/samples). A successful check confirms compatibility with this recording. Recognition quality depends on language and audio.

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
