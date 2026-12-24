#!/bin/bash
# SPDX-License-Identifier: AGPL-3.0-only
# Exercise the packaged AI Market, including a download above the old 540 MB limit.
set -euo pipefail
app=${1:?Pass the path to Hex Helper.app}
engine="$app/Contents/MacOS/hex-helper"
decoder="$app/Contents/Helpers/whisper-cli-metal"
test -x "$engine"
test -x "$decoder"
lipo "$decoder" -verify_arch arm64
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
export HOME="$tmp/Whisper test profile"
mkdir -p "$HOME"
# Use the existing short spoken English test clip from the exact whisper.cpp
# release used in the bundle. This fixture stays outside the distributed app.
curl -q --proto '=https' --proto-redir '=https' -fsSL --retry 3 --max-time 60 \
  https://raw.githubusercontent.com/ggml-org/whisper.cpp/d1be6fde11ac6e0407606b4e42fe72d34add8037/samples/jfk.wav \
  -o "$HOME/speech.wav"
(cd "$HOME" && echo '59dfb9a4acb36fe2a2affc14bacbee2920ff435cb13cc314a08c13f66ba7860e  speech.wav' | shasum -a 256 -c -)
# Google FLEURS, Turkish development set (CC BY 4.0). Read only the
# prefix containing our fixture. No test recording ships in the DMG.
curl -q --proto '=https' --proto-redir '=https' -fsSL --retry 3 --max-time 150 \
  --range 0-4194303 --max-filesize 198683867 \
  https://huggingface.co/datasets/google/fleurs/resolve/70bb2e84b976b7e960aa89f1c648e09c59f894dd/data/tr_tr/audio/dev.tar.gz \
  -o "$HOME/tr-first.tar.gz"

python3 -u - "$engine" "$decoder" <<'PY'
import contextlib, ctypes, hashlib, http.client, json, os, re, subprocess, sys, tarfile, time, wave
from pathlib import Path

engine, decoder = [Path(p).resolve() for p in sys.argv[1:]]
home = Path.home().resolve()
env = dict(HOME=str(home), XDG_RUNTIME_DIR=str(home), PATH="/usr/bin:/bin:/usr/sbin:/sbin",
           LANG="en_US.UTF-8")
discovery = home / "hex-helper-run/engine.json"
model_id = "large-v3-turbo-q5"
library = home.parent / "Model SSD Örnek"
library.mkdir()
model = library / "models/ggml-large-v3-turbo-q5_0.bin"
sha256 = "394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2"
size = 574041195
auth = None

with tarfile.open(home / "tr-first.tar.gz", mode="r|gz") as archive:
    for member in archive:
        if member.name == "dev/10005228519380753710.wav":
            assert member.isfile() and member.size == 1075258
            wav = archive.extractfile(member).read()
            assert hashlib.sha256(wav).hexdigest() == "dd59d619f546fcfa8eaca0e1ed06ab98dcc978e28bc657577c814772ead16e67"
            (home / "tr-source.wav").write_bytes(wav)
            break
    else:
        raise RuntimeError("Missing Turkish fixture")
subprocess.run([decoder.parent / "ffmpeg", "-nostdin", "-v", "error", "-i", "tr-source.wav",
                "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", "tr.wav"],
               env=env, cwd=home, check=True, timeout=30)

def api(op, expected=200, **args):
    with contextlib.closing(http.client.HTTPConnection("127.0.0.1", auth["port"], timeout=45)) as c:
        c.request("POST", "/api/" + op, json.dumps(args), {
            "Content-Type": "application/json", "Authorization": "Bearer " + auth["token"]})
        response = c.getresponse()
        data = json.load(response)
        if response.status != expected:
            raise RuntimeError(f"{op}: HTTP {response.status}, {data.get('error', '')}")
        return data

def catalog(media):
    return {i["id"]: i for i in media["market"]["items"] if i["speech"]}

def install():
    transfer = api("whisper-market", action="install", id=model_id, allowInstall=True)
    job = transfer["transferId"]
    deadline = time.monotonic() + 900
    while transfer["running"]:
        assert 0 <= transfer["received"] <= size and transfer["size"] == size
        if time.monotonic() >= deadline:
            api("whisper-market", action="cancel", transferId=job)
            raise RuntimeError("Whisper download timed out")
        time.sleep(0.5)
        transfer = api("whisper-market", action="status")
        assert transfer["transferId"] == job
    if transfer.get("error"):
        raise RuntimeError(transfer["error"])
    result = transfer["result"]
    assert Path(result["path"]) == model
    return result

proc = subprocess.Popen([engine, "engine"], env=env, cwd=home)
try:
    for _ in range(300):
        if proc.poll() is not None:
            raise RuntimeError("The bundled engine exited before startup")
        if discovery.exists():
            auth = json.loads(discovery.read_text())
            break
        time.sleep(0.1)
    if auth is None:
        raise RuntimeError("No engine discovery data in the isolated user profile")

    storage = api("model-storage", action="set", path=str(library))
    assert storage["writable"] and Path(storage["path"]).samefile(library)
    library = Path(storage["path"])
    model = library / "models" / model.name
    items = catalog(api("media")["media"])
    assert {"tiny-q5", "base", "small", "medium", "large-v3", model_id} <= items.keys()
    assert items["tiny-q5"]["installed"] and not items[model_id]["installed"]
    assert items[model_id]["size"] == size and items[model_id]["sha"] == sha256
    assert items[model_id]["turbo"] and not items[model_id]["translate"]
    assert items["large-v3"]["translate"]
    for attempt in range(3):
        try:
            hub = api("whisper-market", action="search", query="ggerganov/whisper.cpp", allowSearch=True)
            break
        except (RuntimeError, OSError, http.client.HTTPException):
            if attempt == 2:
                raise
            print("Retrying Hugging Face model metadata request…")
            time.sleep(3 * (attempt + 1))
    assert any(i["id"] == model_id and i["sha"] == sha256 for i in hub["items"])
    print("Hugging Face search matched the catalog's pinned Turbo Q5 model.")
    api("whisper-market", expected=400, action="install", id=model_id)
    assert not model.exists()
    print(f"Found {len(items)} Whisper options. A download without confirmation was rejected.")
    result = install()
    assert not result["reused"] and model.stat().st_size == size
    assert not (home / "Library/Application Support/jarvis/hex-helper/models" / model.name).exists()
    digest = hashlib.sha256()
    with model.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            digest.update(chunk)
    assert digest.hexdigest() == sha256
    print(f"AI Market downloaded and verified {model.name} ({size} bytes).")

    media = api("media")["media"]
    item = catalog(media)[model_id]
    entry = next(m for m in media["models"] if Path(m["id"]) == model)
    assert item["installed"] and item["ready"] and item["key"] == entry["key"]
    assert entry["kind"] == "ggml" and entry["cpu"] and not entry["coreml"]
    assert not entry["english"], "Turbo must not offer direct Whisper translation"
    api("preferences", settings=dict(speech="media", mediaModel=entry["id"], appleEncoder="auto", language="tr"))
    prefs = api("preferences", settings={})
    assert prefs["mediaModel"] == entry["id"] and prefs["language"] == "tr"
    before = model.stat()
    assert install()["reused"]
    after = model.stat()
    assert (before.st_ino, before.st_mtime_ns) == (after.st_ino, after.st_mtime_ns)
    print("Selected Turbo for transcription and reused its existing file unchanged.")

    # Use the same short-window CLI options as browser captions. Silence tests
    # compatibility and runtime selection without recording anyone.
    with wave.open(str(home / "probe.wav"), "wb") as w:
        w.setparams((1, 2, 16000, 0, "NONE", ""))
        w.writeframes(bytes(32000))
    metal = ctypes.CDLL("/System/Library/Frameworks/Metal.framework/Metal")
    metal.MTLCreateSystemDefaultDevice.restype = ctypes.c_void_p
    gpu = bool(metal.MTLCreateSystemDefaultDevice())
    cmd = [decoder, "-m", model, "-f", "probe.wav", "-l", "tr", "-otxt", "-of", "probe",
           "-ac", "320", "-bs", "3", "-bo", "3", "-nf", "-t", "3", "-ojf"]
    if not gpu:
        cmd.append("-ng")
        env["GGML_METAL_DEVICES"] = "0"
    run = subprocess.run(cmd, env=env, cwd=home, stdout=subprocess.PIPE,
                         stderr=subprocess.STDOUT, text=True, timeout=180)
    if run.returncode or not (home / "probe.json").is_file():
        raise RuntimeError("Turbo decode failed: " + run.stdout[-1800:])
    result = json.loads((home / "probe.json").read_text())
    assert result["model"]["multilingual"] and isinstance(result["transcription"], list)
    if gpu:
        assert re.search(r"whisper_backend_init(_gpu)?: using (Metal|MTL)[0-9]* backend",
                         run.stdout, re.I), run.stdout[-1800:]
    print("Whisper Large v3 Turbo Q5 decoded silence with the bundled",
          "Metal" if gpu else "CPU", "backend.")
    speech = [decoder, "-m", model, "-f", "speech.wav", "-l", "en", "-otxt",
              "-of", "spoken", "-t", "3"]
    if not gpu:
        speech.append("-ng")
    run = subprocess.run(speech, env=env, cwd=home, stdout=subprocess.PIPE,
                         stderr=subprocess.STDOUT, text=True, timeout=180)
    if run.returncode or not (home / "spoken.txt").is_file():
        raise RuntimeError("English fixture failed: " + run.stdout[-1800:])
    transcript = (home / "spoken.txt").read_text().lower()
    assert "country" in transcript and "ask" in transcript, "Expected words absent from the sample"
    print("Turbo Q5 recognized the expected words in the upstream spoken English sample.")
    for language in ("auto", "tr"):
        stem = "turkish-" + language
        speech = [decoder, "-m", model, "-f", "tr.wav", "-l", language, "-ojf",
                  "-otxt", "-of", stem, "-t", "3"]
        if not gpu:
            speech.append("-ng")
        run = subprocess.run(speech, env=env, cwd=home, stdout=subprocess.PIPE,
                             stderr=subprocess.STDOUT, text=True, timeout=180)
        if run.returncode:
            raise RuntimeError("Turkish fixture failed: " + run.stdout[-1800:])
        output = json.loads((home / (stem + ".json")).read_text())
        assert output["result"]["language"] == "tr", output["result"]
        transcript = (home / (stem + ".txt")).read_text().lower()
        hits = sum(word in transcript for word in ("teknoloji", "sanal", "öğrenci", "müze", "akvaryum"))
        assert hits >= 3, "Missing expected Turkish words"
        print(f"FLEURS Turkish ({language} → tr): {hits}/5 expected terms in the transcript.")
finally:
    if auth and proc.poll() is None:
        with contextlib.suppress(Exception):
            api("shutdown")
    try:
        proc.wait(timeout=15)
    except subprocess.TimeoutExpired:
        proc.kill()
        proc.wait()
        raise
PY
