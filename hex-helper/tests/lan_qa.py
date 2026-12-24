# SPDX-License-Identifier: AGPL-3.0-only
"""Desktop-to-browser test on loopback with the real local engine and no AI.
Set HEX_TEST_BIN and optionally HEX_TEST_BROWSER, then run with Python Playwright.
"""
import json
import os
from pathlib import Path
import socket
import subprocess as sp
import tempfile
import time
import zipfile

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
BIN = Path(os.environ.get("HEX_TEST_BIN", ROOT / "target/debug/hex-helper")).resolve()


def check(home, env, connection):
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ.get("HEX_TEST_BROWSER"), headless=True)
        host = browser.new_page(viewport={"width": 1360, "height": 920})
        host.on("pageerror", lambda e: errors.append(str(e)))
        host.on("dialog", lambda prompt: prompt.accept())
        host.set_default_timeout(6500)
        host.goto(f"http://127.0.0.1:{connection['port']}/#{connection['token']}")
        host.wait_for_selector("#stage:not(:empty)")
        host.click("#integration")
        host.locator(".connectionGrid input").first.fill("127.0.0.1")
        host.locator(".connectionGrid input").nth(1).fill(str(port))
        host.click(".connectionDesk .primary")
        host.wait_for_selector(".lanOn")
        host.wait_for_selector("#integration.lanRunning", state="attached")
        private = sp.check_output([BIN, "serve", "--status"], env=env, text=True).strip()
        assert private.startswith(f"http://127.0.0.1:{port}/#")
        secret = private.split("#", 1)[1]
        assert secret and secret != connection["token"]
        assert secret not in host.locator(".connectionDesk").text_content()
        host.click(".connectionDesk summary")
        host.wait_for_selector(".connectionDesk details pre:not(:empty)")
        assert host.locator(".connectionDesk details pre").text_content() == private

        # The guide is generated on the host. It must not include either web token.
        host.locator(".connectionDesk .formats button").last.click()
        host.set_viewport_size({"width": 360, "height": 800})
        host.locator(".connectionDesk section:visible > label input").fill(str(home))
        host.click(".connectionDesk .primary:visible")
        host.wait_for_selector(".guideSaved:visible")
        guide, = home.glob("*.md")
        text = guide.read_text()
        assert secret not in text and connection["token"] not in text
        assert "opencode mcp list" in text and "prepare_draft" in text
        assert text == sp.check_output([BIN, "ai-guide"], env=env, text=True)
        assert host.evaluate("document.getElementById('content').scrollWidth <= document.getElementById('content').clientWidth")

        # A second, isolated browser profile uses only the one-time server URL.
        remote = browser.new_page(viewport={"width": 390, "height": 840})
        remote.on("pageerror", lambda e: errors.append(str(e)))
        remote.set_default_timeout(6500)
        remote.goto(private)
        remote.wait_for_selector("#creator[open]")
        assert remote.evaluate("document.getElementById('creator').scrollWidth <= innerWidth")
        assert "#" not in remote.url
        assert remote.locator("#makeProvider").input_value() == "offline"
        remote.fill("#docSource", "Record the sample. Measure the echo. Compare the results.")
        remote.select_option("#makeIntent", "slides")
        remote.route("**/api/production", lambda route: route.abort("internetdisconnected"), times=1)
        remote.click("#createDoc")
        remote.wait_for_selector(".deckViewer")
        assert not remote.locator("#reviewDock").is_visible()
        remote.click("#saveTab")
        with remote.expect_download() as request:
            remote.click(".exports button.primary")
        with zipfile.ZipFile(request.value.path()) as archive:
            assert archive.testzip() is None
            assert "ppt/slides/slide2.xml" in archive.namelist()
        host.locator(".connectionDesk .formats button").first.click()
        host.click(".lanStop")
        host.wait_for_selector(".connectionGrid input", state="attached")
        expect(host.locator("#integration.lanRunning")).to_have_count(0)
        with socket.socket() as sock:
            sock.settimeout(1)
            assert sock.connect_ex(("127.0.0.1", port)) != 0
        assert not errors, errors
        browser.close()


def run():
    with tempfile.TemporaryDirectory() as tmp:
        home = Path(tmp)
        env = dict(os.environ, HOME=tmp, XDG_DATA_HOME=str(home / "data"),
                   XDG_CONFIG_HOME=str(home / "config"), XDG_RUNTIME_DIR=str(home / "run"),
                   HEX_HELPER_NO_LAUNCH="1")
        engine = sp.Popen([BIN, "engine"], env=env, stdout=sp.DEVNULL)
        try:
            path = home / "run/hex-helper-run/engine.json"
            for _ in range(150):
                if path.exists():
                    break
                time.sleep(.04)
            check(home, env, json.loads(path.read_text()))
        finally:
            engine.terminate()
            engine.wait(timeout=10)
        print("LAN studio and AI guide OK")


if __name__ == "__main__":
    run()
