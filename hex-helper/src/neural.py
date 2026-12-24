# SPDX-License-Identifier: AGPL-3.0-only
"""Standalone translation worker; reads local weights only. No remote model code."""
import sys, json, time
reply = sys.stdout
sys.stdout = sys.stderr
import os
os.environ.update(USE_TF="0", USE_FLAX="0", USE_TORCH="1", HF_HUB_OFFLINE="1",
                  TRANSFORMERS_OFFLINE="1", TOKENIZERS_PARALLELISM="false")
kind, path, profile = sys.argv[1:4]
check = len(sys.argv)>4 and sys.argv[4]=="--diagnose"


def fail_start(stage, exc):
    # Never send exception contents or the text being translated to the UI.
    message = str(exc).lower()
    reason = stage
    for term, code in (("out of memory","memory"), ("torchvision","vision"),
                       ("librosa","audio_import"),("libcud","cuda_import"),
                       ("libcublas","cuda_import"), ("numpy","numpy"),
                       ("tokenizers","tokenizers_import"), ("huggingface-hub","hub"),
                       ("huggingface_hub","hub"), ("sentencepiece","sentencepiece"),
                       ("protobuf","protobuf"), ("undefined symbol","native_import")):
        if term in message:
            reason=code
            break
    if not check:
        # Keep the request pipe open until Rust has written the first job.
        sys.stdin.readline()
    print(json.dumps({"reason":reason}), file=reply, flush=True)
    raise SystemExit(0)


try:
    import torch
    torch.set_num_threads(2 if profile=="light" else 4)
except Exception as exc:
    fail_start("torch_import",exc)
try:
    from transformers import AutoModelForSeq2SeqLM, AutoTokenizer
    if check:
        import sentencepiece
        if kind=="nllb":
            from transformers import M2M100ForConditionalGeneration
        else:
            from transformers import T5ForConditionalGeneration
except Exception as exc:
    fail_start("transformers_import",exc)
if check:
    try:
        AutoTokenizer.from_pretrained(path, local_files_only=True, trust_remote_code=False)
    except Exception as exc:
        fail_start("weights",exc)
    try:
        cuda=bool(torch.cuda.is_available())
    except Exception:
        cuda=False
    try:
        mps=bool(torch.backends.mps.is_available())
    except Exception:
        mps=False
    print(json.dumps({"ready":True,"cuda":cuda,"mps":mps}),file=reply,flush=True)
    raise SystemExit(0)
codes = dict(x.split(":") for x in """en:eng_Latn tr:tur_Latn de:deu_Latn fr:fra_Latn es:spa_Latn it:ita_Latn nl:nld_Latn pl:pol_Latn pt:por_Latn ru:rus_Cyrl uk:ukr_Cyrl ar:arb_Arab ja:jpn_Jpan ko:kor_Hang zh:zho_Hans hi:hin_Deva sv:swe_Latn da:dan_Latn fi:fin_Latn el:ell_Grek cs:ces_Latn ro:ron_Latn hu:hun_Latn sk:slk_Latn bg:bul_Cyrl hr:hrv_Latn sr:srp_Cyrl ca:cat_Latn he:heb_Hebr id:ind_Latn vi:vie_Latn th:tha_Thai""".split())
model = None


def choose(mode):
    if mode == "cpu" or (not mode and profile == "light"):
        return "cpu"
    if torch.cuda.is_available():
        return "cuda"
    if getattr(torch.backends,"mps",None) and torch.backends.mps.is_available():
        return "mps"
    return None if mode == "gpu" else "cpu"


def load(device):
    weights = AutoModelForSeq2SeqLM.from_pretrained(
        path, local_files_only=True, trust_remote_code=False, weights_only=True,
        torch_dtype=torch.float16 if device=="cuda" else torch.float32,
        **({"attn_implementation":"eager"} if kind=="nllb" else {}))
    return weights.to(device).eval()


def infer(a,b,text,live):
    kw={}
    if kind=="nllb":
        tok.src_lang=codes[a]
        target=tok.convert_tokens_to_ids(codes[b])
        if target is None or target==getattr(tok,"unk_token_id",None):
            return {"reason":"language_token"}
        kw["forced_bos_token_id"]=target
    else:
        text="<2"+b+"> "+text
    enc=tok(text,return_tensors="pt",truncation=False).to(device)
    if enc["input_ids"].shape[-1]>1024:
        return {"reason":"too_long"}
    # A single beam keeps short streaming captions responsive. Batch quality is unchanged.
    beams=1 if live else {"light":1,"medium":3,"performance":5}.get(profile,3)
    with torch.inference_mode():
        inputs={k:v for k,v in enc.items() if k in ("input_ids","attention_mask")}
        def generate(**options):
            out=model.generate(**inputs,**kw,max_new_tokens=256 if live else 768,**options)
            return tok.batch_decode(out,skip_special_tokens=True)[0].strip()
        try:
            translated=generate(num_beams=beams)
        except (ValueError,TypeError,RuntimeError,AttributeError) as exc:
            if kind!="nllb" or any(x in str(exc).lower() for x in ("out of memory","cuda","cublas","cudnn")):
                raise
            translated=""
        if not translated and kind=="nllb":
            translated=generate(num_beams=1,use_cache=False)
    return {"device":device,"translated":translated}


for line in sys.stdin:
    try:
        job=json.loads(line)
        mode=job.get("testDevice")
        live=bool(job.get("live"))
        measure=mode and not live
        load_start=time.perf_counter()
        if model is None:
            device=choose(mode)
            if not device:
                print(json.dumps({"reason":"gpu"}),file=reply,flush=True)
                continue
            tok=AutoTokenizer.from_pretrained(path, local_files_only=True, trust_remote_code=False)
        fallback=False
        for attempt in range(2):
            try:
                if model is None:
                    model=load(device)
                if measure and device=="cuda":
                    torch.cuda.synchronize()
                    torch.cuda.reset_peak_memory_stats()
                if measure and device=="mps":
                    torch.mps.synchronize()
                started=time.perf_counter()
                result=infer(job["source"],job["target"],job["text"],live)
                if measure and device=="mps":
                    torch.mps.synchronize()
                break
            except (RuntimeError,NotImplementedError) as err:
                if mode in ("gpu","cpu") or device=="cpu" or attempt:
                    raise
                fallback=True
            # Leave the exception handler before dropping GPU allocations.
            model=None
            if device=="cuda":
                torch.cuda.empty_cache()
            elif device=="mps" and hasattr(torch.mps,"empty_cache"):
                torch.mps.empty_cache()
            device="cpu"
        if measure and "translated" in result:
            result.update(loadMs=round((started-load_start)*1000,2),
                          inferenceMs=round((time.perf_counter()-started)*1000,2), fallback=fallback)
            try:
                if device=="cuda":
                    result.update(gpu=torch.cuda.get_device_name(),memoryKind="peak",
                                  memoryMiB=round(torch.cuda.max_memory_allocated()/1048576,1))
                elif device=="mps":
                    result.update(gpu="Apple MPS",memoryKind="shared",
                                  memoryMiB=round(torch.mps.current_allocated_memory()/1048576,1))
            except (RuntimeError,AttributeError):
                pass
    except KeyError:
        result={"reason":"language"}
    except Exception as exc:
        msg=str(exc).lower()
        reason="inference"
        if isinstance(exc,MemoryError) or "out of memory" in msg:
            reason="memory"
        elif "mps" in msg or "cuda" in msg or "cublas" in msg or "cudnn" in msg:
            reason="gpu_run"
        elif "torchvision" in msg:
            reason="vision"
        elif "librosa" in msg:
            reason="audio_import"
        elif isinstance(exc,(ImportError,ModuleNotFoundError)):
            reason="dependency"
        elif isinstance(exc,OSError) or "tokenizer" in msg or "safetensor" in msg:
            reason="weights"
        result={"reason":reason}
    print(json.dumps(result),file=reply,flush=True)
