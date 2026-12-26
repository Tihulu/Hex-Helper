# Hex Helper

Transcribe a recording, caption a browser tab or follow a meeting live. Search the transcript, translate it, or turn it into a report, slide deck or interactive HTML page. Local speech recognition works without a Hex account.

[Apple Silicon](#apple-silicon) · [Linux](#linux) · [Windows](#windows) · [Save to a drive](#external-output-folder) · [Models on a drive](#external-model-storage) · [Whisper](#whisper-on-apple-silicon) · [Local models](#local-models) · [Türkçe](#türkçe) · [Releases](https://github.com/Tihulu/Hex-Helper/releases)

## Cross-platform preview · 0.12.17

[Download Hex Helper 0.12.17](https://github.com/Tihulu/Hex-Helper/releases/tag/v0.12.17) for Windows, macOS or Linux. The three packages share one version and one [SHA-256 list](https://github.com/Tihulu/Hex-Helper/releases/download/v0.12.17/SHA256SUMS). [See the build and installation tests](https://github.com/Tihulu/Hex-Helper/actions/runs/51874580225).

| Platform | Audio capture in 0.12.17 | Package |
| --- | --- | --- |
| Windows x64 | WASAPI microphone and playback loopback, optional DirectShow input | [ZIP](https://github.com/Tihulu/Hex-Helper/releases/download/v0.12.17/Hex-Helper-Windows-x64.zip) and [PowerShell installer](https://github.com/Tihulu/Hex-Helper/releases/download/v0.12.17/install-windows.ps1) |
| Apple Silicon, macOS 13.3+ | Microphone and ScreenCaptureKit system audio | [Native app in a DMG](https://github.com/Tihulu/Hex-Helper/releases/download/v0.12.17/Hex-Helper-0.12.17-arm64.dmg) |
| Linux x86_64 | PipeWire or PulseAudio | [Portable archive](https://github.com/Tihulu/Hex-Helper/releases/download/v0.12.17/Hex-Helper-Linux-x86_64.tar.gz) and [source installer](https://github.com/Tihulu/Hex-Helper/releases/download/v0.12.17/Hex-Helper-0.12.17-install.sh) |

The multilingual Whisper model runs locally. Save models and outputs to separate folders or use one drive. To carry a draft between computers, export the editable JSON project and open it on the other computer. Set model and output folders separately on each computer. The local journal, accounts and settings stay on the original device.

## Apple Silicon

**Hex Helper 0.12.17** for M-series Macs running macOS 13.3 or later. The native app includes Whisper Tiny, Core ML, Metal, FFmpeg and **llama.cpp for local GGUF text models**. No Homebrew, Xcode or separate model server is required.

### Install or update in one line

Save drafts, end recordings and caption sessions, then quit Hex Helper. Run this in Terminal without sudo.

```bash
curl -fsSL https://raw.githubusercontent.com/Tihulu/Hex-Helper/main/install-mac.sh | /bin/bash
```

The [installer](install-mac.sh) verifies the download and the new app before removing older Hex Helper copies and dated app backups you own in the two Applications folders. **Your recordings, settings and downloaded models stay in place.** New installs go to `~/Applications/Hex Helper.app`. A writable copy you own in `/Applications` is updated there.

Prefer Finder? [Download the DMG](https://github.com/Tihulu/Hex-Helper/releases/download/v0.12.17/Hex-Helper-0.12.17-arm64.dmg) and drag **Hex Helper** into **Applications**. Use the Terminal command for automatic cleanup. This preview is ad-hoc signed and has no Apple notarization.

[Mac guide](hex-helper/macos/README.md) · [Mac source](https://github.com/Tihulu/Hex-Helper/tree/v0.12.17) · [Release and SHA-256](https://github.com/Tihulu/Hex-Helper/releases/tag/v0.12.17) · [Upgrade tests](https://github.com/Tihulu/Hex-Helper/actions/runs/51874580225)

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

**0.12.17 · x86_64** · [Portable archive](https://github.com/Tihulu/Hex-Helper/releases/download/v0.12.17/Hex-Helper-Linux-x86_64.tar.gz) · [Flatpak](https://github.com/Tihulu/Hex-Helper/releases/download/v0.12.17/Hex-Helper-Linux-x86_64.flatpak) · [Flatpak setup](hex-helper/PORTABLE.md#standalone-flatpak-preview) · [Release and SHA-256](https://github.com/Tihulu/Hex-Helper/releases/tag/v0.12.17) · [Linux tests](https://github.com/Tihulu/Hex-Helper/actions/runs/51874580225)

For a native install or update, save your work and stop recordings, captions and the LAN server. Run as your regular user.

```bash
curl -fsSL https://raw.githubusercontent.com/Tihulu/Hex-Helper/main/install.sh | bash
```

The [Linux installer](install.sh) verifies the source manifest and builds in your account. It needs Bash, curl, tar, xz, sha256sum and a C compiler. With CMake and a C++ compiler, it also builds Whisper and downloads a starter model on first install. Existing models are preserved.

[Linux setup](hex-helper/INSTALL.md#one-line-linux-install-from-github) · [CUDA and Vulkan](hex-helper/INSTALL.md#gpu-setup-on-linux) · [Brave Flatpak](hex-helper/INSTALL.md#brave-flatpak)

## Windows

**0.12.17 · x64** · [Portable ZIP](https://github.com/Tihulu/Hex-Helper/releases/download/v0.12.17/Hex-Helper-Windows-x64.zip) · [Per-user installer](https://github.com/Tihulu/Hex-Helper/releases/download/v0.12.17/install-windows.ps1) · [Release and SHA-256](https://github.com/Tihulu/Hex-Helper/releases/tag/v0.12.17)

Save your work, quit Hex Helper and run this in PowerShell as your regular user.

```powershell
& ([scriptblock]::Create((Invoke-RestMethod 'https://raw.githubusercontent.com/Tihulu/Hex-Helper/main/install-windows.ps1')))
```

The installer checks the ZIP against the release SHA-256, adds a Start menu shortcut and keeps your previous version. To install offline, download both files and run `.\install-windows.ps1 -ArchivePath .\Hex-Helper-Windows-x64.zip` in their folder. For portable use, extract the full ZIP and run `hex-helper.exe`. The interface opens in your browser.

Choose **Microphone**, **System audio** or both. Select the WASAPI output corresponding to your speakers or headphones. Loopback records every app routed to that device. The release build includes an offline FFmpeg decoder for file import and DirectShow. The Windows preview is unsigned. [Windows setup](hex-helper/PORTABLE.md#first-use)

## External output folder

On all three platforms, connect your drive and create a writable folder such as `Hex Outputs`. In the desktop app open **AI Market → Storage**.

| What you want to save | Where to set it |
| --- | --- |
| New transcripts, archived captions, translations, reports, slides, HTML pages, saved excerpts, WAV clips and file queue results | **Outputs → Choose folder → Use this folder** |
| Models only | [Models → Choose folder → Use this folder](#external-model-storage) |
| Files and models in one writable folder | Set **Models** first. Then choose **Outputs → Fill with model folder → Use this folder**. |

**Check the destination before a long job.** Open **Create → Try example**, select **Offline**, then **Generate draft → Save**. Check **Destination**, click **Save file** and open the path shown next to **Saved**. Changing the destination here leaves the storage setting intact. An open draft can remember its last destination.

Existing files stay where they are. The history database retains transcript text on the computer. Settings and credentials also stay on the computer. Downloads from the remote studio use the browser’s download location.

**If the drive disconnects**, Hex Helper blocks new writes to that folder. Reconnect it and select **Refresh**. If the mount path changed, choose the folder again. **Restore default** brings back the previous local destination. Keep the hidden `.hex-helper-outputs` file in the folder. Finish recordings and queued jobs before ejecting the drive.

[Storage details and CLI options](hex-helper/README.md#save-outputs-to-an-external-drive) · [Flatpak folder access](hex-helper/PORTABLE.md#external-model-storage) · [Mac folder examples](hex-helper/macos/README.md#external-ssd-or-usb-drive)

## External model storage

1. In **AI Market → Storage → Models**, select **Choose folder** and **Use this folder**. A writable folder can receive new Whisper, GGUF, Argos, NLLB and MADLAD downloads. A read-only folder can supply existing models.
2. Use **Copy local models** to copy Whisper and GGUF files downloaded by Hex Helper. The app verifies the copies and keeps the originals. [Check which files are included](hex-helper/README.md#store-models-on-an-external-drive).
3. For Whisper, open **Local models**, choose the entry marked **Selected folder** and click **Use selected models**. For GGUF, open **Find models → On this computer** and select **Use in place** for the copy on the drive.

Stop sessions, transfers and any model server using the drive before ejecting it. Flatpak users can [grant access to each selected folder](hex-helper/PORTABLE.md#external-model-storage) and restart Hex Helper.

## Local models

**Whisper** transcribes speech. A **GGUF chat model** can answer questions about the transcript and draft documents. You can start transcribing without downloading a chat model.

On **Apple Silicon 0.12.17**, open **AI Market → Find models**.

| What you have | What to select |
| --- | --- |
| A model downloaded in Hex Helper | **On this computer → Use in place**. Confirm to open the existing file without downloading it again. |
| A GGUF in another folder | Enter its folder, select **Scan GGUF files**, then **Use in place**. |
| A new model from Hugging Face | **Find online · Hugging Face → Search & recommend**. Check the publisher and license. **Install & use** downloads, verifies and starts the model. **Install separately** downloads only. |

Hex Helper starts its own server on this Mac and selects the model in **Assistant** and **Create**. Use **Create → Stop managed server** to free memory and keep the file. If you see the older prompt to install `llama-server`, [update the Mac app](#install-or-update-in-one-line) and reopen the model.

**GGUF patch · Needs a base model** means the file contains only part of a model. Choose **Find a complete model** to look for a standalone GGUF. The original patch stays on disk.

The [Apple Silicon test](https://github.com/Tihulu/Hex-Helper/actions/runs/51671706928) loaded **Qwen3-VL 8B Instruct Q4_K_M**, answered a question about a transcript and stopped the server. This integration accepts **text only**. The app includes the server. You choose and download the model separately.

For **Linux and Windows**, direct GGUF loading requires `llama-server` on PATH. You can also use a running Jan, LM Studio or Ollama server. [Model setup](hex-helper/README.md#find-models-and-repair-translation)

## First session

| Task | Where to start |
| --- | --- |
| Transcribe audio or video | Choose **Import** and open a file. Hex Helper processes the audio track. [File queue](hex-helper/README.md#file-queue-and-shared-model-connection) |
| Capture a meeting | Use **Meeting** for separate microphone and computer audio tracks. [Meeting setup](hex-helper/README.md#meeting-captions) |
| Caption a browser tab | Open Hex Helper once, then [load the Brave or Firefox add-on](hex-helper/PORTABLE.md#browser-add-ons). After updates, reload the add-on and refresh the video tab. |
| Translate Turkish speech into English | Select **Spoken language → Turkish**, **Target languages → EN** and **Whisper → English** in the add-on. Leave **Also show the original** off for English only. [Caption settings](hex-helper/README.md#turkish-speech-with-english-captions) |
| Edit audio from a transcript | In **History**, choose a timed session and select **Export → JSON** or **SRT** when available. In [Voice Map](https://github.com/Tihulu/voice-map#transcript-and-hex-helper), select the matching recording and choose **Transcript → Import Hex JSON, SRT or VTT**. |
| Find a line | Press **Ctrl+F** or **⌘F** in the transcript. Use **Enter** and **Shift+Enter** to move between matches. **Esc** clears the filter. |
| Create a document | Open **Create** and choose a summary, report, presentation or interactive site. [Creation guide](hex-helper/README.md#create-a-brief-report-or-presentation) |
| Check performance | Open **AI Market → GPU & runtime → Test GPU**. Use **Live caption check** to [test translation separately](hex-helper/README.md#check-a-caption-model-before-opening-a-video). |

### What stays on your computer

Local Whisper and the bundled Mac text server can run offline once the models are on disk. Hugging Face search and downloads, online research and cloud model requests use the network. Review the selected provider and material before sending. Computer audio can include sound from other apps. Get permission before recording other people.

[Privacy and storage](hex-helper/README.md#privacy-and-maintenance) · [Caption style](hex-helper/README.md#caption-appearance) · [Stopping captions](hex-helper/README.md#stopping-captions) · [OpenCode and MCP](hex-helper/README.md#opencode-and-other-mcp-clients)

## Türkçe

**Hex Helper 0.12.17** sürümünü [Windows x64](#windows), [Apple Silicon Mac](#apple-silicon) veya [Linux x86_64](#linux) için yukarıdaki tek satırlık komutlarla kurabilirsin. [İndirme sayfasında](https://github.com/Tihulu/Hex-Helper/releases/tag/v0.12.17) tüm paketler ve SHA-256 değerleri var. Windows’ta kurmadan çalıştırmak için ZIP’in tamamını açıp `hex-helper.exe` dosyasını çalıştır. Sistem sesini almak için WASAPI listesinden kullandığın kulaklık veya hoparlörü seç. Bu çıkışa ses gönderen tüm uygulamalar kayda girer.

### Harici diske kaydetme

Windows, Apple Silicon Mac ve Linux’ta **AI Market → Depolama** bölümünü aç. Diski bağlayıp yazma iznin olan bir klasör oluştur.

| Amaç | İzlenecek yol |
| --- | --- |
| Yeni transkriptleri, çevirileri, raporları, sunumları, HTML sayfalarını, WAV kesitlerini ve toplu işlem sonuçlarını diske kaydetmek | **Çıktılar → Klasör seç → Bu klasörü kullan** |
| Modelleri harici diskten çalıştırmak veya yeni modelleri oraya indirmek | **Modeller → Klasör seç → Bu klasörü kullan** |
| Çıktıları ve modelleri aynı klasörde tutmak | Önce yazılabilir model klasörünü seç. Ardından **Çıktılar → Model klasörünü getir → Bu klasörü kullan** yolunu izle. |

İlk kayıt öncesinde **Üret → Örnek yükle** ile hedef klasörü deneyebilirsin. **Çevrimdışı** seçeneğiyle **Taslağı oluştur → Kaydet** düğmelerine bas. **Hedef klasör** alanını kontrol edip **Dosyayı kaydet**'e tıkla. Açık taslak son kullandığın klasörü hatırlayabilir.

**Yerel modelleri kopyala** ile daha önce indirdiğin Whisper ve GGUF modellerinin doğrulanmış kopyalarını oluşturabilirsin. Asıl dosyalar yerinde kalır. Whisper için **Yerel modeller** bölümünde **Seçili klasör** etiketli modeli seçip **Seçili modelleri kullan**'a bas. GGUF için **Model bul → Bu bilgisayarda → Yerinde kullan** yolunu izle.

Diski çıkarmadan önce kayıtları bitir, indirmeler ve toplu işlemler tamamlanınca diski kullanan model sunucusunu durdur. Disk bağlantısı kesilirse o klasöre kayıt durur. Diski yeniden bağlayıp **Yenile**'ye bas. Klasörün yolu değiştiyse yeniden seç. **Varsayılana dön** önceki kayıt konumunu geri getirir. Eski dosyalar taşınmaz. Geçmişteki transkript metinleri, ayarlar ve hesap bilgileri bilgisayarda kalır.

**Linux'ta Flatpak** kullanıyorsan [seçtiğin her klasöre erişim izni ver](hex-helper/PORTABLE.md#external-model-storage) ve uygulamayı yeniden başlat.

### Kurulum ve Türkçe konuşma tanıma

**M serisi Mac** için [tek satırlık kurulum komutu](#install-or-update-in-one-line) ilk kurulumda ve güncellemede aynıdır. Açık kaydı ve altyazıları bitirip Hex Helper’ı kapat. Kurucu yeni uygulamayı doğruladıktan sonra sana ait eski sürümleri kaldırır. İndirdiğin modeller, ayarların ve kayıtların korunur.

**Yüzen altyazı için** üst çubukta **Altyazı**’ya tıkla veya **Option+C** tuşlarına bas. Metni görmek için kaydı başlat ya da arşivden bir kayıt aç. Ayrı pencere açılamazsa altyazı ana ekranda bir panel olarak görünür. **↑** veya **↓** ile paneli taşı. Altyazıyı kapatınca kayıt devam eder. Tarayıcı ayarını değiştirmen gerekmez.

**Türkçe konuşmalar için** AI Market → Model ekle → **Türkçe konuşma** yolunu izle. **Turbo** düğmesiyle listeyi daralt. **Whisper Large v3 Turbo · Q5** satırında **İndir ve kullan** seç. Kuruluysa **Modeli kullan** yeterli. Bu işlem konuşma dilini Türkçe yapar. Dili modelin belirlemesi için **Konuşma dili → Otomatik algıla** seç.

![AI Market içinde Türkçe konuşma filtresiyle listelenen üç Turbo modeli](docs/whisper-tr.png)

**Whisper ara** kutusu 33 modeli çevrimdışı süzer. **Hugging Face’te ara** ile çevrimiçi arama yapabilirsin. Doğrudan İngilizceye çeviri için **Large v3 Q5** veya **Medium Q5** seç.

**GGUF yaması · Ana model gerekli** uyarısı alırsan **Tam model bul** seçeneğini kullan. `patch-all-5.gguf` gibi bir yama tek başına çalışmaz. Hex Helper yamayı diskte bırakır.

**M serisi Mac’te** mevcut GGUF dosyanı **AI Market → Model bul → Bu bilgisayarda → Yerinde kullan** ile aç. Yeni bir model için **İnternette ara · Hugging Face → Ara ve öner → Kur ve kullan** yolunu izle. Hex Helper modeli doğrulayıp kendi motoruyla başlatır ve Asistan ile Üret için seçer. Jan veya LM Studio kurman gerekmez.

**Voice Map ile düzenlemek için** zaman damgalı bir kaydı **Geçmiş** bölümünden seç. **Dışa aktar** menüsünde JSON veya varsa SRT biçimini seç. [Voice Map](https://github.com/Tihulu/voice-map#türkçe) içinde aynı ses dosyasını seçip **Transcript → Import Hex JSON, SRT or VTT** ile altyazıyı aç.

[Mac için Türkçe kılavuz](BASLA.txt) · [Linux kurulumu](#linux) · [Windows kurulumu](#windows)

## Development and release history

[Build from source](hex-helper/PORTABLE.md#existing-installations-and-source-builds) · [Mac build guide](hex-helper/macos/README.md#build-or-install-from-source) · [Cross-platform checks](.github/workflows/release.yml)

The `cross-platform-*` branches run package tests without publishing. On the main branch the final job creates a prerelease only after the combined checks pass. Look for the version-specific installers and `SHA256SUMS` in its assets. The Windows package includes a CPU runtime. Extra GPU backends depend on the build tools and the destination drivers.

[Desktop manual](hex-helper/README.md) · [Verification](hex-helper/README.md#verification) · [Earlier release notes](https://github.com/Tihulu/Hex-Helper/blob/a32c307a898227174ebd5c8c639f00b12182b63c/README.md#0126--creation-studio) · [All releases](https://github.com/Tihulu/Hex-Helper/releases) · [AGPL-3.0-only](LICENSE)

<details>
<summary>Maintaining the Linux installer</summary>

After committing source changes, run `python3 scripts/pin-installers.py --revision FULL_SOURCE_COMMIT_SHA` and commit both generated installer scripts. Run `python3 scripts/pin-installers.py --check` to verify the tracked sources, hashes, manifest and version.

</details>
