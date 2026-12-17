# SPDX-License-Identifier: AGPL-3.0-only
"""Isolated subprocess fixtures. No network downloads or actual model weights."""
import json
from pathlib import Path
import sys
import unittest
import test_helper


@unittest.skipUnless(sys.platform.startswith("linux"), "uses Linux venv layout")
class TranslationRuntime(unittest.TestCase):
    setUp = test_helper.Suite.setUp
    cleanup = test_helper.Suite.cleanup
    api = test_helper.Suite.api

    @property
    def app(self):
        return self.root / "data/jarvis/hex-helper"

    def exe(self, path, body):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text("#!" + sys.executable + "\n" + body)
        path.chmod(0o700)

    def pair(self, base, pair):
        p = base / pair
        (p / "model").mkdir(parents=True)
        (p / "model/model.bin").touch()
        (p / "sentencepiece.model").touch()
        src, dst = pair.split("-")
        (p / "metadata.json").write_text(json.dumps({"from_code": src, "to_code": dst}))

    def test_media_center_direct_worker_all_eight(self):
        media = self.root / ".local/share/tihulu-tv-center"
        runtime = media / "ai-runtime"
        self.exe(runtime / "bin/python3", """import json,sys
assert '-I' in sys.argv and '-c' in sys.argv and '-B' in sys.argv
for line in sys.stdin:
    job=json.loads(line)
    assert job['text']=='hello'
    if 'ctranslate2' in sys.argv[-2]:
        assert job['source']+'-'+job['target'] in json.loads(sys.argv[-1])
    else:
        assert sys.argv[-3] in ('nllb','madlad') and sys.argv[-1]=='light'
    print(json.dumps({'translated':'local '+job['target']}),flush=True)
""")
        (runtime / ".tihulu-owned-ai-runtime").touch()
        (runtime / ".tihulu-argos-ready").touch()
        (media / "tv_center").mkdir()
        (media / "tv_center/translation_worker.py").write_text("raise SystemExit(2)")
        for pair in ["de-en", "en-de", "en-fr", "en-tr", "fr-en", "tr-en"]:
            self.pair(self.root / ".local/share/argos-translate/packages", pair)
            src, dst = pair.split("-")
            reply = self.api("translate-text", engine="argos", text="hello", source=src, target=dst)
            self.assertEqual(reply["text"], "local " + dst)
        for engine, name in [("nllb", "nllb-600m"), ("madlad", "madlad400-3b-mt")]:
            model = media / "translator-models" / name
            model.mkdir(parents=True)
            for item in [".tihulu-" + engine + "-ready", "config.json", "tokenizer.json", "model.safetensors"]:
                (model / item).touch()
            reply = self.api("translate-text", engine=engine, text="hello", source="tr", target="en", performance="light")
            self.assertEqual(reply["text"], "local en")

    def test_worker_diagnostics_and_transactional_repair(self):
        self.pair(self.app / "translation-pairs", "de-en")
        rt = self.app / "translation-runtime-v1"
        py = rt / "bin/python3"
        self.exe(py, """import sys
print('do-not-show'+('x'*200000),file=sys.stderr)
print("ModuleNotFoundError: No module named 'ctranslate2' do-not-show",file=sys.stderr)
sys.exit(1)
""")
        original = py.read_bytes()
        (rt / ".hex-ready").touch()
        job = dict(engine="argos", source="de", target="en", text="private user data")
        for retry in range(2):
            msg = self.api("translate-text", 400, **job)["error"]
            self.assertIn("CTranslate2", msg)
            self.assertNotIn("do-not-show", msg)
            self.assertNotIn("private user data", msg)
            if retry:
                break
            self.exe(self.root / "python3", """import sys,pathlib,json
home=pathlib.Path.home()
if 'venv' in sys.argv:
    rt = pathlib.Path(sys.argv[-1])
    (rt/'bin').mkdir()
    (rt/'bin/python3').symlink_to(home/'python3')
if 'install' in sys.argv and (home/'fail').exists(): sys.exit(1)
if '-u' in sys.argv:
    for line in sys.stdin:
        print(json.dumps({'translated':'recovered'}),flush=True)
""")
            (self.root / "fail").touch()
            self.api("market-install", 400, id="repair-argos")
            self.assertFalse(rt.with_suffix(".repair.json").exists())
            (self.root / "fail").unlink()
        for engine in ["argos", "neural"]:
            self.assertTrue(self.api("market-install", id="repair-" + engine)["repaired"])
        self.assertEqual(self.api("translate-text", **job)["text"], "recovered")
        self.assertEqual(py.read_bytes(), original)
        self.assertTrue((rt / ".hex-ready").exists())


if __name__ == "__main__":
    unittest.main()
