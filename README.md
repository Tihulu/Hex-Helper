# Hex Helper · Apple Silicon

**0.12.15** · M-series Macs · macOS 13.3 or later · [Türkçe kurulum](#türkçe-kurulum)

Transcribe a microphone or recording, caption computer audio and turn a transcript into a document or slide deck. The native Mac app includes Whisper Tiny, Core ML, Metal, FFmpeg and a local **llama.cpp** server. **Already downloaded a GGUF?** [Open it directly in AI Market](#local-text-models).

[Download the DMG](https://github.com/Tihulu/Hex-Helper/releases/download/v0.12.15-macos/Hex-Helper-0.12.15-arm64.dmg) · [Release and checksum](https://github.com/Tihulu/Hex-Helper/releases/tag/v0.12.15-macos) · [Mac guide](hex-helper/macos/README.md) · [Desktop manual](hex-helper/README.md) · [Linux and Windows](https://github.com/Tihulu/Hex-Helper/tree/main)

## Apple Silicon · 0.12.15 installer

Save drafts, end recordings and caption sessions, then quit Hex Helper. Run this in Terminal as your regular user. The same command installs the current Mac release and updates an existing copy.

```bash
curl -fsSL https://raw.githubusercontent.com/Tihulu/Hex-Helper/main/install-mac.sh | /bin/bash
```

- **New installation** goes to `~/Applications/Hex Helper.app`. A writable copy you own in `/Applications` is updated in place.
- **Automatic cleanup** removes older Hex Helper apps and their dated installer backups in the two Applications folders after verification. The installer skips symlinks, unrelated apps and copies owned by another user. If activation fails, it attempts to restore the previous version.
- **Your data** stays in place. The journal and settings live in `~/Library/Application Support/jarvis/hex-helper`. Its `text-models` folder is the default location for GGUF downloads.

To install manually, open the DMG, drag **Hex Helper** into **Applications**, eject the image and launch the installed copy. Use the Terminal installer for automatic cleanup. The preview has an ad-hoc signature and no Apple notarization. Local speech works without a Hex account, Homebrew or Xcode.

[Inspect the 0.12.15 installer](install-mac.sh) · [Upgrade tests from 0.12.6 and 0.12.14](https://github.com/Tihulu/Hex-Helper/actions/runs/51666035159)

## External model storage

Connect your SSD or USB drive. In **AI Market → Storage → Choose folder**, select an existing folder on the drive and click **Use this folder**. Hex Helper finds compatible models there and saves new Whisper, GGUF, Argos, NLLB and MADLAD downloads to that folder.

**Copy local models** copies Whisper and GGUF files downloaded by Hex Helper, verifies the copies and keeps the originals. Select the external copy in AI Market to use it. If the drive disconnects, reconnect it and click **Refresh**. To save future downloads on the computer again, choose **Restore default**. [Folder layout and safe removal](hex-helper/README.md#store-models-on-an-external-drive)

## Floating captions

Select **Captions** or press **Option+C**. Start recording or open a transcript to see text in the floating window. **Aa** adjusts the style, and **Translate** opens the language and display options. Closing the captions keeps your recording running.

If a separate window cannot open, the controls stay available in a panel inside Hex Helper. Use **↑** or **↓** to move it and **×** to close it. Leave your browser’s pop-up settings unchanged.

## Whisper on Apple Silicon

Open **AI Market → Get models → Search Whisper**. Type a name like `large-v3` or `medium q5` to search 33 catalog entries offline. The default filter shows the 21 multilingual options. Select **All models** to include the 12 English-only files.

Choose **Turkish speech → Large v3 Turbo Q5 → Download & use** to set Turkish as the spoken language. To let Whisper identify the language, choose **Spoken language → Auto-detect**. The [Mac test](https://github.com/Tihulu/Hex-Helper/actions/runs/51664647438) checks both modes with a spoken Turkish recording.

![AI Market showing the three Turbo downloads for Turkish speech](docs/whisper-en.png)

| Goal | Model | Download |
| --- | --- | --- |
| Start offline | Tiny Q5 | Included |
| Transcribe Turkish or another supported language | Large v3 Turbo Q5 | 574 MB |
| Translate speech directly into English | Large v3 Q5 or Medium Q5 | 1.08 GB or 539 MB |

**Download & use** checks the size, SHA-256 and GGML header before selecting the model for the next session. **Download** saves it without changing settings. For a file already on disk, select **Use model**. An active recording keeps its current model.

For community models, enter a public name or `owner/repository` and click **Search Hugging Face**. Check the publisher and license. Use compatible whisper.cpp GGML files. Turbo transcribes speech. For direct translation into English, choose a multilingual model without Turbo.

## Local text models

Whisper turns audio into text. A separate GGUF chat model can answer questions about that text or draft a document. Hex Helper includes the runtime and starts it for you. Jan, LM Studio and a manual `llama-server` installation are optional.

1. Open **AI Market → Find models → On this computer**. Your Hex Helper downloads appear automatically. For a file stored elsewhere, enter the folder and choose **Scan GGUF files**.
2. Select **Use in place** for a trusted single-file GGUF and confirm. Hex Helper opens the existing file. Leave the device on **Automatic** for the first run.
3. Wait for **Selected for Assistant and Create**. Open **Assistant** to ask about a transcript or **Create** to generate a document. To release memory, choose **Create → Stop managed server**. The file stays on disk.

For a new model, select **Find online · Hugging Face → Search & recommend**. Review the publisher, file size and license. **Install & use** downloads the file, checks its SHA-256 and starts it. **Install separately** downloads and verifies the file for later. Keep the app open until the download finishes.

**GGUF patch · Needs a base model** means the file contains only part of a model. Choose **Find a complete model** to look for a standalone GGUF. The original patch stays on disk.

The [Apple Silicon test](https://github.com/Tihulu/Hex-Helper/actions/runs/51664647438) used `Qwen3VL-8B-Instruct-Q4_K_M.gguf` for a local question and answer. This integration handles **text only**. Large models need memory beyond their file size. If loading fails, close other models or choose a smaller GGUF.

The bundled server listens on `127.0.0.1` with a temporary key. Local inference works offline after download. Hugging Face search, cloud providers and web research use the network. [Runtime details](hex-helper/macos/README.md#run-a-gguf-text-model)

## First session

| Task | Where to start |
| --- | --- |
| Transcribe a recording | Choose **Caption engine → Local Whisper**, set **Compute → Auto**, then **Import → Browse files**. Import works without microphone access. |
| Dictate | Select **Audio source → Microphone** and start recording. Allow microphone access when prompted. |
| Caption computer audio | Select **Audio source → Computer audio**. Under **Audio output to capture**, choose **macOS · System audio (ScreenCaptureKit)**. Approve Screen & System Audio Recording in Privacy & Security. Other apps may be audible. |
| Use two sources | Choose **Computer + microphone** for mixed audio or **Meeting** for separate tracks. Headphones help prevent echo. |
| Check speech acceleration | Run **AI Market → GPU & runtime → Test GPU**. [Core ML and Metal settings](hex-helper/macos/README.md#choose-a-speech-engine) |
| Connect a browser | Open Hex Helper once and follow the [Brave or Firefox setup](hex-helper/PORTABLE.md#browser-add-ons). Reload the add-on and refresh video tabs after updating. |

Use **⌥⌘B** for the browser view. Get permission before recording other people.

## Türkçe kurulum

**Harici diskteki modelleri kullanmak için** SSD veya USB diski bağla. **AI Market → Depolama → Klasör seç** ile diskte bir klasör seçip **Bu klasörü kullan** düğmesine bas. Hex Helper klasördeki modelleri bulur ve yeni Whisper, GGUF ve çeviri modellerini oraya indirir.

**Yerel modelleri kopyala** ile daha önce indirdiğin Whisper ve GGUF dosyalarını diske kopyalayabilirsin. Hex Helper kopyaları doğrular ve asıllarını korur. AI Market’ten harici diskteki kopyayı seç. Diski yeniden bağladığında **Yenile**’ye bas. **Varsayılana dön** ile sonraki indirmeleri tekrar bilgisayara kaydedebilirsin.

### Mac kurulumu ve güncelleme 0.12.15

M serisi Mac’te macOS 13.3 veya üzeri gerekir. Taslaklarını kaydet, açık kayıtları ve altyazı oturumlarını bitir, ardından Hex Helper’ı kapat. İlk kurulum ve güncelleme için Terminal’de aynı komutu çalıştır.

```bash
curl -fsSL https://raw.githubusercontent.com/Tihulu/Hex-Helper/main/install-mac.sh | /bin/bash
```

Kurucu yeni uygulamayı doğruladıktan sonra sana ait eski Hex Helper kopyalarını ve tarihli uygulama yedeklerini kaldırır. **Kayıtların, ayarların ve indirdiğin modeller korunur.** Yeni kurulumun konumu `~/Applications/Hex Helper.app`. Sana ait ve yazılabilir bir `/Applications/Hex Helper.app` varsa onu yerinde günceller. Elle kurmak için [DMG’yi indir](https://github.com/Tihulu/Hex-Helper/releases/download/v0.12.15-macos/Hex-Helper-0.12.15-arm64.dmg) ve uygulamayı **Uygulamalar** klasörüne sürükle.

Uygulamayı açıp dil menüsünden **TR** seç.

**Yüzen altyazı için** üst çubukta **Altyazı**’ya tıkla veya **Option+C** tuşlarına bas. Metni görmek için kaydı başlat ya da arşivden bir kayıt aç. Ayrı pencere açılamazsa altyazı ana ekranda bir panel olarak görünür. **↑** veya **↓** ile paneli taşı. Altyazıyı kapatınca kayıt devam eder. Tarayıcı ayarını değiştirmen gerekmez.

![AI Market içinde Türkçe konuşma filtresiyle listelenen üç Turbo modeli](docs/whisper-tr.png)

- **Türkçe konuşmalar için** AI Market → Model ekle → **Türkçe konuşma** yolunu izle. **Turbo** düğmesiyle listeyi daralt. **Whisper Large v3 Turbo · Q5** satırında **İndir ve kullan** seç. Kuruluysa **Modeli kullan** yeterli. Bu işlem konuşma dilini Türkçe yapar. Dili modelin belirlemesi için **Konuşma dili → Otomatik algıla** seç.
- **Whisper ara** kutusu 33 modeli çevrimdışı süzer. **Hugging Face’te ara** ile çevrimiçi arama yapabilirsin. Doğrudan İngilizceye çeviri için **Large v3 Q5** veya **Medium Q5** seç.
- **GGUF yaması · Ana model gerekli** uyarısı alırsan **Tam model bul** seçeneğini kullan. `patch-all-5.gguf` gibi bir yama tek başına çalışmaz. Hex Helper yamayı diskte bırakır.
- **Mevcut GGUF dosyan için** AI Market → Model bul → Bu bilgisayarda → **Yerinde kullan** seçeneğine bas. Onay verdiğinde Hex Helper dosyayı tekrar indirmeden açar ve Asistan ile Üret için seçer. Dosya başka bir klasördeyse **GGUF dosyalarını tara** seçeneğini kullan.
- **Yeni model için** AI Market → Model bul → İnternette ara · Hugging Face → **Ara ve öner** yolunu izle. Yayıncıyı ve lisansı kontrol et. **Kur ve kullan** modeli indirir, doğrular ve başlatır. Jan veya LM Studio gerekmez. Qwen3-VL bu akışta yalnızca metin işler.
- **İlk kayıt için** Altyazı motoru → **Yerel Whisper** ve İşlemci → **Otomatik** seç. Bir kayıt dosyasını içe aktarmak için **Dosya aç → Dosyalara göz at** yolunu izle. Diğer uygulamaların sesini almak için **Ses kaynağı → Bilgisayar sesi** seç. Mikrofon ve sistem sesi izinleri ayrıdır.

Bu önizleme yerel olarak imzalandı ve Apple noter onayı yok. [Türkçe başlangıç kılavuzu](BASLA.txt)

## Build from source

Run `bash Build.command` in the source directory to build the app and a read-only DMG. For a direct local build and installation, use `bash Build.command --install`. Building from source needs internet access and Apple's Command Line Tools. The scripts can fetch temporary Rust and CMake toolchains. See the [packaging guide](hex-helper/macos/README.md#build-or-install-from-source) and [Apple Silicon workflow](.github/workflows/apple-silicon.yml).

[AGPL-3.0-only](LICENSE) · [Whisper license](hex-helper/WHISPER-LICENSE)
