# SPDX-License-Identifier: AGPL-3.0-only
"""Verify desktop output routing with real offline documents and browser captions."""
import json
import os
from pathlib import Path
import subprocess
import sys
import time
import unittest
import zipfile

if __package__:
    from . import test_model_storage as fixtures
else:
    import test_model_storage as fixtures


MARKER = ".hex-helper-outputs"
CUES = [dict(start=0, end=2500, text="İstanbul ile Köln")]
TRANSLATION = dict(title="Example", target="de", text="Guten Morgen")


@unittest.skipUnless(sys.platform in ("linux", "darwin", "win32"), "Desktop storage layouts")
class OutputStorage(unittest.TestCase):
    # Reuse the isolated executable, profile and volume without inheriting model tests.
    setUp = fixtures.ModelStorage.setUp
    start = fixtures.ModelStorage.start
    stop = staticmethod(fixtures.ModelStorage.stop)
    api = fixtures.ModelStorage.api

    def output(self, action="status", **args):
        return self.api("output-storage", action=action, **args)

    def saved(self, operation, directory, **args):
        path = Path(self.api(operation, **args)["path"])
        self.assertTrue(path.parent.samefile(directory), path)
        self.assertGreater(path.stat().st_size, 0)
        return path

    def test_restart_override_and_restore_preserve_settings_and_files(self):
        default = self.home / "Local exports"
        self.api("preferences", settings={"folder": str(default)})
        self.assertEqual(self.output()["path"], "")
        self.assertEqual(self.output()["folder"], str(default))
        library = self.drive.with_name("Models")
        library.mkdir()
        self.api("model-storage", action="set", path=str(library))
        mode = self.drive.stat().st_mode
        selected = self.output("set", path=str(self.drive))
        self.assertTrue(selected["available"] and selected["writable"])
        self.assertTrue(self.drive.samefile(selected["folder"]))
        self.assertGreater(selected["freeBytes"], 0)
        self.assertEqual(self.drive.stat().st_mode, mode)
        self.assertRegex((self.drive / MARKER).read_text(), "^[0-9a-f]{32}$")
        self.api("shutdown")
        self.assertEqual(self.engine.wait(timeout=10), 0)
        self.start()
        self.assertEqual(self.output()["path"], selected["path"])
        self.assertEqual(self.api("preferences", settings={})["folder"], str(default))
        first = self.saved("save-translation", self.drive, **TRANSLATION)
        second = self.saved("save-translation", self.drive, **TRANSLATION)
        self.assertNotEqual(first, second)
        self.assertFalse(default.exists())
        self.saved("save-translation", self.home, folder=str(self.home), **TRANSLATION)
        self.assertEqual(self.output()["path"], selected["path"])
        self.saved("save-workspace-text", self.drive, kind="tasks", title="Plan", text="Record a clip.")
        restored = self.output("set", path="")
        self.assertEqual(restored["path"], "")
        self.assertEqual(restored["folder"], str(default))
        self.assertTrue(library.samefile(self.api("model-storage", action="status")["path"]))
        self.saved("save-translation", default, **TRANSLATION)
        self.assertEqual(first.read_text(encoding="utf-8"), TRANSLATION["text"])

    def test_offline_generation_and_document_exports(self):
        # A single SSD folder can hold both collections without changing model identity.
        self.api("model-storage", action="set", path=str(self.drive))
        model_id = (self.drive / fixtures.MARKER).read_bytes()
        self.output("set", path=str(self.drive))
        draft = self.api("prepare", source="Measure the echo. Compare results. Repeat the test.", output="slides")
        job = self.api("compose", **dict(draft, provider="offline", size=5, mode="general", lang="en"))
        deadline = time.monotonic() + 10
        while True:
            result = self.api("production", ticket=job["ticket"])
            if result["state"] != "running":
                break
            self.assertLess(time.monotonic(), deadline, result)
            time.sleep(.025)
        self.assertEqual(result["state"], "ready", result)
        for kind, suffix in [("report", ".docx"), ("slides", ".pptx"), ("web", ".html"),
                             ("draft", ".json"), ("markdown", ".md"), ("brief", ".txt")]:
            with self.subTest(format=kind):
                path = self.saved("publish-file", self.drive, draft=result["draft"], format=kind)
                self.assertEqual(path.suffix, suffix)
                if kind in ("report", "slides"):
                    with zipfile.ZipFile(path) as archive:
                        self.assertIsNone(archive.testzip())
                elif kind == "draft":
                    self.assertEqual(json.loads(path.read_bytes())["draft"]["title"], result["draft"]["title"])
        self.saved("publish-file", self.home, folder=str(self.home), draft=result["draft"], format="web")
        self.assertEqual((self.drive / fixtures.MARKER).read_bytes(), model_id)
        self.assertTrue(self.api("model-storage", action="status")["available"])

    def test_new_captions_and_exports_from_existing_history(self):
        old = self.api("archive-video", title="Before", cues=CUES)["id"]
        original = Path(self.api("read", id=old)["session"]["path"])
        contents = original.read_bytes()
        self.output("set", path=str(self.drive))
        new = self.api("archive-video", title="After", cues=CUES)["id"]
        transcript = Path(self.api("read", id=new)["session"]["path"])
        self.assertTrue(self.drive.samefile(transcript.parent))
        self.assertIn(CUES[0]["text"], transcript.read_text(encoding="utf-8"))
        subtitle = self.saved("export", self.drive, id=old, fmt="srt")
        self.assertIn(CUES[0]["text"], subtitle.read_text(encoding="utf-8"))
        self.saved("excerpt", self.drive, id=old, seconds=30, save=True)
        self.saved("export", self.home, id=old, fmt="json", folder=str(self.home))
        self.assertEqual(original.read_bytes(), contents)

    def test_cli_compose_default_and_explicit_folder(self):
        def compose(*args):
            run = subprocess.run([fixtures.BINARY, "compose", "--format", "brief", *args],
                                 input="Measure the echo. Compare results.", cwd=self.home, env=self.env,
                                 capture_output=True, encoding="utf-8", timeout=20, check=True)
            path = Path(json.loads(run.stdout)["path"])
            self.assertTrue(path.read_text(encoding="utf-8").strip())
            return path.parent

        old = self.api("archive-video", title="Before", cues=CUES)["id"]
        self.assertTrue(compose("--input", "-").samefile(self.home))
        self.assertTrue(compose("--id", old).samefile(self.home / "Hex-Notlar"))
        self.output("set", path=str(self.drive))
        self.assertTrue(compose("--input", "-").samefile(self.drive))
        self.assertTrue(compose("--id", old).samefile(self.drive))
        self.assertTrue(compose("--input", "-", "--folder", "One-off").samefile(self.home / "One-off"))
        self.assertTrue(self.drive.samefile(self.output()["path"]))

    def test_disconnect_wrong_volume_and_reconnect(self):
        self.output("set", path=str(self.drive))
        saved = self.saved("save-translation", self.drive, **TRANSLATION)
        unplugged = self.drive.with_name("Unplugged")
        self.drive.rename(unplugged)
        for swapped in (False, True):
            if swapped:
                self.drive.mkdir()
                (self.drive / MARKER).write_text("f" * 32)
            status = self.output()
            self.assertFalse(status["available"])
            self.assertFalse(status["writable"])
            self.api("archive-video", expected=400, title="Offline", cues=CUES)
            self.api("save-translation", expected=400, **TRANSLATION)
            self.api("save-translation", expected=400, folder=str(self.drive), **TRANSLATION)
            self.api("save-translation", expected=400, folder=str(self.drive / "New"), **TRANSLATION)
            self.api("ai-guide", expected=400, folder=str(self.drive))
            self.assertFalse((self.home / "Hex-Notlar").exists())
            if swapped:
                self.assertEqual(list(self.drive.iterdir()), [self.drive / MARKER])
                self.assertEqual((self.drive / MARKER).read_text(), "f" * 32)
            else:
                self.assertFalse(self.drive.exists())
        self.drive.rename(self.drive.with_name("Other"))
        unplugged.rename(self.drive)
        self.assertTrue(self.output()["writable"])
        self.saved("save-translation", self.drive, **TRANSLATION)
        self.assertEqual(saved.read_text(encoding="utf-8"), TRANSLATION["text"])

    def test_subfolder_and_previous_destination_checks(self):
        self.output("set", path=str(self.drive))
        sub = self.drive / "Projects" / "Lesson"
        self.saved("save-translation", sub, folder=str(sub), **TRANSLATION)
        other = self.home / "Unrelated"
        other.mkdir()
        link = self.drive / "Redirect"
        fixtures.link_directory(link, other)
        self.api("save-translation", expected=400, folder=str(link / "Nested"), **TRANSLATION)
        self.assertEqual(list(other.iterdir()), [])
        self.drive.rename(self.drive.with_name("Unplugged"))
        self.output("set", path="")
        # A dialog opened before reset can still submit a stale path on save.
        self.api("save-translation", expected=400, folder=str(sub), **TRANSLATION)
        self.assertFalse(self.drive.exists())
        self.saved("save-translation", self.home / "Hex-Notlar", **TRANSLATION)

    def test_parent_alias_keeps_output_folder_checks(self):
        shortcut = self.home / "Drives"
        fixtures.link_directory(shortcut, self.drive.parent)
        sibling = self.drive.with_name("Sibling")
        sibling.mkdir()
        self.output("set", path=str(self.drive))
        # A parent alias (e.g. /var on macOS) is fine. A child redirect is not.
        alias = shortcut / self.drive.name
        self.saved("save-translation", self.drive, folder=str(alias), **TRANSLATION)
        fixtures.link_directory(self.drive / "Redirect", sibling)
        self.api("save-translation", expected=400, folder=str(alias / "Redirect" / "Nested"), **TRANSLATION)
        self.assertEqual(list(sibling.iterdir()), [])
        self.drive.rename(self.drive.with_name("Unplugged"))
        for parent in (shortcut, sibling / ".."):
            with self.subTest(parent=parent):
                folder = parent / self.drive.name / "Output"
                self.api("save-translation", expected=400, folder=str(folder), **TRANSLATION)
                self.assertFalse(self.drive.exists())

    def test_invalid_folders_do_not_change_selection(self):
        selected = self.output("set", path=str(self.drive))
        missing = self.drive.with_name("Missing")
        invalid = self.drive.with_name("Invalid")
        invalid.mkdir()
        marker = invalid / MARKER
        marker.write_text("unrelated file")
        for path in ["relative", missing, marker, invalid]:
            with self.subTest(path=path):
                self.output("set", expected=400, path=str(path))
                self.assertEqual(self.output()["path"], selected["path"])
        self.assertFalse(missing.exists())
        self.assertEqual(marker.read_text(), "unrelated file")

    @unittest.skipIf(fixtures.WINDOWS or os.geteuid() == 0, "requires unprivileged POSIX directory modes")
    def test_read_only_folder_rejected(self):
        self.drive.chmod(0o555)
        self.addCleanup(self.drive.chmod, 0o700)
        self.output("set", expected=400, path=str(self.drive))
        self.assertEqual(self.output()["path"], "")
        self.assertFalse((self.drive / MARKER).exists())
        self.assertEqual(self.drive.stat().st_mode & 0o777, 0o555)
        self.drive.chmod(0o700)
        self.output("set", path=str(self.drive))
        self.drive.chmod(0o555)
        self.assertFalse(self.output()["writable"])
        self.api("save-translation", expected=400, **TRANSLATION)
        self.assertFalse((self.home / "Hex-Notlar").exists())


if __name__ == "__main__":
    unittest.main()
