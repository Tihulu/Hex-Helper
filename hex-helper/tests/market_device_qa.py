# SPDX-License-Identifier: AGPL-3.0-only
"""Desktop tests with simulated translation workers."""
import os,json,time,tempfile,sys
from pathlib import Path
import subprocess as sp
from playwright.sync_api import sync_playwright
def f(p,data='',exe=False):
 p.parent.mkdir(parents=True,exist_ok=True)
 p.write_text(data)
 if exe:p.chmod(0o700)
def test(home,page):
    page.wait_for_selector("#stage:not(:empty)")
    page.click("#market")
    mode=page.locator(".testTools select").first
    assert mode.locator("option").all_text_contents()==["Auto","CPU only","GPU only","Compare CPU vs GPU"]
    a=page.locator(".modelRow").filter(has_text="Argos").first
    n=page.locator(".modelRow").filter(has_text="NLLB")
    mode.select_option("compare")
    n.locator('button').first.click()
    n.get_by_text("Test passed").wait_for()
    print(n.inner_text())
    assert "Fixture GPU" in n.inner_text() and "230 MiB" in n.inner_text() and "CPU" in n.inner_text()
    a.locator('button').first.click()
    a.get_by_text("1 of 2 passed").wait_for()
    print(a.inner_text())
    assert "GPU unavailable" in a.inner_text() and "CPU" in a.inner_text()
    mode.select_option("gpu")
    a.locator('button').first.click()
    a.get_by_text("Test failed").wait_for()
    mode.select_option("cpu")
    a.locator('button').first.click()
    a.get_by_text("Test passed").wait_for()
    mode.select_option("auto")
    page.get_by_text("Test all · 3",exact=True).click()
    page.get_by_text("Test all · 3",exact=True).wait_for()
    assert page.get_by_text("Test passed",exact=True).count()==3
    assert not page.evaluate("document.documentElement.scrollWidth>innerWidth")
    print("PASS four modes and batch")
with tempfile.TemporaryDirectory(dir=os.getcwd()) as tmp:
 home=Path(tmp)
 app=home/'data/jarvis/hex-helper'
 for code in ('en-tr','de-en'):
    p=app/'translation-pairs'/code
    f(p/'model/model.bin');f(p/'sentencepiece.model');f(p/'metadata.json',json.dumps(dict(zip(('from_code','to_code'),code.split('-')))))
 py="#!"+sys.executable+"\nimport sys, json\n"
 f(app/'translation-runtime-v1/.hex-ready'); f(app/'translation-runtime-v1/bin/python3',py+"""for l in sys.stdin:
 print(json.dumps({'reason':'gpu'} if json.loads(l)['testDevice']=='gpu' else dict(device='cpu',translated='test',inferenceMs=14)),flush=True)
""",True)
 for q in ['config.json','model.safetensors','tokenizer.json']:f(app/'translator-models/nllb-600m'/q)
 f(app/'neural-runtime-v1/.hex-ready'); f(app/'neural-runtime-v1/bin/python3',py+"""for l in sys.stdin:
 print(json.dumps(dict(translated='success',device='cpu' if json.loads(l)['testDevice']=='cpu' else 'cuda',gpu='Fixture GPU' if json.loads(l)['testDevice']!='cpu' else '',memoryMiB=230,memoryKind='peak',inferenceMs=17)),flush=True)
""",True)
 env=dict(os.environ, HOME=tmp, XDG_DATA_HOME=str(home / "data"),PATH=tmp+":"+os.environ['PATH'],
                   XDG_CONFIG_HOME=str(home / "config"), XDG_RUNTIME_DIR=str(home / "run"),
                   HEX_HELPER_NO_LAUNCH="1")
 child=sp.Popen([os.environ['HEX_TEST_BIN'],'engine'],env=env,stdout=sp.DEVNULL)
 try:
    info=home/'run/hex-helper-run/engine.json'
    for _ in range(125):
        if info.exists():break
        time.sleep(.05)
    info=json.loads(info.read_text())
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.getenv('HEX_TEST_BROWSER'),headless=True)
        page=browser.new_page(viewport={'width':1366,'height':768})
        page.set_default_timeout(7500)
        page.on('pageerror',lambda e: print(e))
        page.goto(f"http://127.0.0.1:{info['port']}/#{info['token']}")
        test(home,page)
        browser.close()
 finally:
    child.terminate();child.wait(timeout=10)
