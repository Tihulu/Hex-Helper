# SPDX-License-Identifier: AGPL-3.0-only
"""Hugging Face's own SDK is retained solely for pinned model downloads."""
import sys
mode, path = sys.argv[1:3]
from huggingface_hub import snapshot_download
repos={"nllb":("facebook/nllb-200-distilled-600M","f8d333a098d19b4fd9a8b18f94170487ad3f821d"),"madlad":("google/madlad400-3b-mt","fa184c675da0b5c9e1c8694fccd4e12e2d422094")}
repo,revision=repos[mode]
snapshot_download(repo_id=repo,revision=revision,local_dir=path,allow_patterns=["*.json","*.model","*.safetensors","pytorch_model*.bin","*.md","LICENSE*"])
