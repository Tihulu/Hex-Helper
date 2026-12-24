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

    live_native = test_helper.Suite.live_native

    def test_bad_segment_does_not_disable_madlad(self):
        rt = self.app / "neural-runtime-v1"
        self.exe(rt / "bin/python3", """import json,sys
for i,line in enumerate(sys.stdin):
    j=json.loads(line)
    assert j["live"] and j["testDevice"]=="gpu"
    assert j["source"]=="en" and j["target"]=="tr"
    print(json.dumps({"translated":"Merhaba" if i else "", "device":"cuda"}),flush=True)
""")
        (rt / ".hex-ready").touch()
        model=self.app / "translator-models/madlad400-3b-mt"
        model.mkdir(parents=True)
        for file in ("tokenizer.json","config.json","model.safetensors"):
            (model/file).touch()
        with self.live_native() as (write,read):
            write(op="start",id=1,realtime=True,input="tracks",sourceLanguage="en",
                  targets=["tr"],translator="madlad",translationCompute="gpu")
            self.assertIn("backend",read())
            write(op="cue",id=2,text="bad",language="en")
            self.assertTrue(read()["translating"])
            self.assertEqual(read()["issues"],{"tr":"inference"})
            write(op="cue",id=3,text="Hello",language="en")
            self.assertTrue(read()["translating"])
            r=read()
            self.assertEqual((r["text"],r["engine"],r["device"]),("Merhaba","madlad","cuda"))
            self.assertEqual(read()["missing"],[])
            write(op="close",id=4)
            self.assertTrue(read()["closed"])

    def test_nllb_live_generation_compatibility(self):
        rt = self.app / "neural-runtime-v1"
        self.exe(rt / "bin/python3", """import sys,types,contextlib
code=sys.argv[sys.argv.index("-c")+1]
sys.argv=["-c"]+sys.argv[sys.argv.index("-c")+2:]
sys.modules["torch"]=types.SimpleNamespace(set_num_threads=lambda n:None,
    cuda=types.SimpleNamespace(is_available=lambda:True),
    float16="fp16",inference_mode=contextlib.nullcontext)
class Tokens(dict):
    def to(self,d):return self
class Model:
    @classmethod
    def from_pretrained(cls,*args,**kw):return cls()
    def to(self,d):return self
    def eval(self):return self
    def convert_tokens_to_ids(self,x):
        assert x=="tur_Latn"
        return 42
    def __call__(self,*args,**kw):
        assert self.src_lang=="eng_Latn"
        return Tokens(input_ids=types.SimpleNamespace(shape=[1,2]),token_type_ids=1)
    def generate(self,**kw):
        assert "token_type_ids" not in kw and kw["forced_bos_token_id"]==42
        if kw.get("use_cache",True):raise ValueError("unsupported cache")
        assert kw["num_beams"]==1
        return ["Merhaba"]
    def batch_decode(self,out,**kw):return out
sys.modules["transformers"]=types.SimpleNamespace(AutoTokenizer=Model,AutoModelForSeq2SeqLM=Model)
exec(code)
""")
        (rt / ".hex-ready").touch()
        model=self.app / "translator-models/nllb-600m"
        model.mkdir(parents=True)
        for file in ("tokenizer.json","config.json","model.safetensors"):
            (model/file).touch()
        with self.live_native() as (write,read):
            write(op="start",id=1,realtime=True,input="tracks",sourceLanguage="en",
                  targets=["tr"],translator="nllb",translationCompute="auto",performance="light")
            self.assertIn("backend",read())
            write(op="cue",id=2,text="Hello",language="en")
            self.assertTrue(read()["translating"])
            r=read()
            self.assertEqual((r["text"],r["engine"],r["device"]),("Merhaba","nllb","cuda"))
            self.assertEqual(read()["missing"],[])
            write(op="close",id=3)
            self.assertTrue(read()["closed"])

    def test_live_catchup_and_failure_backoff(self):
        self.pair(self.app / "translation-pairs", "en-tr")
        rt = self.app / "translation-runtime-v1"
        py = rt / "bin/python3"
        self.exe(py, """import json,sys,time,pathlib
with (pathlib.Path.home()/"starts").open("a") as out:
    print("start",file=out)
for i,line in enumerate(sys.stdin):
    j=json.loads(line)
    assert j["live"]
    if j["testDevice"]=="gpu":
        print(json.dumps({"reason":"gpu"}),flush=True)
        continue
    assert j["testDevice"]=="cpu"
    if i==0:time.sleep(.65)
    print(json.dumps(dict(translated="tr-"+j["text"],device="cpu")),flush=True)
""")
        (rt / ".hex-ready").touch()
        with self.live_native() as (write,read):
            def start(mode):
                write(op="start", id=1, realtime=True, input="tracks", sourceLanguage="en",
                      targets=["en","tr"],translator="argos",translationCompute=mode)
                self.assertIn("backend",read())
            start("cpu")
            for n in range(2,13):
                write(op="cue",id=n,text="cue"+str(n),language="en")
                self.assertTrue(read()["translating"])
            ended=set()
            skipped=set()
            outputs={}
            while len(ended)<11:
                r=read()
                if r.get("done"):
                    ended.add(r["id"])
                    if r.get("warning")=="catchup":skipped.add(r["id"])
                else:
                    self.assertEqual(r["device"],"cpu")
                    outputs[r["id"]]=r["text"]
            self.assertTrue(skipped)
            self.assertEqual(set(outputs)|skipped, set(range(2,13)))
            self.assertEqual(outputs[12],"tr-cue12")
            start("gpu")
            for n in (20,21,22):
                write(op="cue",id=n,text="test",language="en")
                self.assertTrue(read()["translating"])
                self.assertEqual(read()["issues"],{"tr":"gpu"})
            write(op="close",id=23)
            self.assertTrue(read()["closed"])
        self.assertEqual(len((self.root/"starts").read_text().splitlines()),2)

    def test_neural_startup_and_diagnosis(self):
        rt = self.app / "neural-runtime-v1"
        py = rt / "bin/python3"
        self.exe(py, """import sys,types
from pathlib import Path
# Exercise the embedded Python code with a controlled failing import.
code = sys.argv[sys.argv.index("-c")+1]
sys.argv = ["-c"] + sys.argv[sys.argv.index("-c")+2:]
sys.modules["torch"]=types.SimpleNamespace(set_num_threads=lambda n:None,
    cuda=types.SimpleNamespace(is_available=lambda:False))
if (Path.home()/"apple").exists():
    sys.modules["torch"].backends=types.SimpleNamespace(mps=types.SimpleNamespace(is_available=lambda:True))
if not (Path.home()/"fixed").exists():
    import builtins
    old=builtins.__import__
    def fail(name,*a,**kw):
        if name=="transformers":
            raise RuntimeError("operator torchvision::nms does not exist SECRET_PATH")
        return old(name,*a,**kw)
    builtins.__import__=fail
else:
    tok=types.SimpleNamespace(from_pretrained=lambda *a,**kw:True)
    sys.modules["transformers"]=types.SimpleNamespace(AutoTokenizer=tok,AutoModelForSeq2SeqLM=tok,M2M100ForConditionalGeneration=tok)
    sys.modules["sentencepiece"]=types.SimpleNamespace()
exec(code)
""")
        (rt / ".hex-ready").touch()
        model=self.app / "translator-models/nllb-600m"
        model.mkdir(parents=True)
        for file in ("tokenizer.json","config.json","model.safetensors"):
            (model/file).touch()
        for result in (self.api("neural-check",400,kind="nllb"),
                       self.api("translate-text",400,source="en",target="tr",
                                engine="nllb",testDevice="cpu",text="PRIVATE_INPUT")):
            self.assertIn("torchvision", result["error"])
            self.assertNotIn("SECRET_PATH", str(result))
            self.assertNotIn("PRIVATE_INPUT", str(result))
        (self.root/"fixed").touch()
        self.assertEqual(self.api("neural-check",kind="nllb"),dict(ready=True,cuda=False,mps=False,private=True))
        (self.root/"apple").touch()
        self.assertEqual(self.api("neural-check",kind="nllb"),dict(ready=True,cuda=False,mps=True,private=True))
        self.api("neural-check",400,kind="../arbitrary")

    def test_live_check_uses_one_worker_and_rejects_mismatches(self):
        self.pair(self.app / "translation-pairs", "en-tr")
        rt = self.app / "translation-runtime-v1"
        self.exe(rt / "bin/python3", """import json,sys
for i,line in enumerate(sys.stdin):
    j=json.loads(line)
    assert j["live"] and j["testDevice"]=="gpu"
    assert j["source"]=="en" and j["target"]=="tr"
    device="cpu" if j["text"]=="mismatch" else "cuda"
    print(json.dumps(dict(translated=str(i)+j["text"],device=device)),flush=True)
""")
        (rt / ".hex-ready").touch()
        job=dict(engine="argos",source="en",target="tr",testDevice="gpu",text="one")
        samples=["one","two","three"]
        result=self.api("translate-text",liveSamples=samples,**job)
        self.assertEqual(result["device"],"cuda")
        self.assertEqual(result["translations"],["0one","1two","2three"])
        self.assertEqual(len(result["sampleMs"]),3)
        bad=self.api("translate-text",400,liveSamples=["one","mismatch","three"],**job)
        self.assertIn("2 / 3",bad["error"])
        for invalid in [None,"abc",[],["a","b"],["a","b"," "],["a","b","x"*161]]:
            self.api("translate-text",400,liveSamples=invalid,**job)
        for engine in ("local","cloud","offline"):
            self.api("translate-text",400,liveSamples=samples,**{**job,"engine":engine})
        preset="en/tr/argos/gpu"
        self.api("preferences",settings={"captionPreset":preset})
        for invalid in ("en/tr/local/cpu","en/tr/argos/unknown","en/en/nllb/gpu","bad/tr/nllb/cpu"):
            self.api("preferences",400,settings={"captionPreset":invalid})
        self.assertEqual(self.api("setup")["settings"]["captionPreset"],preset)
        self.api("preferences",settings={"captionPreset":""})

    def test_gpu_contract(self):
        self.pair(self.app / "translation-pairs", "de-en")
        rt = self.app / "translation-runtime-v1"
        py = rt / "bin/python3"
        self.exe(py, """import json,sys
for line in sys.stdin:
    job=json.loads(line)
    mode=job["testDevice"]
    device="cuda" if mode=="gpu" and job["text"]=="good" else "cpu"
    print(json.dumps(dict(translated="ok",device=device,inferenceMs=3.5,
        memoryMiB=456,gpu="fixture",memoryKind="process")),flush=True)
""")
        (rt / ".hex-ready").touch()
        job = dict(engine="argos", source="de", target="en")
        for mode, device in [("cpu", "cpu"), ("auto", "cpu"), ("gpu", "cuda")]:
            result = self.api("translate-text", testDevice=mode, text="good", **job)
            self.assertEqual(result["device"], device)
            self.assertEqual(result["inferenceMs"], 3.5)
            if device == "cuda":
                self.assertEqual((result["gpu"], result["memoryMiB"]), ("fixture", 456))
        msg = self.api("translate-text", 400, testDevice="gpu", text="fallback", **job)
        self.assertIn("could not be verified", msg["error"])
        self.api("translate-text", 400, testDevice="bad", text="bad", **job)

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
