#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
"""Test the extracted ZIP outside the build tree. No physical audio access."""
import hashlib
import json
import os
from pathlib import Path
import subprocess as sp
import sys
import tempfile
import time
import wave

base = Path(sys.argv[1]).resolve()
version = sys.argv[2]
speech = Path(sys.argv[3]).read_bytes()
if hashlib.sha256(speech).hexdigest() != "59dfb9a4acb36fe2a2affc14bacbee2920ff435cb13cc314a08c13f66ba7860e":
    raise ValueError("Unexpected speech test fixture")
exe = base / "hex-helper.exe"
tools = base / "runtimes"
with tempfile.TemporaryDirectory() as tmp:
    home = Path(tmp) / "Test profile"
    home.mkdir()
    # Hide unrelated developer tools and models. Keep Windows system DLLs.
    env = dict(os.environ, USERPROFILE=str(home), LOCALAPPDATA=str(home / "Local"),
               APPDATA=str(home / "Roaming"), HOME=str(home), TMP=str(home), TEMP=str(home),
               PATH=str(Path(os.environ["SystemRoot"]) / "System32"), HEX_HELPER_NO_LAUNCH="1")

    def run(*cmd):
        return sp.check_output(cmd, cwd=home, env=env, timeout=90)

    def cli(*args):
        return json.loads(run(exe, *args))

    assert run(exe, "--version").decode().strip() == version
    inventory = cli("speech-inventory")
    assert inventory["platform"] == "windows" and inventory["arch"] == "x86_64"
    assert inventory["whisperCPU"]
    model = base / "models/ggml-tiny-q5_1.bin"
    assert any(model.samefile(m["id"]) for m in inventory["models"])
    run(tools / "hex-wasapi.exe", "--self-test")
    wav = home / "Ses kaydı.wav"
    with wave.open(str(wav), "wb") as w:
        w.setparams((2, 2, 48000, 0, "NONE", ""))
        w.writeframes(bytes(48000 * 4))
    raw = run(tools / "ffmpeg.exe", "-nostdin", "-loglevel", "error", "-i", wav,
              "-vn", "-ac", "1", "-ar", "16000", "-f", "s16le", "pipe:1")
    assert raw == bytes(32000)
    # Exercise Whisper with the same mono PCM format as the Rust engine.
    sample = home / "mono.wav"
    with wave.open(str(sample), "wb") as w:
        w.setparams((1, 2, 16000, 0, "NONE", ""))
        w.writeframes(raw)
    run(tools / "whisper-cli-cpu.exe", "-ng", "-m", model, "-f", sample, "-l", "tr",
        "-of", home / "cpu", "-ojf")
    result = json.loads((home / "cpu.json").read_bytes())
    assert result["model"]["multilingual"] and isinstance(result["transcription"], list)
    # Silence above verifies the exact PCM conversion but correctly produces
    # "No speech detected" on import. Use spoken audio for a complete session.
    wav = home / "Konuşma kaydı.wav"
    wav.write_bytes(speech)
    print("Verified the CPU runtime. Checking that start returns JSON and closes its pipe.")
    # Keep the output pipe under test. On Windows check_output can wait forever
    # for EOF during timeout cleanup if a detached engine inherits the writer.
    start = sp.Popen([exe, "start", "--file", wav, "--compute", "cpu", "--speech", "media",
                      "--language", "en"], cwd=home, env=env, stdout=sp.PIPE, stdin=sp.DEVNULL)
    try:
        output, _ = start.communicate(timeout=50)
        assert start.returncode == 0 and isinstance(json.loads(output), dict)
        print("The start pipe closed. Waiting for the imported file to finish.")
        deadline = time.monotonic() + 90
        while True:
            status = cli("status")
            if status["state"] in ("done", "error"):
                break
            if time.monotonic() > deadline:
                raise TimeoutError("File import timed out")
            time.sleep(.25)
        assert status["state"] == "done", status
        assert status["version"] == version
    finally:
        if start.poll() is None:
            start.kill()
            start.wait(timeout=10)
        sp.run([exe, "shutdown"], env=env, cwd=home, timeout=15, stdout=sp.DEVNULL)
        for _ in range(50):
            if not (home / "Local/jarvis/hex-helper/hex-helper-run/engine.json").exists():
                break
            time.sleep(.1)
print("Verified portable Windows CPU speech, WASAPI converter and offline import")
