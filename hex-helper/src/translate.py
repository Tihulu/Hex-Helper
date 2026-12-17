# SPDX-License-Identifier: AGPL-3.0-only
"""Private offline text translator for short subtitle cues. No network calls."""
import json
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
def load(pair):
    model = Path(paths[pair])
    tokenizer = sentencepiece.SentencePieceProcessor(model_file=str(model/"sentencepiece.model"))
    translator = ctranslate2.Translator(str(model/"model"), device="cpu", compute_type="auto",
                                        intra_threads=2, inter_threads=1)
    return tokenizer, translator


def convert(text, pair):
    tokenizer, engine = load(pair)
    tokens = tokenizer.encode(text, out_type=str)
    output = engine.translate_batch([tokens], beam_size=3, max_decoding_length=400)[0]
    return tokenizer.decode(output.hypotheses[0]).strip()


for line in sys.stdin:
    try:
        job = json.loads(line)
        a, b = job["source"], job["target"]
        pair = a + "-" + b
        text = job["text"]
        if pair not in paths:
            text = convert(text, a + "-en")
            pair = "en-" + b
        result = {"translated": convert(text, pair)}
    except KeyError:
        result = {"reason": "language"}
    except MemoryError:
        result = {"reason": "memory"}
    except (OSError, RuntimeError) as exc:
        result = {"reason": "memory" if "out of memory" in str(exc).lower() else "model"}
    except Exception:
        result = {"reason": "inference"}
    print(json.dumps(result), file=reply, flush=True)
