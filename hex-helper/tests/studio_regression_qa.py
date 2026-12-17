# SPDX-License-Identifier: AGPL-3.0-only
"""Offline regression checks. Run with the same environment as review_qa.py."""
import json
import re
import zipfile

from playwright.sync_api import expect
import review_qa as qa


def scope(p,m,h):
    p.wait_for_selector("#stage:not(:empty)")
    p.click("#make")
    fake="synthetic@example.org"
    draft=dict(title="Training",summary="Ask "+fake,lang="en",sources=["Ask "+fake,"Second sentence."],sections=[
        dict(title="Training",body="Ask "+fake,refs=[1],notes="Contact "+fake),
        dict(title="Testing",body="Check the platform.",refs=[2])],
        web=[dict(title=f"Source {i}", url=f"https://example.org/p/{i}",text=f"Note {i} on testing.",engine="wiki") for i in range(1,17)])
    proj=h/"project.json"
    proj.write_text(json.dumps(dict(version=1,draft=draft)))
    p.set_input_files("#sourceFile",proj)
    expect(p.locator("#makeStatus")).to_contain_text("Project loaded.")
    p.select_option("#makeProvider","local")
    p.fill("#makePort",str(m.server_port)); p.fill("#makeModel","review-fixture");p.fill("#makeKey",qa.KEY)
    p.click("#sourceTab")
    p.click("#researchBox summary")
    p.uncheck("#researchSelectAll")
    print("Selected",p.locator("#researchCount").text_content())
    p.click("#reviewOptions summary")
    p.uncheck("#reviewResearch")
    p.click("#redact")
    expect(p.locator("#docSource")).to_have_value('Ask [email]\nSecond sentence.')
    p.click("#reviewPreview")
    preview = p.input_value("#reviewPayload")
    assert fake not in preview and not json.loads(preview)["project"]["web"]
    p.keyboard.press("Escape")
    print("After masking source/review",p.input_value("#docSource"), p.input_value("#reviewScript"))
    p.click("#reviewAuto")
    expect(p.locator("#makeStatus")).to_contain_text("Review 1 complete")
    assert not m.requests[0]["external"]
    assert fake not in json.dumps(m.requests[0])
    print("Model saw unselected sources",len(m.requests[0]["external"]),"project contains email",fake in str(m.requests[0]["project"]),"script contains email",fake in str(m.requests[0]["script"]))
    p.click("#sourceTab")
    print('After masking + Auto Enhance, source:',p.input_value("#docSource"))
    p.click("#useDemo")
    print("After Use demo, source/review",p.input_value("#docSource")[:40], p.input_value("#reviewScript")[:40])
    p.click("#reviewAuto")
    expect(p.locator("#makeStatus")).to_contain_text("Review 2 complete")
    assert "two microphone positions" in m.requests[1]["script"][0]["text"]
    print("Use demo script seen by model",m.requests[1]["script"][0])
    p.click("#saveTab")
    box=p.locator("#draftView .exports")
    box.locator("select").first.select_option("slides")
    box.locator("input:not([type=checkbox])").first.fill("Keep-this-name")
    box.locator("input:not([type=checkbox])").last.fill(str(h))
    p.click("#reviewAuto")
    expect(p.locator("#makeStatus")).to_contain_text("Review 3 complete")
    assert m.requests[2]["output"] == box.locator("select").first.input_value() == "slides"
    assert box.locator("input:not([type=checkbox])").first.input_value() == "Keep-this-name"
    print("Save slides -> Auto Enhance, request",m.requests[2]["output"],"result",box.locator("select").first.input_value(),"filename",box.locator("input:not([type=checkbox])").first.input_value())
    p.click("#editTab")
    p.click("#reviewOptions summary")
    p.select_option("#reviewTarget","2")
    print("Before reordering",p.locator("#reviewTarget").evaluate("e=>e.selectedOptions[0].textContent"))
    p.locator(".editBlock").first.get_by_text("↓", exact=True).click()
    print("After reordering",p.locator("#reviewTarget").evaluate("e=>e.selectedOptions[0].textContent"))
    p.fill("#editText","Expand the Testing section.")
    p.click("#reviewApply")
    expect(p.locator("#makeStatus")).to_contain_text("Review 4 complete")
    x=m.requests[3]
    print("Section edited after reorder:",x["project"]["sections"][x["target_section"]-1]["title"])
    print("Selected scope after one chat turn",p.locator("#reviewTarget").evaluate("e=>e.selectedOptions[0].textContent"))
    assert x["target_section"] == 1
    assert x["project"]["sections"][0]["title"] == "Testing"
    assert p.input_value("#reviewTarget") == "1"


def reopen(p,m,h):
    p.wait_for_selector("#stage:not(:empty)");p.click("#make")
    def load(draft):
        proj=h/"project.json"
        proj.write_text(json.dumps(dict(version=1,draft=draft)))
        with p.expect_response("**/api/draft") as res:p.set_input_files("#sourceFile",proj)
        assert res.value.ok
        expect(p.locator("#makeStatus")).to_contain_text("Project loaded.")
    def ppt():
        p.click("#slidesTab")
        print("Preview",p.locator(".deckControls b").inner_text())
        ppt=qa.save(p,h,"slides")
        with zipfile.ZipFile(ppt) as z:
            print("Export size",ppt.stat().st_size,"slide count",len([i for i in z.namelist() if re.fullmatch(r'ppt/slides/slide[0-9]+.xml',i)]))
        with p.expect_response("**/api/ppt-import") as res:p.set_input_files("#sourceFile",ppt)
        assert res.value.ok
        expect(p.locator("#makeStatus")).to_contain_text("Imported slide text")
        assert p.evaluate("maker.draft.sections.length") == len(draft["sections"])
        print("Reopen result",p.locator("#makeStatus").text_content())
    draft=dict(title="Training",summary="Samples",lang="en",sources=["Sample."],sections=[
        dict(title=f"Section {i}",body=f"Paragraph {i}",refs=[1],notes="Contact",webRefs=[i]) for i in range(1,13)],
        web=[dict(title=f"Source {i}", url=f"https://example.org/p/{i}",text=f"Note {i} on testing.",engine="wiki") for i in range(1,17)])
    load(draft)
    ppt()
    draft["sections"]=[dict(title="Training",body="A "*100,notes="B "*1150,refs=[1])]
    draft["web"]=[]
    load(draft)
    ppt()
    draft["sections"]=[dict(title="Training",body="Measure",notes="Testing",refs=[1],visual=dict(title="Speed",kind="bar",items=[dict(label="A",value=10),dict(label="B",value=20)]))]
    draft["sources"]=["A is 10, B is 20"]
    load(draft)
    print("Visual before",p.evaluate("!!maker.draft.sections[0].visual"))
    web=qa.save(p,h,"web")
    with p.expect_response("**/api/draft") as res:p.set_input_files("#sourceFile",web)
    assert res.value.ok
    expect(p.locator("#makeStatus")).to_contain_text("Check chart values")
    visual = p.evaluate("maker.draft.sections[0].visual")
    assert visual["illustrative"] and [row["value"] for row in visual["items"]] == [10, 20]
    print("Visual after",p.evaluate("!!maker.draft.sections[0].visual"),p.locator("#makeStatus").text_content())


if __name__ == "__main__":
    qa.run(scope)
    qa.run(reopen)
