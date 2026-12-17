# SPDX-License-Identifier: AGPL-3.0-only
"""Standalone translation worker; reads local weights only. No remote model code."""
import sys, json
reply = sys.stdout
sys.stdout = sys.stderr
import torch
from transformers import AutoModelForSeq2SeqLM, AutoTokenizer
kind, path, profile = sys.argv[1:4]
codes = dict(x.split(":") for x in """en:eng_Latn tr:tur_Latn de:deu_Latn fr:fra_Latn es:spa_Latn it:ita_Latn nl:nld_Latn pl:pol_Latn pt:por_Latn ru:rus_Cyrl uk:ukr_Cyrl ar:arb_Arab ja:jpn_Jpan ko:kor_Hang zh:zho_Hans hi:hin_Deva sv:swe_Latn da:dan_Latn fi:fin_Latn el:ell_Grek cs:ces_Latn ro:ron_Latn hu:hun_Latn sk:slk_Latn bg:bul_Cyrl hr:hrv_Latn sr:srp_Cyrl ca:cat_Latn he:heb_Hebr id:ind_Latn vi:vie_Latn th:tha_Thai""".split())
device = "cpu" if profile == "light" else "cuda" if torch.cuda.is_available() else "mps" if torch.backends.mps.is_available() else "cpu"
torch.set_num_threads(2 if profile=="light" else 4)
tok = AutoTokenizer.from_pretrained(path, local_files_only=True, trust_remote_code=False)
model = AutoModelForSeq2SeqLM.from_pretrained(path, local_files_only=True, trust_remote_code=False, weights_only=True, torch_dtype=torch.float16 if device=="cuda" else torch.float32).to(device).eval()
for line in sys.stdin:
    try:
        job=json.loads(line); a,b,text=job["source"],job["target"],job["text"]
        kw={}
        if kind=="nllb":
            tok.src_lang=codes[a];kw["forced_bos_token_id"]=tok.convert_tokens_to_ids(codes[b])
        else:
            text="<2"+b+"> "+text
        enc=tok(text,return_tensors="pt",truncation=False).to(device)
        if enc["input_ids"].shape[-1]>1024:
            print(json.dumps({"reason":"too_long"}),file=reply,flush=True)
            continue
        with torch.inference_mode():
            out=model.generate(**enc,**kw,max_new_tokens=768,num_beams={"light":1,"medium":3,"performance":5}.get(profile,3))
        result = {"device":device,"translated":tok.batch_decode(out,skip_special_tokens=True)[0]}
    except KeyError:
        result = {"reason":"language"}
    except Exception as exc:
        memory = isinstance(exc,MemoryError) or "out of memory" in str(exc).lower()
        result = {"reason":"memory" if memory else "inference"}
    print(json.dumps(result),file=reply,flush=True)
