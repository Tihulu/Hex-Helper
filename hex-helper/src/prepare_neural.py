# SPDX-License-Identifier: AGPL-3.0-only
import sys, subprocess as sp, venv
from pathlib import Path
mode, path = sys.argv[1:3]
if mode=="runtime":
    venv.EnvBuilder(with_pip=True).create(path)
    py=Path(path)/("Scripts/python.exe" if sys.platform=="win32" else "bin/python3")
    sp.run([py,"-I","-m","pip","--isolated","install","--no-input","--only-binary=:all:","torch>=2.6,<3","transformers>=4.53,<5","sentencepiece>=0.2,<1","huggingface_hub>=0.30,<1"],check=True)
    sp.run([py,"-I","-c","import torch,transformers,sentencepiece,huggingface_hub"],check=True)
else:
    from huggingface_hub import snapshot_download
    repos={"nllb":("facebook/nllb-200-distilled-600M","f8d333a098d19b4fd9a8b18f94170487ad3f821d"),"madlad":("google/madlad400-3b-mt","fa184c675da0b5c9e1c8694fccd4e12e2d422094")}
    repo,revision=repos[mode]
    snapshot_download(repo_id=repo,revision=revision,local_dir=path,allow_patterns=["*.json","*.model","*.safetensors","pytorch_model*.bin","*.md","LICENSE*"])
