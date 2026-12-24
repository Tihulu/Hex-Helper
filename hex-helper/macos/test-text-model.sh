#!/bin/bash
# SPDX-License-Identifier: AGPL-3.0-only
# Apple Silicon release test. Fetch a real 5.03 GB model for this test only.
# Keep the fixture out of the app, release assets and user profile.
set -euo pipefail
app=${1:?Pass the path to Hex Helper.app}
engine="$app/Contents/MacOS/hex-helper"
server="$app/Contents/Helpers/llama-server"
lipo "$server" -verify_arch arm64
test -x "$server"
test -x "$engine"
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
export HOME="$tmp/isolated profile"
folder="$tmp/Models SSD/text-models"
mkdir -p "$HOME" "$folder"

repo=Qwen/Qwen3-VL-8B-Instruct-GGUF
revision=f982a07559d4a2f6c8744d840bf6fccab30eea96
file=Qwen3VL-8B-Instruct-Q4_K_M.gguf
sha=67d1659bfe71b89d50b45a4ad1a9e5b997e5bb16ce5da66a6a6167abd569e9e2
model="$folder/${sha:0:16}-$file"
echo "Fetching $repo/$file for local text inference"
curl -q -fsSL --proto '=https' --proto-redir '=https' --retry 3 --connect-timeout 20 \
     --max-time 600 --retry-max-time 720 -o "$model" \
     "https://huggingface.co/$repo/resolve/$revision/$file"
test "$(shasum -a 256 "$model" | cut -d' ' -f1)" = "$sha"
echo "Verified $file against its published SHA-256."

python3 - "$engine" "$server" "$model" <<'PY'
import contextlib, http.client, json, os, socket, subprocess, sys, time
from pathlib import Path

engine, server, model = (Path(arg).resolve() for arg in sys.argv[1:])
home = Path.home().resolve()
discovery = home / "hex-helper-run/engine.json"
env = dict(HOME=str(home), XDG_RUNTIME_DIR=str(home), PATH="/usr/bin:/bin:/usr/sbin:/sbin",
           LANG="en_US.UTF-8")
auth = None

def api(op, timeout=30, **args):
    # No proxy, redirects, CLI tokens or external providers.
    conn = http.client.HTTPConnection("127.0.0.1", auth["port"], timeout=timeout)
    try:
        conn.request("POST", "/api/" + op, json.dumps(args), {
            "Content-Type": "application/json", "Authorization": "Bearer " + auth["token"]})
        response = conn.getresponse()
        result = json.load(response)
        if response.status != 200:
            raise RuntimeError(f"{op}: {result.get('error', response.status)}")
        return result
    finally:
        conn.close()

proc = subprocess.Popen([engine, "engine"], env=env, cwd=home)
try:
    for _ in range(300):
        if proc.poll() is not None:
            raise RuntimeError("Hex Helper engine failed to start")
        if discovery.exists():
            auth = json.loads(discovery.read_text())
            break
        time.sleep(0.1)
    if auth is None:
        raise RuntimeError("Missing discovery data in isolated profile")
    storage = api("model-storage", action="set", path=str(model.parent.parent))
    assert storage["available"] and Path(storage["path"]).samefile(model.parent.parent)
    scan = api("model-market", action="scan", managedOnly=True)
    entry = next(i for i in scan["items"] if Path(i["path"]) == model and i["managed"])
    if not (scan["runtime"] and scan["bundled"]):
        raise RuntimeError("AI Market did not find the bundled runtime")
    rt = api("runtime-start", timeout=240, kind="gguf", path=entry["path"], compute="auto")
    if not rt["running"] or not rt["bundled"] or rt["kind"] != "gguf" or rt["path"] != entry["path"]:
        raise RuntimeError("Managed GGUF runtime did not start")
    local = dict(provider="managed", port=rt["port"])
    deadline = time.monotonic() + 180
    while True:
        try:
            models = api("catalog", **local)
            if any(m["id"] == "hex-helper" for m in models):
                break
            raise RuntimeError("Model alias absent from catalog")
        except RuntimeError:
            if time.monotonic() >= deadline or not api("connections")["runtime"]["running"]:
                raise
            time.sleep(1)
    processes = subprocess.check_output(["/bin/ps", "-axww", "-o", "ppid=", "-o", "command="], text=True)
    if not any(row.strip().split(None, 1)[0] == str(proc.pid) and str(server) in row
               for row in processes.splitlines() if row.strip()):
        raise RuntimeError("Managed model does not use this app's llama-server")
    # Confirm that even a loopback client cannot infer without the engine's secret.
    with contextlib.closing(http.client.HTTPConnection("127.0.0.1", rt["port"], timeout=30)) as client:
        client.request("POST", "/v1/chat/completions", "{}", {"Content-Type": "application/json"})
        if client.getresponse().status != 401:
            raise RuntimeError("Expected HTTP 401 for unauthenticated inference")
    print("AI Market detected the existing file and launched the bundled server.", flush=True)
    answer = api("assist-text", timeout=260, **local, model="hex-helper", task="ask",
                 text="The workshop takes place in Paris.", language="en",
                 question="Which city hosts the workshop? Reply with the city name only.")
    if "paris" not in answer["text"].lower():
        raise RuntimeError("Local response did not contain the expected city")
    if api("runtime-stop", port=rt["port"])["running"]:
        raise RuntimeError("Model still running after stop")
    with socket.socket() as check:
        check.settimeout(2)
        if check.connect_ex(("127.0.0.1", rt["port"])) == 0:
            raise RuntimeError("Model port still open after stop")
    print("Qwen3-VL 8B Q4_K_M text inference returned Paris. Managed server stopped.")
finally:
    if auth and proc.poll() is None:
        with contextlib.suppress(Exception):
            api("shutdown", timeout=5)
    try:
        proc.wait(timeout=15)
    except subprocess.TimeoutExpired:
        proc.kill()
        proc.wait()
        raise
PY
