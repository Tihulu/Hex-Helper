# Hex Helper

Transcribe a recording, caption a browser tab or follow a meeting live. Search the transcript, translate it, or turn it into a report, slide deck or interactive HTML page. Local speech recognition works without a Hex account.

[Apple Silicon](#apple-silicon) · [Linux](#linux) · [Windows](#windows) · [External drives](#external-output-folder) · [Whisper](#whisper-on-apple-silicon) · [Local models](#local-models) · [Türkçe](#türkçe) · [Releases](https://github.com/Tihulu/Hex-Helper/releases)

**New in 0.12.16 for Apple Silicon and Linux** · [Save generated files directly to an external drive](#external-output-folder)

## Apple Silicon

**Hex Helper 0.12.16** for M-series Macs running macOS 13.3 or later. The native app includes Whisper Tiny, Core ML, Metal, FFmpeg and **llama.cpp for local GGUF text models**. No Homebrew, Xcode or separate model server is required.

### Install or update in one line

Save drafts, end recordings and caption sessions, then quit Hex Helper. Run this in Terminal without sudo.

```bash
curl -fsSL https://raw.githubusercontent.com/Tihulu/Hex-Helper/main/install-mac.sh | /bin/bash
```

The [installer](install-mac.sh) verifies the download and the new app before removing older Hex Helper copies and dated app backups you own in the two Applications folders. **Your recordings, settings and downloaded models stay in place.** New installs go to `~/Applications/Hex Helper.app`. A writable copy you own in `/Applications` is updated there.

Prefer Finder? [Download the DMG](https://github.com/Tihulu/Hex-Helper/releases/download/v0.12.16-macos/Hex-Helper-0.12.16-arm64.dmg) and drag **Hex Helper** into **Applications**. Use the Terminal command for automatic cleanup. This preview is ad-hoc signed and has no Apple notarization.

[Mac guide and source](https://github.com/Tihulu/Hex-Helper/tree/mac-0.12.16) · [Release and SHA-256](https://github.com/Tihulu/Hex-Helper/releases/tag/v0.12.16-macos) · [Upgrade tests](https://github.com/Tihulu/Hex-Helper/actions/runs/51673520655)

### Floating captions

Select **Captions** or press **Option+C**. Start recording or open a transcript to see text in the floating window. **Aa** adjusts the style, and **Translate** opens the language and display options. Closing the captions keeps your recording running.

If a separate window cannot open, the controls stay available in a panel inside Hex Helper. Use **↑** or **↓** to move it and **×** to close it. Leave your browser’s pop-up settings unchanged.

## Whisper on Apple Silicon

Open **AI Market → Get models → Search Whisper**. Type a name like `large-v3` or `medium q5` to search 33 catalog entries offline. The default filter shows the 21 multilingual options. Select **All models** to include the 12 English-only files.

Choose **Turkish speech → Large v3 Turbo Q5 → Download & use** to set Turkish as the spoken language. To let Whisper identify the language, choose **Spoken language → Auto-detect**. The [Mac test](https://github.com/Tihulu/Hex-Helper/actions/runs/51671706928) checks both modes with a spoken Turkish recording.

![AI Market showing the three Turbo downloads for Turkish speech](docs/whisper-en.png)

| Goal | Model | Download |
| --- | --- | --- |
| Start offline | Tiny Q5 | Included |
| Transcribe Turkish or another supported language | Large v3 Turbo Q5 | 574 MB |
| Translate speech directly into English | Large v3 Q5 or Medium Q5 | 1.08 GB or 539 MB |

**Download & use** checks the size, SHA-256 and GGML header before selecting the model for the next session. **Download** saves it without changing settings. For a file already on disk, select **Use model**. An active recording keeps its current model.

For community models, enter a public name or `owner/repository` and click **Search Hugging Face**. Check the publisher and license. Use compatible whisper.cpp GGML files. Turbo transcribes speech. For direct translation into English, choose a multilingual model without Turbo.

## Linux

**0.12.16 · x86_64** · [Portable archive](https://github.com/Tihulu/Hex-Helper/releases/download/v0.12.16/Hex-Helper-Linux-x86_64.tar.gz) · [Flatpak](https://github.com/Tihulu/Hex-Helper/releases/download/v0.12.16/Hex-Helper-Linux-x86_64.flatpak) · [Flatpak setup](hex-helper/PORTABLE.md#standalone-flatpak-preview) · [Release and SHA-256](https://github.com/Tihulu/Hex-Helper/releases/tag/v0.12.16) · [Linux tests](https://github.com/Tihulu/Hex-Helper/actions/runs/51671713325)

For a native install or update, save your work and stop recordings, captions and the LAN server. Run as your regular user.

```bash
curl -fsSL https://raw.githubusercontent.com/Tihulu/Hex-Helper/main/install.sh | bash
```

The [Linux installer](install.sh) verifies the source manifest and builds in your account. It needs Bash, curl, tar, xz, sha256sum and a C compiler. With CMake and a C++ compiler, it also builds Whisper and downloads a starter model on first install. Existing models are preserved.

[Linux setup](hex-helper/INSTALL.md#one-line-linux-install-from-github) · [CUDA and Vulkan](hex-helper/INSTALL.md#gpu-setup-on-linux) · [Brave Flatpak](hex-helper/INSTALL.md#brave-flatpak)

## Windows

**0.12.6 · x64 preview** · [Download the Windows ZIP](https://github.com/Tihulu/Hex-Helper/releases/download/v0.12.6/Hex-Helper-Windows-x64.zip)

Extract the entire ZIP into a folder you own and run `hex-helper.exe`. The interface opens in your browser. Desktop recording requires FFmpeg on PATH with DirectShow input. The Windows preview is unsigned. [Windows setup](hex-helper/PORTABLE.md#first-use)

## External output folder

1. Connect the drive. In **AI Market → Storage → Outputs → Choose folder**, select an existing writable folder. Click **Use this folder**. The **External output folder** shortcut in recording settings opens the same controls.
2. Save your next transcript, translation, report, slide deck or HTML page. The selected folder also applies to archived captions, excerpts, WAV clips and file queue results. You can choose a different destination for a single export.
3. Finish recordings and queued jobs before ejecting. After reconnecting, click **Refresh**. To use the previous location again, click **Restore default**. Existing files stay in place.

The model and output folders are independent. **Fill with model folder** lets you use the same folder for both. The journal (including transcript text) and settings stay on the computer. [Storage details](hex-helper/README.md#save-outputs-to-an-external-drive) · [Flatpak folder access](hex-helper/PORTABLE.md#external-model-storage)

## External model storage

Connect your SSD or USB drive. In **AI Market → Storage → Models → Choose folder**, select an existing folder on the drive and click **Use this folder**. Hex Helper finds compatible models there and saves new Whisper, GGUF, Argos, NLLB and MADLAD downloads to that folder.

**Copy local models** copies Whisper and GGUF files downloaded by Hex Helper, verifies the copies and keeps the originals. Select the external copy in AI Market to use it. If the drive disconnects, reconnect it and click **Refresh**. To save future downloads on the computer again, choose **Restore default**. [Folder layout and safe removal](hex-helper/README.md#store-models-on-an-external-drive)

Flatpak users can [grant access to just the selected folder](hex-helper/PORTABLE.md#external-model-storage). Restart Hex Helper after changing permissions.

## Local models

**Whisper** transcribes speech. A **GGUF chat model** can answer questions about the transcript and draft documents. You can start transcribing without downloading a chat model.

On **Apple Silicon 0.12.16**, open **AI Market → Find models**.

| What you have | What to select |
| --- | --- |
| A model downloaded in Hex Helper | **On this computer → Use in place**. Confirm to open the existing file without downloading it again. |
| A GGUF in another folder | Enter its folder, select **Scan GGUF files**, then **Use in place**. |
| A new model from Hugging Face | **Find online · Hugging Face → Search & recommend**. Check the publisher and license. **Install & use** downloads, verifies and starts the model. **Install separately** downloads only. |

Hex Helper starts its own server on this Mac and selects the model in **Assistant** and **Create**. Use **Create → Stop managed server** to free memory and keep the file. If you see the older prompt to install `llama-server`, [update the Mac app](#install-or-update-in-one-line) and reopen the model.

**GGUF patch · Needs a base model** means the file contains only part of a model. Choose **Find a complete model** to look for a standalone GGUF. The original patch stays on disk.

The [Apple Silicon test](https://github.com/Tihulu/Hex-Helper/actions/runs/51671706928) loaded **Qwen3-VL 8B Instruct Q4_K_M**, answered a question about a transcript and stopped the server. This integration accepts **text only**. The app includes the server. You choose and download the model separately.

For **Linux 0.12.16 and Windows 0.12.6**, direct GGUF loading requires `llama-server` on PATH. You can also use a running Jan, LM Studio or Ollama server. [Model setup](hex-helper/README.md#find-models-and-repair-translation)

## First session

| Task | Where to start |
| --- | --- |
| Transcribe audio or video | Choose **Import** and open a file. Hex Helper processes the audio track. [File queue](hex-helper/README.md#file-queue-and-shared-model-connection) |
| Capture a meeting | Use **Meeting** for separate microphone and computer audio tracks. [Meeting setup](hex-helper/README.md#meeting-captions) |
| Caption a browser tab | Open Hex Helper once, then [load the Brave or Firefox add-on](hex-helper/PORTABLE.md#browser-add-ons). After updates, reload the add-on and refresh the video tab. |
| Translate Turkish speech into English | Select **Spoken language → Turkish**, **Target languages → EN** and **Whisper → English** in the add-on. Leave **Also show the original** off for English only. [Caption settings](hex-helper/README.md#turkish-speech-with-english-captions) |
| Find a line | Press **Ctrl+F** or **⌘F** in the transcript. Use **Enter** and **Shift+Enter** to move between matches. **Esc** clears the filter. |
| Create a document | Open **Create** and choose a summary, report, presentation or interactive site. [Creation guide](hex-helper/README.md#create-a-brief-report-or-presentation) |
| Check performance | Open **AI Market → GPU & runtime → Test GPU**. Use **Live caption check** to [test translation separately](hex-helper/README.md#check-a-caption-model-before-opening-a-video). |

### What stays on your computer

Local Whisper and the bundled Mac text server can run offline once the models are on disk. Hugging Face search and downloads, online research and cloud model requests use the network. Review the selected provider and material before sending. Computer audio can include sound from other apps. Get permission before recording other people.

[Privacy and storage](hex-helper/README.md#privacy-and-maintenance) · [Caption style](hex-helper/README.md#caption-appearance) · [Stopping captions](hex-helper/README.md#stopping-captions) · [OpenCode and MCP](hex-helper/README.md#opencode-and-other-mcp-clients)

## Türkçe

**Yeni dosyaları harici diske kaydetmek için** diski bağla. **AI Market → Depolama → Çıktılar → Klasör seç** ile yazılabilir bir klasör seç ve **Bu klasörü kullan** düğmesine bas. Yeni transkriptler, çeviriler, raporlar, sunumlar, HTML sayfaları ve toplu işlem çıktıları buraya kaydedilir. Tek bir dışa aktarımda farklı bir klasör de seçebilirsin.

**Model klasörünü getir** ile modeller ve çıktılar için aynı klasörü kullanabilirsin. **Varsayılana dön** önceki kayıt konumunu geri getirir. Eski dosyaların yerinde kalır. Geçmiş veritabanı ve ayarlar bilgisayarda tutulur. Diski çıkarmadan önce kayıtları ve dosya işlemlerini bitir. Yeniden bağladıktan sonra **Yenile**’ye bas.

**Harici diskteki modelleri kullanmak için** SSD veya USB diski bağla. **AI Market → Depolama → Modeller → Klasör seç** ile diskte bir klasör seçip **Bu klasörü kullan** düğmesine bas. Hex Helper klasördeki modelleri bulur ve yeni Whisper, GGUF ve çeviri modellerini oraya indirir.

**Yerel modelleri kopyala** ile daha önce indirdiğin Whisper ve GGUF dosyalarını diske kopyalayabilirsin. Hex Helper kopyaları doğrular ve asıllarını korur. AI Market’ten harici diskteki kopyayı seç. Diski yeniden bağladığında **Yenile**’ye bas. **Varsayılana dön** ile sonraki indirmeleri tekrar bilgisayara kaydedebilirsin.

**Linux’ta Flatpak** kullanıyorsan [seçtiğin klasöre erişim izni ver](hex-helper/PORTABLE.md#external-model-storage) ve uygulamayı yeniden başlat.

**M serisi Mac** için [tek satırlık kurulum komutu](#install-or-update-in-one-line) ilk kurulumda ve güncellemede aynıdır. Açık kaydı ve altyazıları bitirip Hex Helper’ı kapat. Kurucu yeni uygulamayı doğruladıktan sonra sana ait eski sürümleri kaldırır. İndirdiğin modeller, ayarların ve kayıtların korunur.

**Yüzen altyazı için** üst çubukta **Altyazı**’ya tıkla veya **Option+C** tuşlarına bas. Metni görmek için kaydı başlat ya da arşivden bir kayıt aç. Ayrı pencere açılamazsa altyazı ana ekranda bir panel olarak görünür. **↑** veya **↓** ile paneli taşı. Altyazıyı kapatınca kayıt devam eder. Tarayıcı ayarını değiştirmen gerekmez.

**Türkçe konuşmalar için** AI Market → Model ekle → **Türkçe konuşma** yolunu izle. **Turbo** düğmesiyle listeyi daralt. **Whisper Large v3 Turbo · Q5** satırında **İndir ve kullan** seç. Kuruluysa **Modeli kullan** yeterli. Bu işlem konuşma dilini Türkçe yapar. Dili modelin belirlemesi için **Konuşma dili → Otomatik algıla** seç.

![AI Market içinde Türkçe konuşma filtresiyle listelenen üç Turbo modeli](docs/whisper-tr.png)

**Whisper ara** kutusu 33 modeli çevrimdışı süzer. **Hugging Face’te ara** ile çevrimiçi arama yapabilirsin. Doğrudan İngilizceye çeviri için **Large v3 Q5** veya **Medium Q5** seç.

**GGUF yaması · Ana model gerekli** uyarısı alırsan **Tam model bul** seçeneğini kullan. `patch-all-5.gguf` gibi bir yama tek başına çalışmaz. Hex Helper yamayı diskte bırakır.

**AI Market → Model bul → Bu bilgisayarda → Yerinde kullan** ile mevcut GGUF dosyanı aç. Yeni bir model için **İnternette ara · Hugging Face → Ara ve öner → Kur ve kullan** yolunu izle. Hex Helper modeli doğrulayıp kendi motoruyla başlatır ve Asistan ile Üret için seçer. Jan veya LM Studio kurman gerekmez.

[Mac için Türkçe kılavuz](BASLA.txt) · [Linux kurulumu](#linux) · [Windows kurulumu](#windows)

## Development and release history

Apple Silicon and Linux share the **0.12.16** engine. See the [Mac build guide](hex-helper/macos/README.md#build-or-install-from-source) and the [Linux release branch](https://github.com/Tihulu/Hex-Helper/tree/linux-0.12.16). The Windows binary is still the [0.12.6 preview](https://github.com/Tihulu/Hex-Helper/releases/tag/v0.12.6).

[Desktop manual](hex-helper/README.md) · [Verification](hex-helper/README.md#verification) · [Earlier release notes](https://github.com/Tihulu/Hex-Helper/blob/a32c307a898227174ebd5c8c639f00b12182b63c/README.md#0126--creation-studio) · [All releases](https://github.com/Tihulu/Hex-Helper/releases) · [AGPL-3.0-only](LICENSE)

<details>
<summary>Maintaining the Linux installer</summary>

After committing source changes, run `python3 scripts/pin-installers.py --revision FULL_SOURCE_COMMIT_SHA` and commit both generated installer scripts. Run `python3 scripts/pin-installers.py --check` to verify the tracked sources, hashes, manifest and version.

</details>
