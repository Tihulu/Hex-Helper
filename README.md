# Hex Helper · Apple Silicon

**0.12.10** · macOS 13.3 or later · M-series Macs · [Türkçe kurulum](#türkçe-kurulum)

Use the native Mac window to transcribe a microphone, import audio or video, caption other apps and turn a transcript into a document or slide deck. The Rust engine runs locally. The app includes multilingual Whisper Tiny, a matching Core ML encoder, Metal and CPU decoding, and FFmpeg for local media.

[**Download the Mac disk image**](https://github.com/Tihulu/Hex-Helper/releases/download/v0.12.10-macos/Hex-Helper-0.12.10-arm64.dmg) · [Release and checksum](https://github.com/Tihulu/Hex-Helper/releases/tag/v0.12.10-macos) · [Mac guide](hex-helper/macos/README.md) · [All features](hex-helper/README.md) · [Linux and Windows](https://github.com/Tihulu/Hex-Helper/tree/main)

## Install or update

Save drafts, end active recording and caption sessions, then quit any previous copy. Choose one installation method.

- **Finder** — Open the DMG, drag **Hex Helper.app** to **Applications**, eject the image and launch the installed copy.
- **Terminal** — The command below checks the download, installs to `~/Applications/Hex Helper.app` and keeps a backup of an existing copy at that location. A separate copy in `/Applications` stays in place. [Inspect the installer](install-mac.sh).

```bash
curl -fsSL https://raw.githubusercontent.com/Tihulu/Hex-Helper/mac-0.12.10/install-mac.sh | /bin/bash
```

The preview has an ad-hoc signature and no Apple notarization. macOS may ask you to review the application before opening it. Keep your system protections enabled. Local speech works without Homebrew, a Hex account, Xcode or a separate model installation. Optional models and connected services have their own setup.

## First session

| Task | Where to start |
| --- | --- |
| Transcribe a recording | Choose **Local Whisper → Auto** and import the file. Microphone permission is unnecessary. |
| Dictate | Select the microphone and start recording. Allow microphone access when prompted. |
| Caption computer audio | Select **System audio** and **macOS · System audio (ScreenCaptureKit)**. Approve Screen & System Audio Recording in Privacy & Security. Other applications can be heard. |
| Use two audio sources | Open **Meeting** and select the microphone and system output separately. Headphones help prevent echo. |
| Check acceleration | Run **AI Market → GPU & runtime → Test GPU** on your Mac. Core ML schedules the encoder on supported hardware. |
| Connect a browser | Open the app once, then follow the [extension setup](hex-helper/PORTABLE.md#browser-add-ons). Reload the extension and refresh video tabs after updating. |

Use **⌥⌘B** for the browser view. The journal and model downloads stay in `~/Library/Application Support/jarvis/hex-helper`. Existing recordings and preferences are kept during updates.

## Türkçe kurulum

M serisi Mac’te macOS 13.3 veya üzeri gerekir. Önce açık kayıtları ve altyazı oturumlarını bitir, taslakları kaydet ve eski uygulamayı kapat.

[DMG’yi indir](https://github.com/Tihulu/Hex-Helper/releases/download/v0.12.10-macos/Hex-Helper-0.12.10-arm64.dmg), aç ve **Hex Helper** uygulamasını **Uygulamalar** klasörüne sürükle. Terminal ile kurmak istersen yukarıdaki tek satırlık komutu kullan. Terminal kurulumu uygulamayı kullanıcı klasörüne yerleştirir. Finder’da **⇧⌘G** ile `~/Applications` yolunu açabilirsin.

Uygulamayı açıp dil menüsünden **TR** seç. İlk deneme için **Yerel Whisper → Otomatik** ayarını kullan. Mikrofon ve sistem sesi izinleri ayrıdır. Sistem sesini seçtiğinde diğer uygulamaların sesi de alınabilir. Bu önizleme yerel olarak imzalanmıştır ve Apple noter onayı yoktur. [Türkçe başlangıç kılavuzu](BASLA.txt)

## Build from source

Run `bash Build.command` in the source directory to build the app and a read-only DMG. For a direct local build and installation, use `bash Build.command --install`. Building from source needs internet access and Apple's Command Line Tools. The scripts can fetch temporary Rust and CMake toolchains. See the [packaging guide](hex-helper/macos/README.md#build-or-install-from-source) and [Apple Silicon workflow](.github/workflows/apple-silicon.yml).

[AGPL-3.0-only](LICENSE) · [Whisper license](hex-helper/WHISPER-LICENSE)
