# SPDX-License-Identifier: AGPL-3.0-only
"""Desktop full-script review and round trip against a loopback model fixture.
Set HEX_TEST_BIN and optionally HEX_TEST_BROWSER, then run with Python Playwright.
No cloud service, real API key, browser profile or microphone is needed.
"""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import subprocess as sp
import tempfile
import threading
import time
import zipfile

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
BIN = Path(os.environ.get("HEX_TEST_BIN", ROOT / "target/debug/hex-helper")).resolve()
KEY = "test-key-not-for-projects"
LAST = "The final uncited passage is included. Son satır."
NOTE = "Revised speaker notes for the first diagram."
MARKUP = "<script>window.unexpectedExecution=true</script>"


def changes(request):
    if request["target_section"] == 2:
        # Unrelated changes must be rejected even when the model proposes them.
        return {"title": "Unwanted title", "theme": "paper", "order": [5, 4, 3, 2, 1],
                "sections": [{"section": 1, "notes": "Unwanted change"},
                             {"section": 2, "title": "Compare the delays"}]}
    if request["output"] == "brief":
        return {"summary": "A shorter summary."}
    if request["output"] == "report":
        return {"sections": [{"section": 1, "body": "A clearer introduction."}]}
    return {"title": "From speech to screen", "theme": "ocean", "sections": [
        {"section": 1, "notes": NOTE, "body": "Quoted material " + MARKUP,
         "visual": {"kind": "comparison", "title": "Input and output",
                    "items": [{"label": "Signal", "detail": "Speech"},
                              {"label": "Result", "detail": "Text"}]}}]}


class Model(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        assert self.path == "/v1/chat/completions"
        assert self.headers["Authorization"] == "Bearer " + KEY
        payload = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        assert payload["model"] == "review-fixture" and KEY not in str(payload)
        request = json.loads(payload["messages"][-1]["content"])
        self.server.requests.append(request)
        change = changes(request)
        change["message"] = f"Review {len(self.server.requests)} complete"
        body = json.dumps({"choices": [{"message": {"content": json.dumps(change)}}]}).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


def save(page, folder, kind):
    page.click("#saveTab")
    panel = page.locator("#draftView .exports")
    panel.locator("select").first.select_option(kind)
    panel.locator("input:not([type=checkbox])").first.fill("Review-" + kind)
    panel.locator("input:not([type=checkbox])").last.fill(str(folder))
    with page.expect_response("**/api/publish-file") as response:
        panel.locator("button.primary").click()
    assert response.value.ok
    path = Path(response.value.json()["path"])
    assert path.is_file() and path.parent == folder
    return path


def exercise(page, model, home):
    def draft():
        return page.evaluate("maker.draft")

    def review(output, edit=""):
        previous = draft()
        before = len(model.requests)
        if edit:
            page.fill("#editText", edit)
            page.click("#reviewApply")
        else:
            page.click("#reviewAuto")
        expect(page.locator("#makeStatus")).to_contain_text(f"Review {before+1} complete")
        assert len(model.requests) == before + 1
        sent = model.requests[-1]
        assert sent["output"] == output and sent["edit_request"] == edit
        assert sent["mode"] == ("edit" if edit else "auto")
        assert [p["text"] for p in sent["script"]] == passages
        assert sent["script"][-1]["text"] == LAST
        assert sent["project"]["title"] == previous["title"]
        received = sent["project"]["sections"]
        assert len(received) == len(previous["sections"])
        for src, dst in zip(previous["sections"], received):
            for key in ["notes", "body", "title", "points", "visual"]:
                assert dst[key] == src[key]
        assert not page.evaluate("!!window.unexpectedExecution")
        return draft()

    page.wait_for_selector("#stage:not(:empty)")
    page.click("#make")
    page.click("#visualExample")
    page.wait_for_selector(".interactivePreview .studioVisual")
    original = draft()
    assert len(original["sections"]) == 5
    page.select_option("#makeProvider", "local")
    page.fill("#makePort", str(model.server_port))
    page.fill("#makeModel", "review-fixture")
    page.fill("#makeKey", KEY)
    page.click("#reviewOptions summary")
    # Use more than the previous 18k cited-excerpt budget and include uncited text.
    passages = original["sources"] + [f"Sample {i}. " + "Speech to text. " * 22 + "End."
                                     for i in range(75)] + [LAST]
    script = home / "script.txt"
    script.write_text("\n".join(passages), encoding="utf-8")
    page.set_input_files("#reviewPicker", script)
    expect(page.locator("#reviewScript")).to_have_value(script.read_text(encoding="utf-8"))
    auto = review("web")
    assert auto["theme"] == "ocean"
    assert auto["sections"][0]["notes"] == NOTE
    assert auto["sections"][0]["visual"]["kind"] == "comparison"
    expect(page.locator(".interactivePreview.ocean")).to_contain_text(MARKUP)
    assert page.locator("#draftView script").count() == 0
    page.click("#reviewOptions summary")
    page.select_option("#reviewTarget", "2")
    edited = review("web", "Shorten the second heading.")
    assert model.requests[-1]["target_section"] == 2
    assert edited["sections"][1]["title"] == "Compare the delays"
    assert edited["theme"] == auto["theme"] and edited["title"] == auto["title"]
    assert edited["sections"][0] == auto["sections"][0]
    page.click("#reviewUndo")
    assert draft() == auto
    page.click("#reviewUndo")
    assert draft() == edited
    page.click("#briefTab")
    assert review("brief", "Shorten the abstract.")["summary"] == "A shorter summary."
    page.click("#reportTab")
    assert review("report", "Clarify the introduction.")["sections"][0]["body"] == "A clearer introduction."
    page.click("#reviewUndo")
    page.click("#slidesTab")
    assert draft() == original  # Website changes never leak into a presentation.
    review("slides")
    page.click("#webTab")
    assert draft() == edited
    web = save(page, home, "web")
    ppt = save(page, home, "slides")
    html = web.read_text(encoding="utf-8")
    assert MARKUP not in html and KEY not in html and LAST not in html
    with zipfile.ZipFile(ppt) as archive:
        assert archive.testzip() is None
        assert NOTE.encode() in archive.read("ppt/notesSlides/notesSlide2.xml")
        for part in archive.namelist():
            assert KEY.encode() not in archive.read(part) and LAST.encode() not in archive.read(part)

    # Even extra page scripts outside the JSON block must stay inert during import.
    web.write_text(html + MARKUP, encoding="utf-8")
    for path, kind in [(web, "web"), (ppt, "slides")]:
        page.set_input_files("#sourceFile", path)
        page.wait_for_selector("#reviewOptions[open]")
        expect(page.locator("#reviewScript")).to_have_value("")
        assert not page.evaluate("!!window.unexpectedExecution")
        reopened = draft()
        assert reopened["theme"] == "ocean" and reopened["title"] == auto["title"]
        assert NOTE in reopened["sections"][0]["notes"]
        assert not reopened["sources"]
        before = len(model.requests)
        page.click("#reviewAuto")
        expect(page.locator("#makeStatus")).to_have_class("bad")
        assert len(model.requests) == before
        page.set_input_files("#reviewPicker", script)
        expect(page.locator("#reviewScript")).to_have_value(script.read_text(encoding="utf-8"))
        revised = review(kind)
        assert revised["sources"] == passages


def run(scenario=exercise):
    with tempfile.TemporaryDirectory() as tmp, ThreadingHTTPServer(("127.0.0.1", 0), Model) as model:
        home = Path(tmp)
        env = dict(os.environ, HOME=tmp, XDG_DATA_HOME=str(home / "data"),
                   XDG_CONFIG_HOME=str(home / "config"), XDG_RUNTIME_DIR=str(home / "run"),
                   HEX_HELPER_NO_LAUNCH="1")
        model.requests = []
        worker = threading.Thread(target=model.serve_forever, daemon=True)
        worker.start()
        engine = sp.Popen([BIN, "engine"], env=env, stdout=sp.DEVNULL)
        try:
            path = home / "run/hex-helper-run/engine.json"
            for _ in range(150):
                if path.exists():
                    break
                time.sleep(.04)
            info = json.loads(path.read_text())
            with sync_playwright() as pw:
                browser = pw.chromium.launch(executable_path=os.environ.get("HEX_TEST_BROWSER"), headless=True)
                page = browser.new_page(viewport={"width": 1360, "height": 920})
                errors = []
                page.on("pageerror", lambda e: errors.append(str(e)))
                page.on("dialog", lambda prompt: prompt.accept())
                page.set_default_timeout(7000)
                page.goto(f"http://127.0.0.1:{info['port']}/#{info['token']}")
                scenario(page, model, home)
                assert not errors, errors
                browser.close()
        finally:
            engine.terminate()
            engine.wait(timeout=10)
            model.shutdown()
            worker.join(timeout=3)
    print("Desktop review and HTML/PPTX round trip OK")


if __name__ == "__main__":
    run()
