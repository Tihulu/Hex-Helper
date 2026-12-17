# Hex Helper 0.10.2

Independent desktop speech, translation and document studio, with optional browser captions. Hex CLI and Media Center are optional model sources, not requirements. This repository is the new upstream.

## Linux x86_64 · Tek komutla kurulum

```bash
curl -fsSL https://raw.githubusercontent.com/Tihulu/Hex-Helper/main/install.sh | bash
```

Önce açık kaydı bitir, altyazıları kaydet ve durdur. Betik kodu doğrular ve kullanıcı hesabında derler. Sistem paketlerini değiştirmez. Bash, curl, tar, xz, sha256sum ve C derleyicisi gerekir. Mevcut ses modeli korunur. CMake ve C++ varsa ilk kurulumda Whisper ve küçük bir model de hazırlanır. Kurulumdan sonra `brave://extensions` üzerinden Hex Helper’ı yeniden yükle ve video sekmesini yenile. İlk kurulumda geliştirici modunu açıp paketlenmemiş eklenti klasörünü seç.

**Aa Görünüm** ile yazı tipini, puntoyu, kalınlığı, gölgeyi veya konturu, renkleri, yazı ve arka plan opaklığını ve videodaki konumu ayarla. Masaüstünde **Aa · Altyazı görünümü** veya yüzen pencerede **Aa** düğmesini kullan. Kısa ağ kesintilerinde daha fazla tampon için **10 sn** seçeneğini dene.

## İngilizce altyazıda GPU kurulumu

Eski sürümde **CPU · GPU unavailable · Auto · runtime failed** gördüysen önce altyazıları durdur, kayıtlarını kaydet ve şu komutu çalıştır.

```bash
curl -fsSL https://raw.githubusercontent.com/Tihulu/Hex-Helper/main/install.sh | HEX_HELPER_BUILD_GPU=1 bash
```

Betik kurulu modelleri korur ve yerel motoru Türkçe → İngilizce ayarlarıyla dener. Çalışan GPU motoru varsa derlemeyi atlar. Gerekirse uyumlu CUDA araçlarını, ardından Vulkan'ı dener. Derleme için Make ve C++ gerekir. CMake yoksa doğrulanmış geçici bir kopyasını kullanır. Ekran kartı sürücüsünü değiştirmez. Bu işlem birkaç dakika sürebilir.

Son kontrolde **PASS** ile birlikte **GPU · CUDA** veya **GPU · Vulkan** görmen gerekir. Brave'de eklentiyi yeniden yükle, video sayfasını yenile ve sürümün **0.10.2** olduğunu kontrol et. Sonra **AI Market → GPU ve motor → EN dene** ile aynı testi tekrarlayabilirsin. Terminalden `~/.local/bin/hex-helper gpu-check --english` komutu da çalışır. Test üç saniyelik yapay bir sinyal kullanır. Mikrofonu açmaz ve çeviri doğruluğunu ölçmez.

## Gecikmeli oynatmada ses

The earlier 0.9.x playback fix, retained in 0.10.2, tabanlı tarayıcılarda 6, 10 ve 16 saniyelik oynatma sırasında duyulabilen düzenli tıklamaları giderir. Oynatıcı, kendi kaydettiği Opus paketlerini ses örneği sayısına göre art arda yerleştirir ve görüntü karelerini aynı zaman çizelgesine uyarlar. Güncellemeden sonra eklentide **0.10.2** yazdığını kontrol et. Gecikme ayarını değiştirmen gerekmez.

## Türkçe videoda yalnız İngilizce altyazı

Hedef dillerin yanındaki **EN** düğmesini seç. Üstteki EN / TR düğmeleri panel dilini değiştirir. Konuşma dili için **Türkçe**, çeviri için **Whisper → İngilizce** ve oynatma için **10 sn** ile başla. Çok dilli Whisper doğrudan İngilizce üretir. İki dili birlikte görmek istediğinde **Özgün metni de göster** seçeneğini aç. Önceki sürümden geçişte bu seçenek bir kez kapatılır.

**AI · Senk.** panelindeki **Rahat** seçeneği uzun cümlelere daha fazla okuma süresi tanır. Ses önce geliyorsa kaydırıcıyı **Daha erken** yönüne al. Gecikmeli oynatmada ±3 saniye ayar yapılabilir. Canlı tanımada sonuç gelmeden altyazı gösterilemez. Oynatıcının hazır altyazıları kendi zamanlarını izler.

## AI Market ve GPU

Masaüstü Hex Helper içinde **AI Market** ekranından kurulu konuşma ve çeviri modellerini kontrol et. Media Center isteğe bağlıdır. Hex Helper, uyumlu modelleri mevcut yerinden kullanır. Farklı bir klasör için motoru başlatırken `HEX_HELPER_MODELS` değişkenine mutlak yolu ver. **Model ekle** ile Whisper veya Argos dil çiftlerini seçebilirsin. Bağımsız Argos, Python ortamını ilk etkinleştirmede hazırlar ve CPU’da çalışır.

**GPU ve motor** ekranında önce donanımı ve motorları kontrol et, ardından **GPU’yu dene** ile seçili konuşma modelini test et. Linux x86_64 üzerinde **Derle** seçeneği kurulu CUDA araçlarını ve ardından Vulkan’ı dener. Sürücü kurulumu yapmaz. **Sadece GPU** modunda doğrulanamayan hızlandırma hata olarak görünür. **Otomatik** modda işlemciye geçilebilir.

## Altyazıyı durdurma

**Altyazıyı durdur** seçili sekmenin ses yakalamasını, bekleyen ses parçalarını ve Hex Helper’ın o sekme için başlattığı konuşma ve çeviri işlemlerini sonlandırır. Yazılar **Kaydet** düğmesi için sekmede kalır. Diğer sekmeler ve masaüstü motoru çalışabilir.

Brave Flatpak bağlantısında `~/.local/bin/hex-helper status` çıktısındaki `captionSessions` açık oturum sayısıdır. Son sekmeyi durdurduğunda bu sayı sıfıra iner. Bağımsız bir model sunucusu kendi belleğini yönetir. Durum sayacı ekran kartı belleğini ölçmez.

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
