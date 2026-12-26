# SPDX-License-Identifier: AGPL-3.0-only
"""Offline tests of the real desktop engine, with a separate model filesystem when available."""
import http.client
import json
import os
from pathlib import Path
import shutil
import struct
import subprocess
import sys
import tempfile
import time
import unittest


ROOT = Path(__file__).resolve().parents[1]
WINDOWS = sys.platform == "win32"
BINARY = Path(os.environ.get("HEX_TEST_BIN", ROOT / "target/debug" /
                             ("hex-helper.exe" if WINDOWS else "hex-helper"))).resolve()
MARKER = ".hex-helper-models"
# Valid headers for discovery. These fixtures never enter a model runtime.
SPEECH = b"lmgg" + struct.pack("<13I", 51865, 1500, 384, 6, 4, 448, 384, 6, 4, 80, 1, 80, 201) + bytes(1 << 20)
CHAT = struct.pack("<4sIQQ", b"GGUF", 3, 1, 1) + bytes(1 << 20)


def models(root, managed=False):
    speech = (root / "models" if managed else root) / "ggml-tiny.bin"
    chat = (root / "text-models" if managed else root) / "Demo-Q4_K_M.gguf"
    for path, content in [(speech, SPEECH), (chat, CHAT)]:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(content)
    return speech, chat


def link_directory(link, target):
    try:
        link.symlink_to(target, target_is_directory=True)
    except OSError as error:
        if WINDOWS and getattr(error, "winerror", None) == 1314:
            raise unittest.SkipTest("This Windows account cannot create symbolic links") from error
        raise


@unittest.skipUnless(sys.platform in ("linux", "darwin", "win32"), "Desktop storage layouts")
class ModelStorage(unittest.TestCase):
    def setUp(self):
        profile = tempfile.TemporaryDirectory()
        self.addCleanup(profile.cleanup)
        self.home = Path(profile.name).resolve() / "Isolated home"
        self.home.mkdir()
        shm = Path("/dev/shm")
        separate = (not WINDOWS and shm.is_dir() and os.access(shm, os.W_OK | os.X_OK)
                    and shm.stat().st_dev != self.home.stat().st_dev
                    and shutil.disk_usage(shm).free > (16 << 20))
        volume = tempfile.TemporaryDirectory(dir=shm if separate else None)
        self.addCleanup(volume.cleanup)
        self.drive = Path(volume.name).resolve() / "SSD · Kayıt modelleri"
        self.drive.mkdir()
        self.data = self.home / ("Library/Application Support" if sys.platform == "darwin" else "data") / "jarvis/hex-helper"
        self.env = dict(PATH=os.environ["PATH"], HOME=str(self.home), HEX_HELPER_NO_LAUNCH="1",
                        HEX_HELPER_BINARY=str(BINARY), XDG_DATA_HOME=str(self.home / "data"),
                        XDG_CONFIG_HOME=str(self.home / ".config"), XDG_RUNTIME_DIR=str(self.home / "run"))
        if WINDOWS:
            # Windows uses the profile rather than XDG, including for the engine lock.
            self.env.update(USERPROFILE=str(self.home), LOCALAPPDATA=str(self.home / "data"),
                            APPDATA=str(self.home / "Roaming"), SYSTEMROOT=os.environ["SYSTEMROOT"],
                            TEMP=str(self.home), TMP=str(self.home))
        self.start()

    def start(self):
        self.engine = subprocess.Popen([BINARY, "engine"], env=self.env, stdout=subprocess.DEVNULL)
        self.addCleanup(self.stop, self.engine)
        info = (self.data if WINDOWS else self.home / "run") / "hex-helper-run/engine.json"
        deadline = time.monotonic() + 10
        while not info.exists():
            self.assertIsNone(self.engine.poll(), "Engine exited before discovery")
            self.assertLess(time.monotonic(), deadline, "Engine did not start")
            time.sleep(.025)
        self.session = json.loads(info.read_bytes())
        self.assertEqual(self.api("status")["state"], "idle")

    @staticmethod
    def stop(engine):
        if engine.poll() is None:
            engine.terminate()
            try:
                engine.wait(timeout=5)
            except subprocess.TimeoutExpired:
                engine.kill()
                engine.wait()

    def api(self, operation, expected=200, **args):
        client = http.client.HTTPConnection("127.0.0.1", self.session["port"], timeout=10)
        try:
            client.request("POST", "/api/" + operation, json.dumps(args).encode(), {
                "Content-Type": "application/json", "Authorization": "Bearer " + self.session["token"]})
            response = client.getresponse()
            data = json.loads(response.read())
            self.assertEqual(response.status, expected, data)
            return data
        finally:
            client.close()

    def storage(self, action="status", **args):
        return self.api("model-storage", action=action, **args)

    def inventory(self):
        speech = self.api("media")["media"]["models"]
        chat = self.api("model-market", action="scan", managedOnly=True)["items"]
        # Windows canonical paths may use \\?\ while the original paths do not.
        def normalized(raw):
            if WINDOWS and raw.startswith("\\\\?\\") and raw[5:7] == ":\\":
                raw = raw[4:]
            return Path(raw).resolve()
        return {normalized(m["id"]) for m in speech}, {normalized(m["path"]) for m in chat}

    @unittest.skipUnless(WINDOWS, "Windows drive selector")
    def test_windows_drive_picker_and_unicode_path(self):
        response = self.api("choose", kind="directory", path=str(self.drive))
        self.assertTrue(response["fallback"])
        self.assertIn(self.drive.anchor.upper(), response["drives"])
        self.assertTrue(self.drive.samefile(response["path"]))
        for root in response["drives"]:
            self.assertRegex(root, r"^[A-Z]:\\$")
        listing = self.api("browse", kind="directory", path=str(self.drive.parent))
        self.assertTrue(any(item["name"] == self.drive.name and self.drive.samefile(item["path"])
                            for item in listing["items"]))

    def copy(self):
        job = self.storage("copy")["copy"]
        deadline = time.monotonic() + 10
        while job["running"]:
            self.assertLess(time.monotonic(), deadline, job)
            time.sleep(.025)
            job = self.storage()["copy"]
        return job

    def test_translation_and_faster_whisper_library(self):
        base = self.drive / "translation-pairs/tr-en"
        (base / "model").mkdir(parents=True)
        (base / "model/model.bin").touch()
        (base / "metadata.json").write_text(json.dumps({"from_code":"tr", "to_code":"en"}))
        (base / "sentencepiece.model").touch()
        nllb = self.drive / "translator-models/nllb-600m"
        nllb.mkdir(parents=True)
        turbo = self.drive / "faster-whisper-models/large-v3-turbo"
        turbo.mkdir(parents=True)
        for folder, weight in [(nllb, "model.safetensors"), (turbo, "model.bin")]:
            for filename in ["config.json", "tokenizer.json", weight]:
                (folder / filename).touch()
        self.storage("set", path=str(self.drive))
        media = self.api("media")["media"]
        market = media["market"]
        self.assertTrue(base.samefile(market["files"]["tr-en"]))
        self.assertTrue(nllb.samefile(next(x for x in market["neural"] if x["id"] == "nllb")["path"]))
        if sys.platform == "linux":
            self.assertTrue(any(x["kind"] == "ct2" and turbo.samefile(x["id"]) for x in media["models"]))
        self.storage("set", path="")
        media = self.api("media")["media"]
        self.assertNotIn("tr-en", media["market"]["files"])
        self.assertFalse(any(x["kind"] == "ct2" for x in media["models"]))

    def test_existing_models_restart_and_reset(self):
        speech, chat = models(self.drive)
        mode = self.drive.stat().st_mode
        initial = self.storage()
        self.assertEqual(initial["path"], "")
        self.assertTrue(self.data.samefile(initial["defaultPath"]))
        selected = self.storage("set", path=str(self.drive))
        self.assertTrue(self.drive.samefile(selected["path"]))
        self.assertTrue(selected["available"] and selected["writable"])
        self.assertGreater(selected["freeBytes"], 0)
        self.assertEqual(self.drive.stat().st_mode, mode)
        marker = self.drive / MARKER
        self.assertRegex(marker.read_text(), "^[a-f0-9]{32}$")
        self.api("shutdown")
        self.assertEqual(self.engine.wait(timeout=10), 0)
        self.start()
        self.assertEqual(self.storage()["path"], selected["path"])
        voices, chats = self.inventory()
        self.assertIn(speech.resolve(), voices)
        self.assertIn(chat.resolve(), chats)
        self.assertEqual(self.storage("set", path="")["path"], "")
        voices, chats = self.inventory()
        self.assertNotIn(speech.resolve(), voices)
        self.assertNotIn(chat.resolve(), chats)
        self.assertEqual((speech.read_bytes(), chat.read_bytes()), (SPEECH, CHAT))

    def test_invalid_folders_keep_previous_choice(self):
        before = self.storage("set", path=str(self.drive))
        missing = self.drive.parent / "Missing"
        invalid = self.drive.parent / "Invalid"
        invalid.mkdir()
        marker = invalid / MARKER
        marker.write_text("unrelated file")
        for path in ["relative", missing, marker, invalid, self.home, self.data]:
            with self.subTest(path=path):
                self.storage("set", path=str(path), expected=400)
                self.assertEqual(self.storage()["path"], before["path"])
        self.assertFalse(missing.exists())
        self.assertEqual(marker.read_text(), "unrelated file")

    def test_disconnect_wrong_volume_and_reconnect(self):
        local = models(self.data, managed=True)
        # A conflicting local file also keeps the test offline if a regression
        # routes the download to the default folder instead of rejecting it.
        sentinel = self.data / "models/ggml-small.bin"
        sentinel.write_bytes(b"untouched")
        self.storage("set", path=str(self.drive))
        unplugged = self.drive.with_name("Unplugged")
        self.drive.rename(unplugged)
        for swapped in [False, True]:
            if swapped:
                # Another disk mounted at the same path must not be used, even for discovery.
                self.drive.mkdir()
                foreign = models(self.drive)
            status = self.storage()
            self.assertFalse(status["available"])
            self.assertFalse(status["writable"])
            self.assertTrue(status["error"])
            self.storage("copy", expected=400)
            failure = self.api("market-install", expected=400, id="small")
            self.assertEqual(failure["error"], status["error"])
            self.assertEqual(sentinel.read_bytes(), b"untouched")
            seen = self.inventory()
            for path, found in zip(local, seen):
                self.assertIn(path.resolve(), found)
            if swapped:
                for path, found in zip(foreign, seen):
                    self.assertNotIn(path.resolve(), found)
                self.assertEqual(set(self.drive.iterdir()), set(foreign))
            else:
                self.assertFalse(self.drive.exists())
        self.drive.rename(self.drive.with_name("Other"))
        unplugged.rename(self.drive)
        self.assertTrue(self.storage()["writable"])
        self.assertEqual(self.copy()["copied"], 2)

    @unittest.skipIf(WINDOWS or os.geteuid() == 0, "requires unprivileged POSIX directory modes")
    def test_read_only_library(self):
        external = models(self.drive)
        models(self.data, managed=True)
        self.drive.chmod(0o555)
        self.addCleanup(self.drive.chmod, 0o700)
        status = self.storage("set", path=str(self.drive))
        self.assertTrue(status["available"])
        self.assertFalse(status["writable"])
        for path, found in zip(external, self.inventory()):
            self.assertIn(path.resolve(), found)
        self.storage("copy", expected=400)
        self.assertFalse((self.drive / MARKER).exists())
        self.assertEqual(self.drive.stat().st_mode & 0o777, 0o555)

    def test_copy_does_not_follow_redirected_subfolder(self):
        models(self.data, managed=True)
        other = self.home / "Unrelated"
        other.mkdir()
        link_directory(self.drive / "models", other)
        self.storage("set", path=str(self.drive))
        self.assertTrue(self.copy()["error"])
        self.assertEqual(list(other.iterdir()), [])

    def test_copy_skip_identical_and_reject_same_size_conflict(self):
        local = models(self.data, managed=True)
        targets = [self.drive / path.relative_to(self.data) for path in local]
        selected = self.storage("set", path=str(self.drive))
        self.assertEqual(selected["localCount"], 2)
        self.assertEqual(selected["localBytes"], len(SPEECH) + len(CHAT))
        first = self.copy()
        self.assertFalse(first.get("error"), first)
        self.assertEqual(first["copied"], 2)
        self.assertEqual(first["received"], first["size"])
        for source, target in zip(local, targets):
            self.assertEqual(target.read_bytes(), source.read_bytes())
            self.assertFalse(source.samefile(target))
        second = self.copy()
        self.assertEqual((second["copied"], second["skipped"]), (0, 2))
        conflict = CHAT[:-1] + b"!"
        targets[1].write_bytes(conflict)
        self.assertTrue(self.copy()["error"])
        self.assertEqual(targets[1].read_bytes(), conflict)
        self.assertFalse(list(self.drive.rglob(".hex-stage-*")))
        self.assertEqual((local[0].read_bytes(), local[1].read_bytes()), (SPEECH, CHAT))


if __name__ == "__main__":
    unittest.main()
