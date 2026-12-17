# SPDX-License-Identifier: AGPL-3.0-only
"""Standalone CUDA speech worker for existing local Faster-Whisper weights."""
import base64
import json
import sys
import numpy as np
from faster_whisper import WhisperModel

path, mode = sys.argv[1:3]
model = None

def recognize(audio, language):
    global model
    if model is None:
        model = WhisperModel(path, device="cuda", compute_type="float16", local_files_only=True)
    segments, info = model.transcribe(audio, language=None if language == "auto" else language,
                                      beam_size=1, word_timestamps=True,
                                      condition_on_previous_text=False, vad_filter=False)
    segments = list(segments)  # actually run inference before reporting success
    return {"text": " ".join(s.text.strip() for s in segments),
            "language": info.language, "language_probability": info.language_probability,
            "words": [{"start": w.start, "end": w.end} for s in segments for w in (s.words or [])]}

if mode == "--selftest":
    recognize((np.sin(np.arange(16000) * .152) * .08).astype(np.float32), "en")
    print(json.dumps({"decoded": True, "gpu_verified": True, "cuda_tested": True,
                      "accelerator": "CUDA", "backend": "Faster-Whisper Turbo · GPU · CUDA"}))
elif mode == "--serve":
    for line in sys.stdin:
        try:
            job = json.loads(line)
            pcm = np.frombuffer(base64.b64decode(job["audio"], validate=True), dtype="<i2")
            audio = pcm.astype(np.float32).reshape(-1, 2).mean(axis=1) / 32768
            print(json.dumps(recognize(audio, job.get("language", "auto"))), flush=True)
        except Exception as exc:
            print(json.dumps({"error": str(exc)[:280]}), flush=True)
