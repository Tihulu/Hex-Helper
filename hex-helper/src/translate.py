# SPDX-License-Identifier: AGPL-3.0-only
"""Private offline text translator for short subtitle cues. No network calls."""
import json, os, subprocess, time
from pathlib import Path
import sys
from functools import lru_cache

# Some inference libraries emit startup notices to stdout. Only protocol
# replies may use the pipe back to the desktop.
reply = sys.stdout
sys.stdout = sys.stderr
import ctranslate2
import sentencepiece

paths = json.loads(sys.argv[1])


@lru_cache(maxsize=2)
def load(pair, device):
    model = Path(paths[pair])
    tokenizer = sentencepiece.SentencePieceProcessor(model_file=str(model/"sentencepiece.model"))
    translator = ctranslate2.Translator(str(model/"model"), device=device, compute_type="auto",
                                        intra_threads=2, inter_threads=1)
    return tokenizer, translator


def convert(text, pair, device, live):
    tokenizer, engine = load(pair, device)
    tokens = tokenizer.encode(text, out_type=str)
    output = engine.translate_batch([tokens], beam_size=1 if live else 3, max_decoding_length=400)[0]
    return tokenizer.decode(output.hypotheses[0]).strip()


def metrics():
    # Match our PID rather than reporting memory used by other GPU clients.
    try:
        rows = subprocess.check_output(
            ["nvidia-smi", "--query-compute-apps=pid,gpu_name,used_gpu_memory",
             "--format=csv,noheader,nounits"], text=True, timeout=2, stderr=subprocess.DEVNULL)
        for row in rows.splitlines():
            pid, name, memory = (v.strip() for v in row.split(",", 2))
            if pid == str(os.getpid()):
                info = {"gpu": name, "memoryKind": "process"}
                if memory.isdigit():
                    info["memoryMiB"] = int(memory)
                return info
    except (OSError, ValueError, subprocess.SubprocessError):
        pass
    return {}


def run(job, device):
    a, b = job["source"], job["target"]
    pairs = [a+"-"+b] if a+"-"+b in paths else [a+"-en", "en-"+b]
    load_start = time.perf_counter()
    for pair in pairs:
        load(pair, device)
    started = time.perf_counter()
    text = job["text"]
    for pair in pairs:
        text = convert(text, pair, device, job.get("live"))
    result = {"translated": text, "device": device,
              "loadMs": round((started-load_start)*1000, 2),
              "inferenceMs": round((time.perf_counter()-started)*1000, 2)}
    if device == "cuda" and not job.get("live"):
        result.update(metrics())
    return result


for line in sys.stdin:
    device = "cpu"
    try:
        job = json.loads(line)
        mode = job.get("testDevice")
        if mode in ("gpu", "auto"):
            try:
                available = ctranslate2.get_cuda_device_count() > 0
            except (RuntimeError, OSError, AttributeError):
                available = False
            if available:
                device = "cuda"
            elif mode == "gpu":
                print(json.dumps({"reason":"gpu"}),file=reply,flush=True)
                continue
        try:
            result = run(job, device)
        except (RuntimeError, OSError) as exc:
            if mode != "auto" or device != "cuda" or "out of memory" in str(exc).lower():
                raise
            load.cache_clear()
            device = "cpu"
            result = run(job, device)
            result["fallback"] = True
    except KeyError:
        result = {"reason": "language"}
    except MemoryError:
        result = {"reason": "memory"}
    except (OSError, RuntimeError) as exc:
        result = {"reason": "memory" if "out of memory" in str(exc).lower() else "gpu_run" if device=="cuda" else "model"}
    except Exception:
        result = {"reason": "inference"}
    print(json.dumps(result), file=reply, flush=True)
