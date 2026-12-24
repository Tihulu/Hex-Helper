# Hex Helper

Independent desktop speech, translation and document studio, with optional browser captions. Hex CLI and Media Center are optional model sources, not requirements. This repository is the new upstream.

## macOS · Apple Silicon (M series) · One-line installation

**Hex Helper 0.12.11** for macOS 13.3 or later. Save drafts, stop recordings and captions, then quit Hex Helper before updating.

```bash
curl -fsSL https://raw.githubusercontent.com/Tihulu/Hex-Helper/main/install-mac.sh | /bin/bash
```

The [installer](install-mac.sh) verifies the DMG and the installed app, then removes older Hex Helper copies and dated app backups you own in the two Applications folders. It preserves recordings, settings and downloaded models. New installs go to `~/Applications/Hex Helper.app`. A writable installation you own in `/Applications` is updated in place. No Homebrew, Xcode or sudo is needed.

[Download the DMG](https://github.com/Tihulu/Hex-Helper/releases/download/v0.12.11-macos/Hex-Helper-0.12.11-arm64.dmg) · [Mac guide](https://github.com/Tihulu/Hex-Helper/tree/mac-0.12.11) · [Türkçe kurulum](https://github.com/Tihulu/Hex-Helper/tree/mac-0.12.11#türkçe-kurulum)

**Local GGUF text models** now run with the app’s built-in llama.cpp Metal server. In **AI Market → Find models → On this computer**, choose **Use in place** on an existing download. For a new model, choose **Install & use** on the Hugging Face tab. Hex Helper selects it for Assistant and Create. No separate Jan or LM Studio setup is required. The [Apple Silicon test](https://github.com/Tihulu/Hex-Helper/actions/runs/51502484713) opened Qwen3-VL 8B Instruct Q4_K_M and answered a question locally. This mode accepts text only.

The Mac preview is ad-hoc signed and has no Apple notarization. The Linux installer below builds 0.12.6.

## Linux x86_64 · One-line installation

```bash
curl -fsSL https://raw.githubusercontent.com/Tihulu/Hex-Helper/main/install.sh | bash
```

Finish any recording, save your captions and stop caption sessions and the LAN server before upgrading. The script verifies the source code and builds the application in your user account without changing system packages. Bash, curl, tar, xz, sha256sum and a C compiler are required. Existing speech models are preserved. If CMake and a C++ compiler are available, the first installation also prepares Whisper and a small starter model. After installation, reload Hex Helper at `brave://extensions` and refresh the video tab. For the first installation, enable Developer mode and load the unpacked extension directory.

Use **Aa Style** to adjust the typeface, font size, weight, text shadow or outline, colors, separate text and background opacity, and position on the video. On the desktop, choose **Session → Aa · Caption style** or use **Aa** in the floating caption window. Try **10 sec** for additional buffering during short network interruptions.

## 0.12.6 · Creation Studio

The Linux one-line installer above builds 0.12.6. Open AI Market to review hardware suggestions, compare CPU and GPU translation or diagnose an NLLB runtime. Reload the browser extension and refresh video tabs after upgrading.


Choose **Slides → This slide**, **Whole presentation**, or **Interactive → Whole website** before using **Auto Enhance** or **Apply**. The model reads the full script. Each output keeps its own version in memory. Save each version separately before replacing the draft.

Check one or more image collections, or clear them to skip search. **Generate if missing · connected model** uses the ChatGPT image tool where available. **Draw with the current model** renders a constrained drawing locally from structured text. Only the optional standalone Images API asks for a separate image key. [Image settings and access](hex-helper/README.md#pictures-and-image-generation)

### Check a caption model before opening a video

1. Open **AI Market → Local models → Live caption check**. Choose a language pair, text model and CPU or GPU. Select **Check 3 lines**.
2. Expand the translated line to review all three outputs. The first time includes startup. The following two use the loaded model. This checks local translation without capturing audio or measuring simultaneous speech workloads.
3. After three successful replies, choose **Save for browser**. Stop captions and reconnect or reopen the browser extension. Click the **AI Market** preset and start captions. This replaces the spoken language, target, original-line option, translation engine and text device. Existing speech and playback settings stay in place.
4. The popup shows the last translated line’s engine, device and translation time when available. That time excludes speech recognition and queueing. Clearing the saved preset removes the shortcut. It leaves settings already applied in the browser intact.

In a transcript, press **Ctrl+F** or **⌘F** to filter lines. **Enter** and **Shift+Enter** navigate results. **Esc** clears the search. Copy uses the visible lines.

For English videos with Turkish subtitles, stop captions and select **EN → TR · MADLAD 400 · GPU · 10 s** if MADLAD is installed and passes the GPU test. Start captions again. This preset requires GPU translation. Speech uses automatic device selection. For CPU fallback, choose Automatic under Text translation.

[All packaged releases](https://github.com/Tihulu/Hex-Helper/releases)

## Previous preview builds · 0.12.0

[Release page](https://github.com/Tihulu/Hex-Helper/releases/tag/v0.12.0) · [SHA-256 checksums](https://github.com/Tihulu/Hex-Helper/releases/download/v0.12.0/SHA256SUMS)

| Platform | Preview build |
| --- | --- |
| Linux x86_64 | [Download tar.gz](https://github.com/Tihulu/Hex-Helper/releases/download/v0.12.0/Hex-Helper-Linux-x86_64.tar.gz) |
| Windows x64 | [Download ZIP](https://github.com/Tihulu/Hex-Helper/releases/download/v0.12.0/Hex-Helper-Windows-x64.zip) |

For the current Mac installer, see [Apple Silicon releases](https://github.com/Tihulu/Hex-Helper/releases/tag/v0.12.11-macos).

## 0.12.0 · Studio and AI Market

- Choose Record, Library, Studio, Research, AI Market, Connections or Settings. Open Studio to edit a section, review a masked project or export a copy. Keep the project JSON for lossless editing. Imported HTML charts without supporting passages are marked illustrative.
- Test individual translation models or run a queue. Choose quick CPU or the selected profile, check the device actually used and review failures per model. Automatic text translation can fall back to another installed engine. Review unused repair environments before removing them.
- Remote Studio retries interrupted result downloads. Save or regenerate pending edits before sharing a project. Reload the extension after updating for corrected signal detection.

## 0.11.9 · Full-project review, LAN studio and model discovery

- Open a saved JSON project, Hex Helper HTML or PowerPoint outline. Use **Apply** for a specific change or **Auto Enhance** for the complete current project and script. Review notes, diagrams, photos and five themes, then export a copy.
- Let a model refine its search after reading the first results. OpenAIRE Graph joins Wikipedia, Crossref and compatible OpenAI search. Failed searches have per-provider feedback.
- In **AI Market**, find local GGUF files and running servers, compare Hugging Face models by size, or install a verified copy. Translation tests diagnose failed workers and offer private runtime repair.
- Share an optional HTTP web studio on a trusted network. Use **LAN · OpenCode & MCP** to control access and generate a machine-specific Markdown setup guide for six local MCP tools.

See [Review, research, LAN and model discovery](hex-helper/README.md#review-and-edit-a-finished-project) and [MCP configuration](hex-helper/README.md#opencode-and-other-mcp-clients).

## 0.11.8 · AI presentation and website design

1. Choose a text model in **Create**. Select **Presentation** or **Interactive site** to enable the design pass. The model plans each section after research and revision. It can design interactive concept maps, comparisons, step diagrams and evidence-based charts. In File Queue, selecting slides or HTML also enables design. Existing drafts support **Enhance with AI** and **Research & enhance**.
2. Select research sources and enable **Research and refine during creation**. Wikipedia retries with a second search method and an English edition fallback. The app can ask for supporting excerpts if new results were not cited. Unconfirmed sources remain available for review.
3. Enable **Search for images or generate with AI** to search Openverse, Wikimedia Commons and NASA. **Edit** also lets you search, preview and place a single image. Optional OpenAI generation requires its own API key and confirmation. Review image rights, credits and AI illustrations before publication.
4. Save editable PowerPoint shapes or a self-contained HTML site with a live overview, selectable relationships and comparisons. The design report distinguishes model output and maps built locally from existing points.

## 0.11.7 · Research-driven visual creation

- Keep transcript research before creation, or let the selected model draft, identify evidence gaps, search approved providers and revise during creation. Both stages can be enabled; bounded search and explicit consent apply.
- Enhance the current draft with the selected local or cloud model; use Research & enhance for an additional evidence-driven revision. The prior draft remains restorable.
- Interactive HTML and the desktop preview render validated process diagrams, bar comparisons and line charts with data-point sliders and animated playback. PowerPoint exports editable shapes, labels, and full speaker notes. The model supplies structured visual data. Add your own photos in Edit or separately approve a Wikimedia Commons search. Photos are embedded locally. Numerical visuals need cited evidence or an explicit illustrative label.
- The File Queue includes both research stages and visual enhancements.

Try **Create → Source → Open interactive example** without connecting a model. Select **Interactive** to play the process or change a chart reference. Select **Slides** for the editable PowerPoint export.

## 0.11.6 · Verified installers

- Fix stale file-count validation in the streamed source installer. The bootstrap now validates its exact manifest and checksums.
- Each new cross-platform release includes a version-pinned installer asset, avoiding stale branch caches.

## 0.11.5 · Meeting captions and transcript-led research

- Separate microphone and system-audio caption tracks with independent source and target languages. Live calls keep playing; Automatic, Fast and sentence-pause timing never pause or buffer meeting playback.
- Local camera compositing with independent camera/subtitle mirroring, Auto / Easy Read / Box layouts, styles and a clean OBS capture window. On Linux, an existing v4l2loopback device can receive the captioned camera directly; on Windows and macOS, use OBS Virtual Camera.
- The model can analyze transcript passages, plan up to four relevant research queries, and automatically gather cited source results before document creation (including batch production). Explicit approval is required.
- Fixed wrapping transcript timestamps at narrow widths.

See [Meeting setup and platform limitations](hex-helper/README.md#meeting-captions).

## 0.11.3 · Unified assistant and file queue

- Accounts with a permitted text-model catalog automatically discover compatible models when connected. A real model ID is selected from the provider's response; a failed catalog remains visible with retry/manual entry instead of silently assuming a model. Account authorization is not proof of model access.
- AI Market lists registered cloud models; the Assistant, Translation Studio, Creation Studio and File Queue share those connections. Summary, action items, cleanup, questions and opt-in live assistance can use the selected cloud or local model; semantic indexing remains local.
- The queue offers independent document formats (including interactive HTML, Markdown and editable JSON), separate or combined files, writing styles, sections, instructions, slide theme, all five enhancement goals, optional masking and additional assistant outputs. Documents use the same validated draft generator as Creation Studio.
- Research can be reviewed and shared across the queue or reviewed separately after each transcription. Review terms manually or approve automatic research for the chosen providers. Select Wikipedia, Crossref and OpenAI native web search if the chosen OpenAI connection/model supports it. All connected models can suggest reviewed search queries. Only checked source excerpts are included in document generation; account/API usage and search failure are reported, not silently replaced.
- API keys remain session-only. Existing OAuth accounts can be reused. Native provider access, billing and supported models vary.

## 0.11.2 · Cloud model discovery in workflows

Cloud model selection is always visible in File Queue (translation and document generation) and Translation Studio, even before a model is registered. Choose **Cloud model · Connect / choose…**, select your provider and model, and add it to the workspace. The originating field selects the new model automatically; other fields retain their choices. Canceling keeps the previous selection. API keys and registered workspace models remain in memory for the current desktop session; saved account connections can be reused.

## 0.11.1 · Independent speech, translation and document models

- File queue separates local speech recognition (automatic or explicit spoken language, installed Whisper model, compute and performance profile), optional text translation, and document generation.
- Connect cloud models through the **Connect cloud model** panel, then explicitly add a model to the application workspace. Independently select a local or configured cloud model for translation and documents, or use offline speech and translation engines. The app asks before sending any text; audio stays local. API keys are held only in the open application session, not written to preferences or export files. Connected OAuth accounts use the existing credential store.
- Translated copies save separately from the original history transcript. The Translation studio uses the same model choices for text, imported media and turn-by-turn microphone conversation. Automatic text translation via a chat model lets the model detect the language; offline detection may require manual input.
- Existing browser and floating-caption translation engines are unchanged. Cloud text translation currently applies to File queue and Translation studio, not automatic live browser captions.

## 0.11.0 · Research and creation workspace

- Select Wikipedia, Crossref and available OpenAI Web Search together using checkboxes or **All available sources**. AI-assisted query suggestions are a separate step. Only the approved query is sent to search providers. Results from successful providers are retained if another provider fails.
- Select up to 16 research results; source markers are assigned only to selected results. Choose evidence and citations, examples, comparison and uncertainty, speaker notes or interactive questions. A connected model applies the selected goals; offline mode remains extractive.
- Preview a summary, report, presentation or interactive HTML in the studio. Use **Research & enhance** to refine the current draft. Restore the previous draft if needed.
- Linux prefers a native GTK/WebKit window when the libraries are available, with the same application ID as the launcher. Browser-window fallback remains available.
- The [Flatpak build recipe](hex-helper/flatpak/) packages the standalone engine, app identity, starter Whisper model and audio tools. The release workflow attaches the Linux x86_64 .flatpak only after sandbox smoke checks pass. Browser extension integration continues to require the native host installation.

## GPU setup for English captions

If an older version reports **CPU · GPU unavailable · Auto · runtime failed**, stop captions, save your recordings and run:

```bash
curl -fsSL https://raw.githubusercontent.com/Tihulu/Hex-Helper/main/install.sh | HEX_HELPER_BUILD_GPU=1 bash
```

The installer preserves existing models and tests the local engine with Turkish-to-English settings. It skips compilation when a working GPU backend is available. If necessary, it tries compatible CUDA tools followed by Vulkan. Building requires Make and a C++ compiler. If CMake is missing, the script can use a verified temporary copy. It does not change the graphics driver. This may take several minutes.

The final check should report **PASS** with **GPU · CUDA** or **GPU · Vulkan**. Reload the Brave extension, refresh the video page and check that the extension reports **0.12.6**. Repeat the test under **AI Market → GPU & runtime → Test EN**, or run `~/.local/bin/hex-helper gpu-check --english` in a terminal. The test uses a three-second synthetic signal. It does not activate the microphone or measure translation accuracy.

## Audio during delayed playback

The earlier 0.9.x playback fix, retained in 0.10.2, addresses periodic clicks during 6, 10 and 16 second delayed playback in Chromium-based browsers. For compatible recordings, the player places its own recorded Opus packets consecutively according to their audio sample counts and aligns video frames with the same timeline. Check that the upgraded extension reports **0.12.6**. There is no need to change your delay setting.

## English-only captions for Turkish videos

Choose **EN** next to **Target languages**. The EN / TR buttons at the top change the interface language instead. Start with **Spoken language → Turkish**, **Translation engine → Whisper → English** and a **10 sec** playback delay. A compatible multilingual Whisper model produces English directly. Enable **Also show the original** to see both languages. When migrating from the older default, this setting is turned off once.

The **Relaxed** reading pace in **AI · Sync** gives you more time to read long sentences. If the audio arrives before the captions, move the subtitle offset toward **Earlier**. Delayed playback supports adjustments of up to three seconds in either direction. Live recognition cannot display a caption before the result is available. Existing player subtitles follow their own timestamps.

## AI Market and GPU

Open **AI Market** in the desktop app to inspect installed speech and translation models. Media Center is optional. Hex Helper reuses compatible models in their existing locations. To use a custom model directory, set `HEX_HELPER_MODELS` to an absolute path when starting the engine. Use **Get models** to choose Whisper models or Argos language pairs. Standalone Argos prepares its private Python environment when first enabled and runs on the CPU.

Under **GPU & runtime**, inspect the hardware and available backends, then use **Test GPU** to test the selected speech model. On Linux x86_64, the build option tries installed CUDA tools followed by Vulkan and does not install system drivers. **GPU only** reports an error if acceleration cannot be verified. **Automatic** can fall back to the CPU.

## Stopping captions

**Stop captions** ends audio capture for the selected tab, discards pending audio and stops the speech and translation processes that Hex Helper started for that tab. Caption text remains in the tab so that you can use **Save**. Other browser tabs and the desktop engine may continue running.

With the Brave Flatpak connection, `~/.local/bin/hex-helper status` reports the number of open caption sessions in `captionSessions`. This reaches zero when the last tab stops. Independently managed model servers control their own memory. The session count does not measure GPU memory usage.

## Installation and testing

Save your work, finish recording and stop captions before upgrading. Inspect [the installer](install.sh) or use the command above. The online installer verifies the SHA-256 manifest and builds in your account. It needs a C compiler, Bash, curl, tar, xz and sha256sum. The optional first-time Whisper build needs CMake and C++. Existing bundled models and runtimes are reused. Reload the extension and the player tab after installing.

- [Setup and browser paths](hex-helper/INSTALL.md)
- [Caption style and playback](hex-helper/README.md#caption-appearance)
- [Cross-platform guide](hex-helper/PORTABLE.md)
- [Stop and resource cleanup](hex-helper/README.md#stopping-captions)
- [Session cancellation tests](hex-helper/tests/test_caption_stop.py)
- [Opus timing tests](hex-helper/tests/audio_clock.test.cjs)
- [Audio continuity test](hex-helper/tests/playback_qa.py)
- [Appearance and persistence test](hex-helper/tests/appearance_qa.py)
- [AGPL-3.0-only](LICENSE)

## 0.10.0 · Standalone studio

- **AI Market → Chat models:** scan an OpenAI-compatible local server (Jan, Ollama or LM Studio) and explicitly select any returned model ID. Downloaded models are not necessarily active chat endpoints; load the model in its server and check the reported error. Embedding models are marked separately.
- **Performance profiles:** Automatic, Light, Medium, Performance in desktop and caption settings. Profiles select among installed compatible Whisper models; a manual model choice overrides the profile. Neural translation uses profile-dependent generation settings. A separate local chat server manages its own GPU and memory.
- **Translation:** text, saved transcript, audio/video import and two-way microphone turns; optional speech synthesis via the desktop browser. Argos/CTranslate2 uses installed language pairs; NLLB 600M and MADLAD 400 use optional local Transformers runtime (explicit opt-in, multi-GB downloads). Existing usable model weights are reused. Translation is turn-by-turn, not simultaneous interpreting.
- **File queue:** process up to 100 local audio/video files sequentially, generate individual or combined summaries, reports, slides or HTML. Local models are optional for extractive documents. Audio is decoded with FFmpeg; video frames are not analyzed.
- **Creation studio:** direct summary, model-generated search terms with explicit review, Wikipedia/Crossref sources, and the existing OpenAI search option. Other local models do not automatically gain web access.
- **Release:** see [Releases](https://github.com/Tihulu/Hex-Helper/releases) and [cross-platform builds](https://github.com/Tihulu/Hex-Helper/actions). Native Linux, Apple Silicon macOS and Windows previews are published after successful CI builds. Mac app is ad-hoc signed (not notarized). FFmpeg is required for imported audio/video. Optional neural runtime requires compatible Python.

## 0.10.2 · Desktop identity and more Rust

The Linux launcher and icon theme use the same stable desktop ID, `io.github.Tihulu.HexHelper`. App windows use a private Chromium/Brave profile rather than sharing a running browser's window class. Flatpak browsers are supported as an app-window fallback. Pin the new Hex Helper entry instead of an old generic browser window. macOS packages include an ICNS icon; native Windows builds embed an executable icon. The local UI remains HTML/CSS/JavaScript in a browser window, while the launcher, private model-environment setup, verified Argos package extraction, speech orchestration, captions, queue, storage and document pipeline are Rust. Python is retained for the third-party model APIs (CTranslate2, SentencePiece, PyTorch, Transformers and Hugging Face SDK). Model files and previously installed runtimes are reused.

## 0.10.1 · Floating caption translation

Open **Captions → ⇄** or **Session → Caption translation**. Choose the spoken language (or auto-detect), target language, engine, and display mode: original only, translation only, or both. Start recording with the microphone or computer-audio monitor. Translation uses finalized segments and the selected caption delay, never substitutes untranslated speech in translation-only mode, and never modifies the saved transcript. Argos/NLLB/MADLAD reuse compatible installed weights; the optional local chat server requires explicit permission. Install missing translation models in AI Market. Closing the caption window, stopping recording, changing sessions, or losing the connection cancels its private worker. A separately managed Jan/Ollama/LM Studio server manages its own GPU resources. Whisper speech-to-English audio is still available in browser captions; desktop floating captions use text translation engines.

### Maintaining the one-line installer

After committing application sources, run **python3 scripts/pin-installers.py --revision FULL_SOURCE_COMMIT_SHA** and commit both generated installer scripts. **python3 scripts/pin-installers.py --check** verifies the exact tracked source list, file hashes, manifest hash and version. The native Linux release workflow runs this check.
