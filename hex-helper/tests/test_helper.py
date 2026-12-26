# SPDX-License-Identifier: AGPL-3.0-only
"""Integration tests in an isolated HOME. No desktop, Hex model or microphone required."""
from contextlib import contextmanager
import http.client
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
import json
import os
from pathlib import Path
import re
import shutil
import subprocess as sp
import sys
import tempfile
import threading
import time
import unittest

ROOT=Path(__file__).resolve().parents[1]
MOCK_HEX="""import sys, pathlib, wave
p=pathlib.Path(sys.argv[2])
assert sys.argv[1]=='transcribe'
if p.name=='mic.wav':
 with wave.open(str(p)) as w:
  assert (w.getframerate(),w.getnchannels(),w.getsampwidth())==(16000,1,2)
  print('Mikrofon denemesi',w.getnframes())
else:
 print('İstanbul — Köln. <script>broken()</script> 100%')
"""
MOCK_PULSE="""import sys
if 'get-default-source' in sys.argv:
 print('alsa_input.usb')
else:
 print('[{"name":"alsa_input.usb","description":"USB Test"},{"name":"speaker.monitor","description":"Skip me"}]')
"""
MOCK_AUDIO="""import sys,time
assert '--device=alsa_input.usb' in sys.argv
for i in range(5000):
 sys.stdout.buffer.write(b'\\x20\\x10'*3200)
 sys.stdout.buffer.flush()
 time.sleep(.017)
"""


@contextmanager
def mock_server(server):
    with ThreadingHTTPServer(("127.0.0.1",0),server) as httpd:
        t=threading.Thread(target=httpd.serve_forever,daemon=True)
        t.start()
        try:
            yield httpd.server_port
        finally:
            httpd.shutdown()
            t.join(3)


class Mock(BaseHTTPRequestHandler):
    def log_message(self,*args):
        pass

    def send(self,data,code=200):
        self.send_response(code)
        self.end_headers()
        if data:
            self.wfile.write(json.dumps(data).encode())


class Hex(Mock):
    first=dict(segment=0,startMs=0,endMs=500,text="Bir")
    second=dict(segment=1,startMs=500,endMs=800,text="İki")
    final=threading.Event()
    pushed=threading.Event()

    def do_GET(self):
        assert self.headers["Authorization"]=="Bearer test"
        assert self.headers["X-Hex-Stream-Token"]=="test-stream"
        assert self.path=="/streams/9/events"
        self.send_response(200)
        self.send_header("Content-Type","text/event-stream")
        self.end_headers()
        def event(**kw):
            self.wfile.write(("data: "+json.dumps(kw)+"\n\n").encode())
            self.wfile.flush()
        event(type="ready")
        self.pushed.wait(4)
        event(type="segment",**self.first)
        event(type="partial",stable="İ",tentative="ki")
        self.final.wait(6)
        event(type="final",segments=[self.first,self.second])

    def do_POST(self):
        assert self.headers["Authorization"]=="Bearer test"
        raw=self.rfile.read(int(self.headers["Content-Length"]))
        if self.path=="/streams":
            assert json.loads(raw)==dict(sampleFormat="s16le",sampleRate=16000)
            self.final.clear()
            self.pushed.clear()
            return self.send(dict(id=9,ownerToken="test-stream",partials=True,model="Test"),201)
        assert self.headers["X-Hex-Stream-Token"]=="test-stream"
        if self.path.endswith("/audio"):
            assert raw
            self.pushed.set()
            return self.send(None,204)
        self.final.set()
        self.send(dict(segments=[self.first,self.second]))


class Model(Mock):
    def do_GET(self):
        assert self.path=="/v1/models"
        self.send(dict(data=[dict(id="local-test")]))

    def do_POST(self):
        assert self.path=="/v1/chat/completions"
        assert self.headers["Authorization"]=="Bearer test-key"
        body=json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        assert body["model"]=="local-test" and not body["stream"]
        text=json.loads(body["messages"][1]["content"])
        assert "İstanbul" in text["transcript"]
        self.send(dict(choices=[dict(message=dict(content="Local answer"))]))


class StudioModel(Mock):
    requests=[]
    def do_POST(self):
        payload=json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        self.requests.append(payload)
        if self.path=="/v1/embeddings":
            vector=[0.,0.] if payload["model"]=="bad" else [5,3]
            self.send(dict(data=[dict(index=i,embedding=vector) for i in range(len(payload["input"]))]))
        elif self.path=="/v1/chat/completions":
            self.send(dict(choices=[dict(message=dict(content="Model result"))]))
        else:
            self.send({},404)


class Suite(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        home=Path(tmp.name)/"A test home"
        home.mkdir()
        self.root=home
        self.env=dict(os.environ, HOME=str(home),XDG_DATA_HOME=str(home/"data"),
                      XDG_RUNTIME_DIR=str(home/"run"),XDG_CONFIG_HOME=str(home/".config"),LANG="C.UTF-8",
                      PATH=str(home)+":"+os.environ["PATH"],HEX_HELPER_NO_LAUNCH="1")
        for cmd,src in (("hex",MOCK_HEX),("parec",MOCK_AUDIO),("pactl",MOCK_PULSE)):
            exe=home/cmd
            exe.write_text("#!/usr/bin/env python3\n"+src)
            exe.chmod(0o700)
        self.cli=[os.environ.get("HEX_TEST_BIN",str(ROOT/"target/debug/hex-helper"))]
        self.env["HEX_HELPER_BINARY"]=self.cli[0]
        self.process=sp.Popen([*self.cli,"engine"],env=self.env,stdout=sp.DEVNULL)
        self.addCleanup(self.cleanup)
        info=home/"run/hex-helper-run/engine.json"
        for _ in range(150):
            if info.exists():
                break
            time.sleep(.02)
        self.conn=json.loads(info.read_text())
        self.assertEqual(info.stat().st_mode&0o777,0o600)
        self.assertEqual(self.api("status")["state"],"idle")

    def cleanup(self):
        self.process.terminate()
        self.process.wait(timeout=10)

    def cli_run(self,*args,raw=None):
        return sp.check_output([*self.cli,*args],text=True,env=self.env,input=raw,timeout=10)

    def api(self,op,expected=200,headers=None,**args):
        c=http.client.HTTPConnection("127.0.0.1",self.conn["port"],timeout=6)
        h={"Content-Type":"application/json","Authorization":"Bearer "+self.conn["token"]}
        h.update(headers or {})
        try:
            c.request("POST","/api/"+op,json.dumps(args).encode(),h)
            r=c.getresponse()
            data=json.loads(r.read())
            self.assertEqual(r.status,expected,data)
            return data
        finally:
            c.close()

    def test_remote_studio_binds_two_addresses_and_isolates_desktop(self):
        import socket, base64, io, zipfile
        with socket.socket() as sock:
            sock.bind(("127.0.0.1",0))
            port=sock.getsockname()[1]
        args=dict(address="127.0.0.1",also="127.0.0.2",port=port)
        self.api("lan-start",expected=400,**dict(args,also="0.0.0.0"))
        self.api("lan-start",expected=400,**dict(args,also=args["address"]))
        with socket.socket() as occupied:
            occupied.bind((args["also"],port))
            occupied.listen()
            self.api("lan-start",expected=400,**args)
            self.assertFalse(self.api("lan-status")["running"])
        links=self.cli_run("serve","--address",args["address"],"--also",args["also"],"--port",str(port)).splitlines()
        self.assertEqual(len(links),2)
        self.assertEqual(self.cli_run("serve","--status").splitlines(),links)
        key=links[0].split("#")[1]
        self.assertNotEqual(key,self.conn["token"])
        def send(i,path,data=None,status=200,**override):
            host=links[i].split("/")[2]
            client=http.client.HTTPConnection(host,timeout=5)
            headers={"Authorization":"Bearer "+key,"Origin":"http://"+host,"Content-Type":"application/json"} if data is not None else {}
            headers.update(override)
            try:
                client.request("GET" if data is None else "POST",path,None if data is None else json.dumps(data),headers)
                r=client.getresponse()
                payload=r.read().decode()
                self.assertEqual(r.status,status,payload[:120])
                if data is None:
                    self.assertNotIn(key,payload)
                    self.assertIn("no-store",r.getheader("Cache-Control"))
                    return payload
                return json.loads(payload)
            finally:
                client.close()
        self.assertIn('id="creator"',send(0,"/"))
        self.assertIn("HexRemote.init",send(1,"/desktop.js"))
        self.assertIn(".remote #creator",send(0,"/desktop.css"))
        self.assertIn("svg",send(1,"/icon.svg"))
        send(0,"/app.js",status=403)
        send(1,"/api/setup",{},403)
        send(1,"/api/status",{},403,Authorization="Bearer "+self.conn["token"])
        send(1,"/api/status",{},403,Origin=links[0].split("/#")[0])
        send(1,"/api/status",{},403,Host=links[0].split("/")[2])
        self.assertIn("version",send(1,"/api/status",{}))
        stats=self.api("lan-status")["links"]
        self.assertIsNotNone(stats[0]["opened"])
        self.assertIsNone(stats[0]["authorized"])
        self.assertIsNotNone(stats[1]["authorized"])
        draft=send(0,"/api/prepare",dict(source="Measure the echo. Compare results. Repeat the test.",output="slides"))
        ticket=send(0,"/api/compose",dict(draft,provider="offline",size=5,mode="general",lang="en"))
        for _ in range(60):
            result=send(1,"/api/production",dict(ticket,retain=True))
            if result["state"]!="running":break
            time.sleep(.025)
        self.assertEqual(result["state"],"ready",result)
        self.assertEqual(result,send(0,"/api/production",ticket))
        ppt=send(1,"/api/download",dict(draft=result["draft"],format="slides",theme="ink"))
        with zipfile.ZipFile(io.BytesIO(base64.b64decode(ppt["data"]))) as f:
            self.assertIsNone(f.testzip())
            self.assertIn("ppt/slides/slide2.xml",f.namelist())
        self.api("lan-stop")
        for ip in [args["address"],args["also"]]:
            with socket.socket() as sock:
                sock.settimeout(1)
                self.assertNotEqual(sock.connect_ex((ip,port)),0)
        self.api("lan-start",**args)
        send(0,"/api/status",{},403)
        self.api("lan-stop")

    @unittest.skipUnless(shutil.which("openssl"),"OpenSSL needed for an ephemeral certificate")
    def test_https_control_needs_local_approval_and_revokes(self):
        import hashlib,socket,ssl
        with socket.socket() as sock:
            sock.bind(("127.0.0.1",0))
            port=sock.getsockname()[1]
        args=dict(address="127.0.0.1",port=port,fullControl=True)
        state=self.api("lan-start",**args)
        authority=f"127.0.0.1:{port}"
        origin="https://"+authority
        self.assertTrue(state["url"].startswith(origin+"/#"))
        invite=state["url"].split("#")[1]
        def send(path,key="",expected=200,data=None,**extra):
            # The pinned fingerprint comes from the independent local engine.
            context=ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
            context.check_hostname=False
            context.verify_mode=ssl.CERT_NONE
            client=http.client.HTTPSConnection(authority,context=context,timeout=8)
            try:
                client.connect()
                cert=client.sock.getpeercert(binary_form=True)
                self.assertEqual(hashlib.sha256(cert).digest().hex(":").upper(),state["control"]["fingerprint"])
                if key:
                    client.request("POST","/api/"+path,json.dumps(data or {}),{
                        "Authorization":"Bearer "+key,"Content-Type":"application/json","Origin":origin,**extra})
                else:
                    client.request("GET",path)
                response=client.getresponse()
                result=response.read().decode()
                self.assertEqual(response.status,expected,(path,result[:120]))
                return json.loads(result) if key else result
            finally:
                client.close()
        self.assertIn("controlLogin",send("/"))
        self.assertIn("globalThis.HexControl=",send("/desktop.js"))
        self.assertNotIn(invite,send("/desktop.js"))
        self.assertNotIn("globalThis.HexRemote=",send("/desktop.js"))
        send("setup",invite,400)
        send("pair",invite,403,Origin="http://"+authority)
        send("pair",self.conn["token"],403)
        pair=send("pair",invite)
        key=pair["key"]
        self.assertNotEqual(key,invite)
        send("pair",invite,403)
        send("setup",key,400)
        send("start",key,400)
        send("lan-approve",key,403,dict(code=pair["code"]))
        self.assertFalse(send("paired",key)["approved"])
        self.api("lan-approve",400,code="wrong")
        pending=self.api("lan-status")
        self.assertEqual(pending["control"]["code"],pair["code"])
        self.assertNotIn(key,json.dumps(pending))
        self.assertNotIn(invite,json.dumps(pending))
        self.cli_run("serve","--approve",pair["code"])
        self.assertTrue(send("paired",key)["approved"])
        self.assertEqual(send("setup",key)["home"],str(self.root))
        send("lan-status",key,403)
        send("lan-stop",key,403)
        send("lan-start",key,403)
        send("window",key,403)
        send("setup",key,403,Host="wrong.example")
        self.assertTrue(send("choose",key)["fallback"])
        self.assertIn("items",send("browse",key))
        self.assertIn("devices",send("devices",key))
        self.assertIn("settings",send("setup",key))
        self.assertNotIn("outputStorage",send("setup",key))
        send("output-storage",key,400,dict(action="set",path=""))
        self.assertIn("accounts",send("connections",key))
        self.assertIn("media",send("media",key))
        self.assertIn("cameras",send("meeting-devices",key))
        self.assertIn("text",send("ai-guide",key))
        self.assertEqual(send("preferences",key,data={"settings":{"ui":"tr"}})["ui"],"tr")
        self.assertEqual(self.api("setup")["settings"]["ui"],"tr")
        sid=send("start",key)["id"]
        self.assertEqual(self.await_state("recording")["owner"],"controller")
        self.wait_for_audio()
        send("mark",key,data={"label":"Phone"})
        send("pause",key)
        self.await_state("paused")
        send("resume",key)
        self.await_state("recording")
        send("stop",key)
        self.await_state("done")
        self.assertEqual(send("list",key)[0]["id"],sid)
        self.assertTrue(any(row["kind"]=="mark" for row in send("read",key,data={"id":sid})["rows"]))
        send("start",key)
        self.await_state("recording")
        send("disconnect",key)
        self.await_state("done")
        send("setup",key,403)
        send("pair",invite,403)
        self.api("lan-stop")
        state=self.api("lan-start",**args)
        send("setup",key,403)
        self.api("lan-stop")

    def await_state(self,*values,draft=False):
        for _ in range(150):
            state=self.api("status")
            if state["state"] in values and (not draft or state.get("draft")):
                return state
            time.sleep(.03)
        self.fail("Unexpected state: "+repr(state))

    def file_session(self):
        path=self.root/"file.mp3"
        path.write_bytes(b"synthetic")
        sid=self.api("start",file=str(path),settings={"title":"Ses • İstanbul"})["id"]
        self.await_state("done")
        return sid

    def mcp(self,*requests):
        lines=[dict(jsonrpc="2.0",method=key,id=i,params=args) for i,(key,args) in enumerate(requests)]
        lines.insert(1,dict(jsonrpc="2.0",method="notifications/initialized"))
        raw=self.cli_run("mcp",raw="".join(json.dumps(r)+"\n" for r in lines))
        return [json.loads(r) for r in raw.splitlines()]

    def test_auth_and_prefs(self):
        self.api("status",403,headers={"Authorization":"Bearer bad"})
        self.api("status",403,headers={"Origin":"http://example.org"})
        self.api("status",403,headers={"Host":"example.org"})
        self.api("preferences",400,settings={"key":"do not persist"})
        self.api("preferences",400,settings={"folder":123})
        self.api("preferences",settings={"ui":"tr","fmt":"md"})
        setup=self.api("setup")
        self.assertEqual(setup["settings"]["ui"],"tr")
        self.assertEqual(len(setup["audio"]["devices"]),1)
        self.api("start",400,settings={"device":"speaker.monitor"})
        self.api("start",400,settings={"folder":"../escape"})
        self.assertEqual(self.api("status")["state"],"idle")
        self.assertIn("servers",setup["opencode2"]["mcp"])
        self.assertEqual(setup["opencode1"],json.loads(self.cli_run("opencode","--v1")))

    def test_stream_and_dedup(self):
        with mock_server(Hex) as port:
            p=self.root/"data/hex"
            p.mkdir()
            (p/"local-api.json").write_text(json.dumps(dict(port=port,token="test")))
            sid=self.api("start",settings={"mode":"stream","fmt":"srt"})["id"]
            self.assertEqual(self.await_state("recording",draft=True)["draft"],"İki")
            self.assertEqual(len(self.api("read",id=sid)["rows"]),1)
            self.api("stop")
            self.await_state("done")
            sess=self.api("read",id=sid)
            self.assertEqual([r["text"] for r in sess["rows"]],["Bir","İki"])
            srt=Path(sess["session"]["path"]).read_text()
            self.assertEqual(srt.count("-->"),2)
            self.assertIn("00:00:00,500 --> 00:00:00,800",srt)

    def wait_for_audio(self, start=0):
        # Wait for the synthetic source to deliver frames, even on a busy CI runner.
        for _ in range(150):
            if self.api("status")["elapsed"] >= start + 600:
                return
            time.sleep(.025)
        self.fail("Audio capture did not advance")

    def test_cli_pause_and_stop(self):
        sid=json.loads(self.cli_run("start","--title","Deneme","--language","tr"))["id"]
        self.await_state("recording")
        self.api("start",400)
        self.api("forget",400,id=sid)
        self.wait_for_audio()
        self.api("mark",label="Konu değişti")
        self.api("pause")
        ms=self.await_state("paused")["elapsed"]
        time.sleep(.1)
        self.assertEqual(ms,self.api("status")["elapsed"])
        self.api("resume")
        self.await_state("recording")
        self.wait_for_audio(ms)
        self.cli_run("stop")
        self.await_state("done")
        rows=self.api("read",id=sid)["rows"]
        self.assertEqual(len([r for r in rows if r["kind"]=="mark"]),1)
        self.assertGreaterEqual(len(rows),3)
        # The fast fixture can finish several 8-second windows during CLI startup.
        speech=[r for r in rows if r["kind"]=="speech"]
        self.assertTrue(any(r["start"]==ms for r in speech))
        self.assertEqual([r["end"] for r in speech[:-1]],[r["start"] for r in speech[1:]])
        self.assertEqual(len(self.api("read",id=sid,after=rows[-2]["seq"])["rows"]),1)

    def test_file_history_export(self):
        sid=self.file_session()
        self.assertEqual(self.api("list",query="100%")[0]["id"],sid)
        self.assertEqual(self.api("list",query="istanbul")[0]["id"],sid)
        self.assertEqual(self.api("list",query="absent"),[])
        path=Path(self.api("read",id=sid)["session"]["path"])
        self.assertEqual(path.stat().st_mode&0o777,0o600)
        self.assertIn("İstanbul",path.read_text())
        folder=self.root/"Çalışma"
        args=dict(id=sid,title="../../deneme",folder=str(folder))
        self.api("export",400,fmt="srt",**args)
        md=Path(self.api("export",fmt="md",**args)["path"])
        md2=Path(self.api("export",fmt="md",**args)["path"])
        self.assertNotEqual(md,md2)
        self.assertEqual(md.parent,folder)
        js=Path(self.api("export",fmt="json",**args)["path"])
        self.assertIn("Köln",json.loads(js.read_text())["entries"][0]["text"])
        self.api("forget",id=sid)
        self.assertTrue(path.exists())
        self.assertFalse(self.api("list"))

    def test_mcp_scope(self):
        sid=self.file_session()
        def tool(name,**args):
            return "tools/call",dict(name=name,arguments=args)
        init=("initialize",dict(protocolVersion="2025-11-25"))
        result=self.mcp(init,("tools/list",{}),tool("list_sessions"),tool("read_session",id=sid),
                        tool("start"),tool("list_sessions",limit=-1))
        self.assertEqual(result[0]["result"]["protocolVersion"],"2025-11-25")
        self.assertEqual({t["name"] for t in result[1]["result"]["tools"]},
                         {"list_sessions","read_session","list_bookmarks","search_sessions","prepare_draft","validate_draft"})
        self.assertNotIn(sid,json.dumps(result))
        self.assertTrue(all(x["result"]["isError"] for x in result[3:]))
        self.api("share",id=sid,enabled=True)
        answer=self.mcp(init,tool("search_sessions",query="100%"),tool("read_session",id=sid),
                        tool("list_bookmarks",id=sid))
        self.assertIn("Köln",json.dumps(answer,ensure_ascii=False))
        self.assertNotIn(str(self.root),json.dumps(answer))
        self.api("share",id=sid,enabled=False)
        self.assertNotIn(sid,json.dumps(self.mcp(init,tool("list_sessions"))))

    def test_mcp_guide(self):
        sid=self.file_session()
        self.api("share",id=sid,enabled=True)
        client=self.root/"opencode"
        client.write_text('#!/bin/sh\ntouch "$HOME/unexpected"\n')
        client.chmod(0o700)
        config=self.root/".config/opencode/opencode.jsonc"
        config.parent.mkdir(parents=True,exist_ok=True)
        original='// private config\n{"key":"never-copy-this"}'
        config.write_text(original)
        guide=self.cli_run("ai-guide")
        ui=self.api("ai-guide")
        self.assertEqual(guide,ui["text"])
        blocks=[json.loads(s) for s in re.findall(r"```json\n(.*?)\n```",guide,re.S)]
        machine,v2,v1,generic=blocks[:4]
        self.assertEqual(machine["detected_clients"]["opencode"],str(client))
        self.assertIn({"path":str(config),"exists":True},machine["user_config_candidates"])
        self.assertEqual(v2,json.loads(self.cli_run("opencode")))
        self.assertEqual(v1,json.loads(self.cli_run("opencode","--v1")))
        self.assertEqual(generic,ui["config"])
        entry=generic["mcpServers"]["hex-helper"]
        self.assertEqual([entry["command"],*entry["args"]],machine["launch_argv"])
        for secret in [sid,self.conn["token"],"never-copy-this","Köln","journal.sqlite3"]:
            self.assertNotIn(secret,guide)
        self.env["OPENCODE_CONFIG_CONTENT"]='{"test":"secret-override"}'
        self.assertNotIn("secret-override",self.cli_run("ai-guide"))
        del self.env["OPENCODE_CONFIG_CONTENT"]
        target=self.root/"guide copies"
        path=Path(self.cli_run("ai-guide","--folder",str(target)).strip())
        self.assertEqual(path.read_text(),guide)
        self.assertEqual(path.stat().st_mode&0o777,0o600)
        path.write_text("Existing file")
        copy=Path(self.api("ai-guide",folder=str(target))["path"])
        self.assertNotEqual(path,copy)
        self.assertEqual(path.read_text(),"Existing file")
        self.assertEqual(copy.read_text(),guide)
        self.assertEqual(config.read_text(),original)
        self.assertFalse((self.root/"unexpected").exists())

    def test_mcp_drafts_and_time_range(self):
        sid=self.file_session()
        private=self.file_session()
        self.api("share",id=sid,enabled=True)
        init=("initialize",dict(protocolVersion="2025-11-25"))
        def tool(name,**args):
            return "tools/call",dict(name=name,arguments=args)
        def decode(reply):
            self.assertFalse(reply["result"].get("isError"),reply)
            return json.loads(reply["result"]["content"][0]["text"])
        prompt=("prompts/get",dict(name="summarize_session",arguments=dict(id=sid)))
        uri="hex-helper://help/usage"
        answers=self.mcp(init,("resources/list",{}),("resources/read",dict(uri=uri)),
                         ("prompts/list",{}),prompt,tool("read_session",id=sid,view="overview"),
                         tool("read_session",id=sid,start_ms=0,end_ms=1,limit=1),
                         tool("search_sessions",id=sid,query="Köln"),tool("list_bookmarks",id=sid),
                         tool("prepare_draft",id=sid,output="slides",lang="tr",size=3))
        self.assertIn("prompts",answers[0]["result"]["capabilities"])
        self.assertEqual(answers[1]["result"]["resources"][0]["uri"],uri)
        self.assertIn("prepare_draft",answers[2]["result"]["contents"][0]["text"])
        self.assertNotIn(str(self.root),json.dumps(answers))
        self.assertNotIn(private,json.dumps(answers))
        self.assertEqual(answers[3]["result"]["prompts"][0]["name"],"summarize_session")
        self.assertIn(sid,answers[4]["result"]["messages"][0]["content"]["text"])
        self.assertGreater(decode(answers[5])["overview"]["entries"],0)
        first=decode(answers[6])
        self.assertEqual(first["items"][0]["seq"],first["next_after"])
        self.assertEqual(decode(answers[7])["items"][0]["session"],sid)
        self.assertEqual(decode(answers[8])["items"],[])
        project=decode(answers[9])
        self.assertEqual(project["version"],1)
        self.assertTrue(project["draft"]["sections"][0]["notes"])
        self.assertIn("Köln",project["draft"]["sources"][0])
        review=self.mcp(init,tool("validate_draft",draft=project["draft"]),
                        tool("read_session",id=sid,after=first["next_after"],end_ms=1),
                        tool("read_session",id=sid,start_ms=10,end_ms=5),
                        tool("prepare_draft",id=sid,provider="cloud"),
                        tool("prepare_draft",id=private),tool("search_sessions",id=private,query="Köln"),
                        tool("validate_draft",draft={}))
        self.assertEqual(decode(review[1]),project)
        self.assertEqual(decode(review[2])["items"],[])
        self.assertTrue(all(r["result"]["isError"] for r in review[3:]))
        self.api("share",id=sid,enabled=False)
        revoked=self.mcp(init,prompt,tool("prepare_draft",id=sid),tool("read_session",id=sid,view="overview"))
        self.assertIn("error",revoked[1])
        self.assertTrue(all(r["result"]["isError"] for r in revoked[2:]))
        self.assertNotIn(sid,json.dumps(revoked))

    def test_models(self):
        sid=self.file_session()
        with mock_server(Model) as port:
            self.assertEqual(self.api("models",port=port),["local-test"])
            args=dict(port=port,id=sid,key="test-key",task="summary",model="local-test",language="tr")
            self.assertEqual(self.api("assist",**args)["text"],"Local answer")
            self.api("assist",400,scope="marks",**args)
            self.assertNotIn("test-key",json.dumps(self.api("setup")))

    def test_model_catalog_translation_and_research_plan(self):
        class Many(Mock):
            ids = ["jan-v3/" + str(i) for i in range(10)] + ["embed-local"]
            def do_GET(self):
                self.send(dict(data=[dict(id=i, name=i) for i in self.ids]))
            def do_POST(self):
                payload=json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                assert payload["model"]==self.ids[8]
                if len(payload["messages"])==2:
                    return self.send({"error":{"message":"system role not supported"}},400)
                assert payload["messages"][0]["role"]=="user"
                self.send(dict(choices=[dict(message=dict(content="Guten Morgen"))]))
        with mock_server(Many) as port:
            catalog=self.api("catalog",provider="local",port=port)
            self.assertEqual([x["id"] for x in catalog],Many.ids)
            self.assertTrue(catalog[-1]["embedding"])
            result=self.api("translate-text",engine="local",source="tr",target="de",text="Günaydın",port=port,model=Many.ids[8])
            self.assertEqual(result["text"],"Guten Morgen")
            self.assertEqual(self.api("research-plan",provider="local",port=port,query="test",model=Many.ids[8])["query"],"Guten Morgen")
        # Cloud destination needs explicit approval and a compatible provider.
        self.api("translate-text",400,engine="cloud",provider="openai",source="auto",target="de",text="Günaydın",model="model")
        self.api("translate-text",400,engine="cloud",provider="local",allowCloud=True,source="auto",target="de",text="Günaydın",model="model")
        self.api("translate-text",400,engine="cloud",provider="openai",allowCloud=True,source="auto",target="de",text="Günaydın",model="model")
        self.api("translate-text",400,engine="cloud",provider="openai",allowCloud=True,source="tr",target="de",text="x"*6001,model="model")
        with mock_server(Many) as port:
            automatic=self.api("translate-text",engine="local",source="auto",target="de",text="Günaydın",port=port,model=Many.ids[8])
            self.assertEqual(automatic["text"],"Guten Morgen")
            self.assertEqual(automatic["source"],"auto")
        one=self.api("save-translation",folder=str(self.root),title="Example",target="de",text="Guten Morgen")
        two=self.api("save-translation",folder=str(self.root),title="Example",target="de",text="Anderer Text")
        self.assertNotEqual(one["path"],two["path"])
        self.assertEqual(Path(one["path"]).read_text(),"Guten Morgen")
        self.assertEqual(Path(two["path"]).read_text(),"Anderer Text")
        self.api("save-translation",400,folder=str(self.root),title="Example",target="../invalid",text="x")
        self.assertEqual(self.api("translate-text",engine="offline",source="tr",target="tr",text="Merhaba")["text"],"Merhaba")
        self.api("translate-text",400,engine="offline",source="tr",target="de",text="Merhaba")
        for value in ("auto","light","medium","performance"):
            self.assertEqual(self.api("preferences",settings={"performance":value})["performance"],value)
        self.api("preferences",400,settings={"performance":"invalid"})

    def test_shared_assistant_text_and_cloud_consent(self):
        received=[]
        class TextAssistant(Mock):
            def do_POST(self):
                body=json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                received.append(body)
                self.send(dict(choices=[dict(message=dict(content="Review the equations"))]))
        with mock_server(TextAssistant) as port:
            res=self.api("assist-text",provider="local",port=port,model="model",
                         task="ask",question="What is the task?",text="Review the equations.",language="en")
        self.assertEqual(res["text"],"Review the equations")
        payload=json.loads(received[0]["messages"][1]["content"])
        self.assertEqual(payload["question"],"What is the task?")
        self.assertEqual(payload["transcript"],"Review the equations.")
        self.api("assist-text",400,provider="chatgpt",model="model",profile="missing",
                 task="summary",text="Private transcript",language="en")
        self.api("assist-text",400,provider="local",port=1,model="model",
                 task="ask",question="",text="x",language="en")
        self.api("research",400,engine="openai",provider="chatgpt",query="topic",profile="missing")
        r=self.api("research",engines=["openai"],provider="chatgpt",query="topic",profile="missing",allowSearch=True)
        self.assertEqual(r["items"],[])
        self.assertEqual(r["errors"][0]["engine"],"openai")
        saved=self.api("save-workspace-text",kind="tasks",folder=str(self.root),title="Example",text=res["text"])
        self.assertEqual(Path(saved["path"]).read_text(),res["text"])
        self.api("save-workspace-text",400,kind="../unsafe",folder=str(self.root),title="Example",text="x")

    def test_standalone_neural_inventory_requires_complete_shards(self):
        base=self.root/"data/jarvis/hex-helper/translator-models/nllb-600m"
        base.mkdir(parents=True)
        for name in ("config.json","tokenizer.json"):
            (base/name).write_text("{}")
        (base/"model.safetensors.index.json").write_text(json.dumps({"weight_map":{"a":"model-1.safetensors","b":"model-2.safetensors"}}))
        (base/"model-1.safetensors").write_bytes(b"fixture")
        def nllb():
            return next(m for m in self.api("media")["media"]["market"]["neural"] if m["id"]=="nllb")
        self.assertIsNone(nllb()["path"])
        (base/"model-2.safetensors").write_bytes(b"fixture")
        self.assertEqual(nllb()["path"],str(base))
        self.assertFalse(nllb()["ready"])

    def test_caption_style_persistence(self):
        style={"size":22,"font":"Georgia","color":"#abcdff","boxOpacity":0}
        self.api("preferences",settings={"captionStyle":style})
        self.api("preferences",settings={"ui":"tr"})
        self.assertEqual(self.api("setup")["settings"]["captionStyle"],style)
        for bad in ["invalid", {"font":"x"*1025}]:
            self.api("preferences",400,settings={"captionStyle":bad})
        self.assertEqual(self.api("setup")["settings"]["captionStyle"],style)

    def test_upgrade_refuses_busy_engine(self):
        script=["bash",str(ROOT/"install.sh")]
        sp.run(script,check=True,env=self.env,stdout=sp.DEVNULL)
        current=self.root/"data/jarvis/hex-helper/current"
        previous=current.resolve()
        self.api("start")
        self.await_state("recording")
        self.wait_for_audio()
        for state in ("recording","paused"):
            if state=="paused":
                self.api("pause")
                self.await_state(state)
            r=sp.run(script,env=self.env,capture_output=True,text=True)
            self.assertNotEqual(r.returncode,0)
            self.assertIn("busy",r.stderr.lower())
            self.assertEqual(current.resolve(),previous)
            self.assertEqual(self.api("status")["state"],state)
        self.api("stop")
        self.await_state("done")

    def test_bundled_model_is_not_a_prior_install(self):
        import hashlib
        package=self.root/"package"
        package.mkdir()
        for item in ["install.sh","README.md","PORTABLE.md"]:
            shutil.copyfile(ROOT/item,package/item)
        for folder in ["ui","extension"]:
            shutil.copytree(ROOT/folder,package/folder)
        pre=package/"prebuilt"
        (pre/"models").mkdir(parents=True)
        (pre/"runtimes").mkdir()
        binary=pre/"hex-helper"
        shutil.copy2(self.cli[0],binary)
        tiny=pre/"models/ggml-tiny-q5_1.bin"
        tiny.write_bytes(b"lmgg"+bytes(1048576))
        (pre/"checksums").write_text("".join(
            hashlib.sha256(f.read_bytes()).hexdigest()+"  "+str(f.relative_to(package))+"\n"
            for f in [binary,tiny]))
        env=dict(self.env)
        env.pop("HEX_HELPER_BINARY")
        def install():
            sp.run(["bash",str(package/"install.sh")],check=True,env=env,stdout=sp.DEVNULL)
        install()
        copy=self.root/"data/jarvis/hex-helper/current/models"/tiny.name
        self.assertEqual(copy.read_bytes(),tiny.read_bytes())
        inode=copy.stat().st_ino
        self.api("preferences",settings={"mediaModel":str(copy.resolve())})
        install()
        self.assertEqual(copy.stat().st_ino,inode)
        self.assertEqual(self.api("setup")["settings"]["mediaModel"],str(copy))

    def test_installer(self):
        for _ in range(2):
            sp.run(["bash",str(ROOT/"install.sh")],check=True,env=self.env,stdout=sp.DEVNULL)
        app=self.root/".local/bin/hex-helper"
        self.assertEqual(sp.check_output([str(app),"--version"],env=self.env,text=True).strip(),"0.12.17")
        current=self.root/"data/jarvis/hex-helper/current"
        self.assertIn(str(app),(current/"Hex-Helper-MCP.md").read_text())
        self.assertEqual(json.loads((current/"opencode-v2.json").read_text())["mcp"]["servers"]["hex-helper"]["command"],[str(app),"mcp"])
        desktop=self.root/"data/applications/io.github.Tihulu.HexHelper.desktop"
        self.assertIn(str(app),desktop.read_text())
        desktop_text=desktop.read_text()
        self.assertIn("StartupWMClass=io.github.Tihulu.HexHelper",desktop_text)
        self.assertIn("Icon=io.github.Tihulu.HexHelper",desktop_text)
        for size in (256,512):
            icon=self.root/f"data/icons/hicolor/{size}x{size}/apps/io.github.Tihulu.HexHelper.png"
            self.assertEqual(icon.read_bytes()[:8],b"\x89PNG\r\n\x1a\n")
            self.assertEqual(int.from_bytes(icon.read_bytes()[16:20],"big"),size)
        self.assertTrue((self.root/"data/icons/hicolor/scalable/apps/io.github.Tihulu.HexHelper.svg").is_file())
        self.assertTrue((self.root/"data/jarvis/hex-helper/current/hex-helper").is_file())
        if shutil.which("desktop-file-validate"):
            sp.run(["desktop-file-validate",str(desktop)],check=True)
        app.write_text("someone else's file")
        r=sp.run(["bash",str(ROOT/"install.sh")],env=self.env,capture_output=True)
        self.assertNotEqual(r.returncode,0)
        self.assertEqual(app.read_text(),"someone else's file")

    def test_rust_translation_runtime_setup_and_reuse(self):
        # A fake Python interface records the Rust-owned orchestration. No pip
        # download, model inference, shell injection or user installation.
        import sys
        fake=self.root/"python3"
        fake.write_text("#!"+sys.executable+"\n"+"""import json,sys,os,pathlib
home=pathlib.Path.home()
with (home/'runtime-calls').open('a') as log:print(json.dumps(sys.argv[1:]),file=log)
args=sys.argv[1:]
if '-m' in args and 'venv' in args:
    path=pathlib.Path(args[-1])
    (path/'bin').mkdir()
    (path/'bin/python3').symlink_to(home/'python3')
if 'install' in args and (home/'pip-fail').exists():sys.exit(1)
""")
        fake.chmod(0o700)
        rt=self.root/"data/jarvis/hex-helper/translation-runtime-v1"
        (self.root/"pip-fail").touch()
        self.api("market-install",400,id="translation-runtime")
        self.assertFalse(rt.exists())
        (self.root/"pip-fail").unlink()
        self.api("market-install",id="translation-runtime")
        self.assertTrue((rt/".hex-ready").is_file())
        calls=[json.loads(line) for line in (self.root/"runtime-calls").read_text().splitlines()]
        self.assertTrue(any("ctranslate2==4.6.1" in call and "sentencepiece==0.2.1" in call for call in calls))
        self.assertTrue(any(str(rt) in call and "venv" in call for call in calls))
        self.api("market-install",id="translation-runtime")
        self.assertEqual(len((self.root/"runtime-calls").read_text().splitlines()),len(calls))
        self.assertTrue(self.api("media")["media"]["market"]["localTranslation"])

    def test_market_reuses_existing_media_python_without_pip(self):
        import sys
        rt=self.root/".local/share/tihulu-tv-center/ai-runtime/bin"
        rt.mkdir(parents=True)
        py=rt/"python3"
        py.write_text("#!"+sys.executable+"\nimport sys\nassert 'HEX_RUNTIME_OK' in sys.argv[-1]\nprint('HEX_RUNTIME_OK')\n")
        py.chmod(0o700)
        self.api("market-install",id="translation-runtime")
        self.api("market-install",id="neural-runtime")
        base=self.root/"data/jarvis/hex-helper"
        for name in ["translation-runtime-v1","neural-runtime-v1"]:
            self.assertFalse((base/name).exists())
            self.assertEqual(json.loads((base/(name+".reuse.json")).read_text())["python"],str(py))
        self.assertTrue(self.api("media")["media"]["market"]["localTranslation"])

    def test_pipewire_fallback(self):
        (self.root/"pactl").write_text("#!/bin/sh\nexit 1\n")
        response=[{"type":"PipeWire:Interface:Node","info":{"props":{
            "media.class":"Audio/Source","node.name":"my.mic"}}}]
        for name,src in (("pw-record",MOCK_AUDIO.replace("'--device=alsa_input.usb'", "'my.mic'")),
                         ("pw-dump","print("+repr(json.dumps(response))+")")):
            path=self.root/name
            path.write_text("#!/usr/bin/env python3\n"+src)
            path.chmod(0o700)
        self.assertEqual(self.api("devices")["default"],"pw:my.mic")
        self.api("start")
        self.await_state("recording")
        time.sleep(.25)
        self.api("stop")
        self.await_state("done")

    def test_session_after_restart(self):
        sid=self.file_session()
        self.api("share",id=sid,enabled=True)
        self.api("shutdown")
        self.process.wait(timeout=5)
        answer=self.mcp(("initialize",{}),("tools/call",dict(name="list_sessions")))
        self.assertIn(sid,json.dumps(answer))
        self.assertFalse((self.root/"run/hex-helper-run/engine.json").exists())

    def test_disconnect_saves_final_packet(self):
        path=self.root/"parec"
        path.write_text("#!/usr/bin/env python3\n"+MOCK_AUDIO.replace("5000","6"))
        sid=self.api("toggle")["id"]
        self.await_state("error")
        item=self.api("read",id=sid)
        self.assertIn("disconnected", item["session"]["error"])
        self.assertIn("Mikrofon denemesi",item["rows"][0]["text"])
        self.assertIn("Mikrofon denemesi",Path(item["session"]["path"]).read_text())

    def test_gui_launcher_uses_private_file_and_no_auto_record(self):
        # Publish the full argument list atomically before the test reads it.
        fake=self.root/"brave-browser"
        fake.write_text('#!/bin/sh\nprintf "%s\\n" "$@" > "$HOME/args.tmp" && mv "$HOME/args.tmp" "$HOME/args"\n')
        fake.chmod(0o700)
        self.cli_run("gui")
        for _ in range(50):
            if (self.root/"args").exists():
                break
            time.sleep(.02)
        args=(self.root/"args").read_text()
        self.assertIn("--app=file://",args)
        self.assertIn("--class=io.github.Tihulu.HexHelper",args)
        self.assertIn("--name=io.github.Tihulu.HexHelper",args)
        self.assertIn("--user-data-dir="+str(self.root/"data/jarvis/hex-helper/desktop-ui-profile"),args)
        self.assertNotIn(self.conn["token"],args)
        self.assertIn(self.conn["token"],(self.root/"run/hex-helper-run/open.html").read_text())
        self.assertEqual(self.api("status")["state"],"idle")

    def test_flatpak_gui_uses_private_profile(self):
        fake=self.root/"flatpak"
        fake.write_text('#!/bin/sh\nif [ "$1" = info ]; then [ "$2" = com.brave.Browser ]; exit $?; fi\nprintf "%s\\n" "$@" > "$HOME/flatpak-args.tmp" && mv "$HOME/flatpak-args.tmp" "$HOME/flatpak-args"\n')
        fake.chmod(0o700)
        self.env["HEX_HELPER_BROWSER"]="flatpak"
        self.cli_run("gui")
        for _ in range(50):
            if (self.root/"flatpak-args").exists():break
            time.sleep(.02)
        args=(self.root/"flatpak-args").read_text()
        self.assertIn("run\ncom.brave.Browser",args)
        self.assertIn("--class=io.github.Tihulu.HexHelper",args)
        folder=self.root/".var/app/com.brave.Browser/data/hex-helper-desktop"
        self.assertIn("--user-data-dir="+str(folder/"profile"),args)
        self.assertNotIn(self.conn["token"],args)
        self.assertIn(self.conn["token"],(folder/"open.html").read_text())
        self.assertEqual((folder/"open.html").stat().st_mode&0o777,0o600)

    def test_window_guard(self):
        conn=http.client.HTTPConnection("127.0.0.1",self.conn["port"],timeout=8)
        headers={"Authorization":"Bearer "+self.conn["token"],"Content-Type":"application/json"}
        conn.request("POST","/api/window",b"{}",headers)
        r=conn.getresponse()
        self.assertIn(b"alive",r.readline())
        self.api("start",ui=True)
        self.await_state("recording")
        time.sleep(.25)
        r.close()
        conn.close()
        for _ in range(100):
            if self.api("status")["state"]=="done":
                break
            time.sleep(.2)
        self.assertEqual(self.api("status")["state"],"done")

    def test_tail_controls_and_privacy(self):
        for size in (1, 900, "30", True):
            self.api("start",400,buffer=size)
        self.api("preferences",400,settings={"buffer":30})
        sid=self.api("start")["id"]
        self.await_state("recording")
        time.sleep(.2)
        self.api("clip",400,id=sid,seconds=30)
        self.api("stop")
        self.await_state("done")
        self.assertFalse(any(self.root.rglob("*.wav")))
        self.assertNotIn("buffer",self.api("setup")["settings"])

    def test_tail_exact_wav_and_excerpt(self):
        import wave
        drive=self.root/"SSD · Recordings"
        drive.mkdir()
        self.api("output-storage",action="set",path=str(drive))
        j=json.loads(self.cli_run("start","--buffer","30"))
        sid=j["id"]
        self.await_state("recording")
        time.sleep(.4)
        self.api("pause")
        ms=self.await_state("paused")["available"]
        self.assertTrue(0<ms<=30000)
        self.api("clip",400,id=sid,seconds=60)
        self.api("clip",400,id="wrong",seconds=30)
        saved=json.loads(self.cli_run("clip","30"))
        self.assertTrue(drive.samefile(Path(saved["path"]).parent))
        self.assertTrue(drive.samefile(Path(self.api("read",id=sid)["session"]["path"]).parent))
        with wave.open(saved["path"],"rb") as wav:
            self.assertEqual(wav.getframerate(),16000)
            self.assertEqual(wav.getnframes(),ms*16)
            self.assertEqual(wav.readframes(1),b"\x20\x10")
            self.assertEqual(wav.getnchannels(),1)
        self.assertEqual(Path(saved["path"]).stat().st_mode&0o777,0o600)
        self.assertNotEqual(self.api("clip",seconds=30)["path"],saved["path"])
        self.assertIn("Mikrofon",self.api("excerpt",seconds=30)["text"])
        self.api("resume")
        self.await_state("recording")
        time.sleep(.22)
        self.api("stop")
        self.assertEqual(self.await_state("done")["available"],0)
        self.api("clip",400,seconds=30)
        out=json.loads(self.cli_run("excerpt","30","--save"))
        self.assertTrue(drive.samefile(Path(out["path"]).parent))
        self.assertEqual(Path(out["path"]).read_text(),out["text"]+"\n")

    def test_live_advances_only_confirmed_lines(self):
        with mock_server(StudioModel) as port:
            StudioModel.requests.clear()
            self.api("start")
            self.await_state("recording")
            # Wait for the fake recorder to supply audio, also on busy builders.
            for _ in range(150):
                if self.api("status").get("elapsed",0)>=1000:
                    break
                time.sleep(.03)
            else:
                self.fail("No audio from the test recorder")
            self.api("mark",label="Private marker")
            self.api("pause")
            self.await_state("paused")
            args=dict(port=port,model="q",task="translate",language="de",id=self.api("status")["id"])
            msg=self.api("live",**args)
            self.assertEqual(msg["text"],"Model result")
            self.assertNotIn("Private marker",str(StudioModel.requests))
            empty=self.api("live",**args,after=msg["after"])
            self.assertEqual(empty["text"],"")
            self.assertEqual(len(StudioModel.requests),1)
            args["task"]="summary"
            self.api("live",**args,previous="old notes")
            self.assertIn("old notes",str(StudioModel.requests))
            self.api("stop")
            self.await_state("done")

    def caption_recording(self,input="mic"):
        if input=="system":
            (self.root/"parec").write_text("#!/usr/bin/env python3\n"+MOCK_AUDIO.replace("assert '--device=alsa_input.usb' in sys.argv","assert '--device=speaker.monitor' in sys.argv"))
        sid=self.api("start",settings={"input":input,"chunk":1})["id"]
        self.await_state("recording")
        for _ in range(150):
            rows=[r for r in self.api("read",id=sid)["rows"] if r["kind"]=="speech"]
            if len(rows)>=2:break
            time.sleep(.04)
        else:self.fail("No finalized speech")
        self.api("mark",label="Do not translate")
        self.api("pause")
        self.await_state("paused")
        return sid,self.api("read",id=sid)["rows"]

    def test_floating_captions_system_and_local_translation(self):
        class CaptionModel(Mock):
            requests=[]
            def do_POST(self):
                assert self.headers["Authorization"]=="Bearer caption-key"
                body=json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                self.requests.append(body)
                if len(body["messages"])==2:
                    return self.send({"error":{"message":"system role not supported"}},400)
                assert "Mikrofon denemesi" in body["messages"][0]["content"]
                self.send(dict(choices=[dict(message=dict(content="German target only"))]))
        with mock_server(CaptionModel) as port:
            sid,rows=self.caption_recording("system")
            speech=next(r for r in rows if r["kind"]=="speech")
            mark=next(r for r in rows if r["kind"]=="mark")
            args=dict(id=sid,source="tr",target="de",engine="local",port=port,model="caption-q",key="caption-key")
            self.api("desktop-caption-start",400,**{**args,"id":"other"})
            self.api("desktop-caption-start",400,**{**args,"target":"bad"})
            token=self.api("desktop-caption-start",**args)["token"]
            self.api("desktop-caption-translate",400,token="invalid",seq=speech["seq"])
            self.api("desktop-caption-translate",400,token=token,seq=mark["seq"])
            r=self.api("desktop-caption-translate",token=token,seq=speech["seq"])
            self.assertEqual((r["text"],r["target"],r["source"],r["engine"]),("German target only","de","tr","local"))
            self.assertEqual(len(CaptionModel.requests),2)
            self.assertNotIn("caption-key",str(self.api("setup")))
            self.api("desktop-caption-heartbeat",token=token)
            self.api("desktop-caption-stop",token=token)
            self.api("desktop-caption-translate",400,token=token,seq=speech["seq"])
            token=self.api("desktop-caption-start",id=sid,source="tr",target="tr",engine="offline")["token"]
            r=self.api("desktop-caption-translate",token=token,seq=speech["seq"])
            self.assertEqual((r["text"],r["engine"]),(speech["text"],"original"))
            self.api("stop");self.await_state("done")
            self.api("desktop-caption-heartbeat",400,token=token)
            self.api("preferences",settings={"desktopCaptionMode":"both","desktopCaptionTarget":"de","desktopCaptionSource":"tr","desktopCaptionEngine":"argos"})
            self.assertEqual(self.api("setup")["settings"]["desktopCaptionTarget"],"de")
            self.api("preferences",400,settings={"desktopCaptionTarget":"invalid"})

    @unittest.skipUnless(sys.platform.startswith("linux"), "uses Linux process state")
    def test_floating_captions_reuse_and_stop_worker(self):
        base=self.root/"data/jarvis/hex-helper"
        rt=base/"translation-runtime-v1"
        (rt/"bin").mkdir(parents=True)
        (rt/".hex-ready").touch()
        pair=base/"translation-pairs/tr-en"
        (pair/"model").mkdir(parents=True)
        (pair/"metadata.json").write_text('{"from_code":"tr","to_code":"en"}')
        (pair/"model/model.bin").touch()
        (pair/"sentencepiece.model").touch()
        exe=rt/"bin/python3"
        exe.write_text("""#!/usr/bin/env python3
import os,json,sys,time,pathlib
home=pathlib.Path.home()
with (home/'caption-workers').open('a') as f:print(os.getpid(),file=f)
for line in sys.stdin:
    job=json.loads(line)
    assert job['source']=='tr' and job['target']=='en'
    if (home/'caption-block').exists():
        (home/'caption-waiting').touch()
        time.sleep(30)
    print(json.dumps({'translated':'English caption'}),flush=True)
""")
        exe.chmod(0o700)
        sid,rows=self.caption_recording()
        speech=[r for r in rows if r["kind"]=="speech"]
        token=self.api("desktop-caption-start",id=sid,source="tr",target="en",engine="argos")["token"]
        for row in speech[:2]:
            result=self.api("desktop-caption-translate",token=token,seq=row["seq"])
            self.assertEqual((result["text"],result["engine"]),("English caption","argos"))
        pids=(self.root/"caption-workers").read_text().splitlines()
        self.assertEqual(len(pids),1)
        pid=int(pids[0])
        (self.root/"caption-block").touch()
        errors=[]
        def slow():
            try:self.api("desktop-caption-translate",400,token=token,seq=speech[0]["seq"])
            except Exception as exc:errors.append(str(exc))
        t=threading.Thread(target=slow);t.start()
        for _ in range(200):
            if (self.root/"caption-waiting").exists():break
            time.sleep(.015)
        self.assertTrue((self.root/"caption-waiting").exists())
        self.api("desktop-caption-stop",token=token)
        t.join(3)
        self.assertFalse(t.is_alive())
        self.assertFalse(errors,errors)
        for _ in range(150):
            if not Path(f"/proc/{pid}").exists():break
            time.sleep(.015)
        self.assertFalse(Path(f"/proc/{pid}").exists(),"translation worker was not released")
        self.api("stop");self.await_state("done")

    def test_semantic_index_and_ask(self):
        with mock_server(StudioModel) as port:
            StudioModel.requests.clear()
            sid=self.file_session()
            plain=self.api("search",query="istanbul")
            self.assertEqual(plain["items"][0]["id"],sid)
            params=dict(port=port,embedding="vector")
            self.api("search",400,query="Turkish city",semantic=True,**params)
            self.assertFalse(StudioModel.requests)
            self.api("index",id=sid,**params)
            hit=self.api("search",query="Turkish city",semantic=True,**params)["items"][0]
            self.assertEqual(hit["id"],sid)
            self.assertAlmostEqual(hit["score"],1.,places=4)
            self.assertNotIn("path",hit)
            self.assertFalse(self.api("read",id=sid)["session"]["shared"])
            ref={k:hit[k] for k in ("id","seq","offset")}
            opts=dict(port=port,model="q",question="City?")
            self.api("answer",400,refs=[dict(ref,seq=-1)],**opts)
            ans=self.api("answer",refs=[ref],**opts)
            self.assertEqual(ans["text"],"Model result")
            self.assertIn("[1]",str(StudioModel.requests[-1]))
            self.api("unindex",id=sid)
            self.api("search",400,query="city",semantic=True,**params)
            self.api("index",id=sid,**params)
            self.api("forget",id=sid)
            self.api("search",400,query="city",semantic=True,**params)

    def test_failed_index_does_not_replace_previous_vectors(self):
        with mock_server(StudioModel) as port:
            sid=self.file_session()
            self.api("index",id=sid,port=port,embedding="vector")
            self.api("index",400,id=sid,port=port,embedding="bad")
            self.assertEqual(self.api("read",id=sid)["session"]["embedding"],"vector")
            self.api("live",400,id=sid,port=port,model="q",task="translate",language="de")
            self.api("excerpt",400,id=sid,seconds=60)

    def test_new_static_assets(self):
        for path in ("/","/desktop.js","/desktop.css","/app.js","/studio.js","/create.js","/style.css","/create.css","/appearance.js","/appearance.css","/market.js","/icon.svg"):
            c=http.client.HTTPConnection("127.0.0.1",self.conn["port"],timeout=5)
            try:
                c.request("GET",path)
                r=c.getresponse()
                self.assertEqual(r.status,200,path)
                self.assertIn("frame-ancestors 'none'",r.headers["Content-Security-Policy"])
                content=r.read()
                self.assertTrue(content)
                if path=="/":
                    self.assertEqual(len(re.findall(rb'(?:src|href)="/[^"]+?\.(?:js|css)"',content)),2)
                if path=="/desktop.js":
                    self.assertIn(b"function openMarket(",content)
                    if shutil.which("node"):
                        sp.run(["node","--check"],input=content,check=True)
            finally:
                c.close()

    def test_create_and_engine_cli(self):
        response=self.cli_run("compose","--input","-","--format","report","--format","slides",
                              "--format","draft","--folder",str(self.root),
                              raw="Kabloyu değiştirdik. Gecikme azaldı. Yeni ölçüm planladık.")
        files=[Path(json.loads(r)["path"]) for r in response.splitlines()]
        self.assertEqual([p.suffix for p in files],[".docx",".pptx",".json"])
        self.assertTrue(all(f.exists() for f in files))
        draft=json.loads(files[2].read_text())["draft"]
        self.assertIn("Gecikme",draft["sections"][0]["body"])
        self.assertEqual(self.api("status")["state"],"idle")
        self.assertFalse(self.api("list"))
        with self.assertRaises(sp.CalledProcessError):
            sp.run([*self.cli,"compose","--provider","deepseek","--input","-","--model","test"],
                   input="Never send",env=self.env,text=True,check=True,capture_output=True,timeout=20)

    def test_ui_contract(self):
        html=(ROOT/"ui/index.html").read_text().replace("<body>",(ROOT/"ui/lan.html").read_text())
        js="\n".join(f.read_text() for f in (ROOT/"ui").glob("*.js"))
        ids=re.findall(' id="([^"]+)"',html)
        self.assertEqual(len(set(ids)),len(ids))
        # Match our global ID helpers, excluding object methods such as Map.set.
        refs=re.findall(r'(?<![.$\w])(?:\$|action|set|val)\("([A-Za-z][A-Za-z0-9_-]*)"',js)
        self.assertFalse(set(refs)-set(ids),set(refs)-set(ids))
        for name in re.findall('data-icon="([^"]+)"',html):
            self.assertIn(name+':"',js)
        self.assertNotIn("eval(",js)
        if shutil.which("node"):
            for src in ("app.js","studio.js","create.js"):
                sp.run(["node","--check",str(ROOT/"ui"/src)],check=True)



    def test_meeting_separate_tracks_translation_no_journal_and_stop(self):
        # Distinguish the two PCM sources by amplitude. No real device/model.
        (self.root/"parec").write_text("#!/usr/bin/env python3\n"+"""import pathlib,sys,time,os
mic='--device=alsa_input.usb' in sys.argv
assert mic or '--device=speaker.monitor' in sys.argv
with (pathlib.Path.home()/'meeting-pids').open('a') as f: print(os.getpid(),file=f)
sample=b'\\x20\\x10' if mic else b'\\x30\\x20'
for i in range(5000):
    sys.stdout.buffer.write(sample*3200);sys.stdout.buffer.flush();time.sleep(.035)
""")
        (self.root/"hex").write_text("#!/usr/bin/env python3\n"+"""import sys,wave
with wave.open(sys.argv[2]) as w:
    print('My microphone' if w.readframes(1)==b'\\x20\\x10' else 'Their system audio')
""")
        class MeetingModel(Mock):
            def do_POST(self):
                b=json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                text=b["messages"][-1]["content"]
                self.send(dict(choices=[dict(message=dict(content="Translated "+text))]))
        with mock_server(MeetingModel) as port:
            a=dict(mic="alsa_input.usb",monitor="speaker.monitor",outSource="en",inSource="en",outTarget="de",inTarget="tr",timing="fast",engine="local",allowLocal=True,port=port,model="meeting-test",settings={"speech":"hex"})
            self.api("meeting-start",400,**a)
            m=self.api("meeting-start",allowCapture=True,**a);mid=m["id"]
            self.api("start",400)
            self.api("meeting-start",400,allowCapture=True,**a)
            self.api("meeting-camera-start",400,id=mid,device="/dev/video0-not-virtual")
            for _ in range(180):
                m=self.api("meeting-status",id=mid)
                if {c["side"] for c in m["cues"] if c.get("translated")}=={0,1}:break
                time.sleep(.025)
            self.assertEqual({c["side"] for c in m["cues"] if c.get("translated")},{0,1},m)
            for c in m["cues"]:
                self.assertEqual(c["text"],"My microphone" if c["side"]==0 else "Their system audio")
                self.assertGreater(c["end"],c["start"])
            self.assertEqual(self.api("status")["state"],"idle")
            self.assertEqual(self.api("list"),[])
            self.api("shutdown",400,ifIdle=True)
            self.api("meeting-stop",id=mid)
            for _ in range(140):
                if not self.api("status")["meetingActive"]:break
                time.sleep(.025)
            self.assertFalse(self.api("status")["meetingActive"])
            if sys.platform.startswith("linux"):self.assertTrue(all(not Path("/proc/"+pid).exists() for pid in (self.root/"meeting-pids").read_text().splitlines()))

    def test_research_transcript_plan_consent_and_cap(self):
        class ResearchPlanner(Mock):
            def do_POST(self):
                b=json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                assert "Schwarzschild" in b["messages"][-1]["content"]
                q=[{"query":"black hole research "+str(i),"reason":"evidence"} for i in range(6)]
                q.insert(0,{"query":"person@example.com","reason":"private"})
                self.send(dict(choices=[dict(message=dict(content=json.dumps({"queries":q})))]))
        with mock_server(ResearchPlanner) as port:
            a=dict(provider="local",port=port,model="planner",source="Schwarzschild geometry and Hawking radiation.",title="Lecture")
            self.api("research-transcript-plan",400,**a)
            r=self.api("research-transcript-plan",allowPlan=True,**a)
            self.assertEqual(len(r["queries"]),4)
            self.assertTrue(all("black hole" in q["query"] for q in r["queries"]))
            self.assertFalse(r["sampled"])

    def test_mix_and_output(self):
        src=MOCK_AUDIO.replace("assert '--device=alsa_input.usb' in sys.argv",
            "import pathlib\nwith (pathlib.Path.home()/'used').open('a') as f: print(' '.join(sys.argv),file=f)")
        (self.root/"parec").write_text("#!/usr/bin/env python3\n"+src)
        self.api("start",400,settings=dict(input="system",monitor="alsa_input.usb"))
        self.api("start",400,settings=dict(input="system",monitor="unknown.monitor"))
        for choice in ["mix","system"]:
            sid=self.api("start",settings=dict(input=choice,chunk=1,delay=3,monitor="speaker.monitor" if choice=="mix" else ""))["id"]
            state=self.await_state("recording")
            self.assertEqual((state["input"],state["delay"]),(choice,3))
            self.wait_for_audio()
            self.api("stop")
            self.await_state("done")
            devices=(self.root/"used").read_text()
            self.assertIn("speaker.monitor",devices)
            self.assertEqual("alsa_input.usb" in devices,choice=="mix")
            self.assertTrue(self.api("read",id=sid)["rows"])
            (self.root/"used").unlink()
        for settings in [dict(chunk=0),dict(delay=31),dict(input="other"),dict(speech="other")]:
            self.api("start",400,settings=settings)
        self.api("preferences",settings=dict(input="system"))
        self.cli_run("toggle")
        self.assertEqual(self.await_state("recording")["input"],"mic")
        for _ in range(120):
            if self.api("status")["elapsed"]>=800: break
            time.sleep(.025)
        self.cli_run("toggle")
        self.await_state("done")

    def native(self,*requests):
        import struct
        messages=bytearray()
        for i,v in enumerate(requests):
            payload=json.dumps(dict(v,id=i+1)).encode()
            messages+=struct.pack("=I",len(payload))+payload
        r=sp.run([*self.cli,"native"],input=messages,env=self.env,timeout=12,check=True,capture_output=True)
        packet=r.stdout
        replies=[]
        while packet:
            size,=struct.unpack("=I",packet[:4])
            replies.append(json.loads(packet[4:4+size]))
            packet=packet[4+size:]
        self.assertEqual([x["id"] for x in replies],list(range(1,len(requests)+1)))
        return replies

    def test_browser_isolation_and_save(self):
        import base64
        pcm=base64.b64encode(b"\x20\x10"*3200).decode()
        hello,bad,small,voice,done=self.native(dict(op="hello"),dict(op="list"),dict(op="pcm",data="AQ=="),
            dict(op="pcm",data=pcm),dict(op="close"))
        self.assertEqual(hello["version"],"0.12.17")
        self.assertNotIn("token",hello)
        self.assertIn("error",bad)
        self.assertIn("error",small)
        self.assertIn("3200",voice["text"])
        self.assertTrue(done["closed"])
        self.assertFalse(self.api("list"))
        saved,=self.native(dict(op="save",title="Tarayıcı",cues=[dict(start=1225,end=3050,text="Altyazı")]))
        self.assertEqual(saved["saved"],1)
        item=self.api("read",id=self.api("list")[0]["id"])
        self.assertFalse(item["session"]["shared"])
        self.assertEqual(item["rows"][0]["text"],"Altyazı")
        self.assertEqual(item["rows"][0]["start"],1225)
        self.assertFalse(self.api("connections")["accounts"]["profiles"])

    def test_subtitle_preferences_and_validation(self):
        import base64
        initial=self.api("setup")["settings"]
        self.assertEqual((initial["ui"],initial["liveLanguage"],initial["documentLanguage"]),("en","en","en"))
        self.api("preferences",settings=dict(ui="tr",liveLanguage="de",documentLanguage="en",language="tr"))
        self.api("preferences",settings=dict(liveLanguage="bogus"),expected=400)
        info,invalid,bad,over,dup,engine,start,voice=self.native(
            dict(op="hello"),dict(op="start",sourceLanguage="en;id"),
            dict(op="start",targets=["bad"]),dict(op="start",targets="en"),
            dict(op="start",targets=["tr","tr"]),dict(op="start",translator="http://example.org"),
            dict(op="start",sourceLanguage="en",speech="smart"),
            dict(op="pcm",data=base64.b64encode(b"\x20\x10"*3200).decode()))
        for result in (invalid,bad,over,dup,engine):
            self.assertIn("error",result)
        self.assertEqual(len(info["sources"].split()),100)
        self.assertTrue({"en","tr","es"}<=set(info["targets"].split()))
        self.assertEqual(len(info["targets"].split()),32)
        self.assertEqual(voice["language"],"en")
        self.assertIn("Hex CLI",start["backend"])
        self.assertEqual(self.api("setup")["settings"]["language"],"tr")
        self.assertEqual(self.api("setup")["settings"]["liveLanguage"],"de")
        excess,=self.native(dict(op="start",targets="en tr de pl nl fr ar".split()))
        self.assertIn("error",excess)

    def test_streaming_media_center_translation(self):
        import base64
        # Simulate the independently installed Media Center service, not a network model.
        rt=self.root/".local/share/tihulu-tv-center"
        runtime=rt/"ai-runtime"
        packages=self.root/".local/share/argos-translate/packages/translate-en_tr"
        for path in (packages,rt/"tv_center",rt/"textcenter",runtime/"bin"):
            path.mkdir(parents=True)
        for marker in (rt/"tv_center/cuda_faster_whisper.py",rt/"textcenter/compute.py",
                       rt/"tv_center/translation_worker.py",runtime/".tihulu-owned-ai-runtime",
                       runtime/".tihulu-argos-ready"):
            marker.touch()
        (packages/"metadata.json").write_text(json.dumps(dict(from_code="en",to_code="tr")))
        exe=runtime/"bin/python3"
        exe.write_text("""#!/usr/bin/env python3
import sys,os,json
assert os.environ["HF_HUB_OFFLINE"]=="1"
assert sys.argv[-2:]==["tv_center.translation_worker","--serve-argos"]
for i,line in enumerate(sys.stdin):
 req=json.loads(line)
 assert req["source"]=="en" and req["target"]=="tr"
 print(json.dumps({"translated":"Merhaba "+str(i)}),flush=True)
""")
        exe.chmod(0o700)
        with self.live_native() as (write,read):
            write(op="hello",id=1)
            self.assertEqual(read()["translation"]["pairs"],["en-tr"])
            write(op="start",id=2,speech="hex",sourceLanguage="en",targets=["tr","en","de"])
            self.assertIn("backend",read())
            for i in [3,4]:
                write(op="pcm",id=i,data=base64.b64encode(b"\x20\x10"*10000).decode())
                raw=read()
                self.assertIn("Mikrofon",raw["text"])
                self.assertTrue(raw["translating"])
                self.assertEqual(read(),dict(id=i,event="translation",text="Merhaba "+str(i-3),target="tr",engine="argos"))
                self.assertEqual(read(),dict(id=i,event="translation",done=True,missing=["de"],issues={"de":"missing_pair"}))
            write(op="close",id=5)
            self.assertTrue(read()["closed"])

    @contextmanager
    def live_native(self):
        import struct,select
        host=sp.Popen([*self.cli,"native"],stdin=sp.PIPE,stdout=sp.PIPE,env=self.env,bufsize=0)
        def write(**v):
            data=json.dumps(v).encode()
            host.stdin.write(struct.pack("=I",len(data))+data)
        def read():
            self.assertTrue(select.select([host.stdout],[],[],5)[0],"Native message missing")
            size,=struct.unpack("=I",host.stdout.read(4))
            return json.loads(host.stdout.read(size))
        try:
            yield write,read
        finally:
            host.stdin.close()
            host.wait(timeout=10)
            host.stdout.close()


    def whisper_fixture(self,name="ggml-small.bin"):
        import base64
        root=self.root/".local/share/tihulu-tv-center"
        m=root/"models"/name
        m.parent.mkdir(parents=True,exist_ok=True)
        m.write_bytes(b"lmgg"+b"\x00"*1048576)
        exe=root/"whisper-runtime/build/bin/whisper-cli"
        exe.parent.mkdir(parents=True,exist_ok=True)
        (root/"whisper-runtime/.tihulu-managed-whisper").touch()
        exe.write_text(r"""#!/usr/bin/env python3
import sys,pathlib,wave
args=sys.argv
lang=args[args.index("-l")+1]
assert "-ng" in args
with wave.open(args[args.index("-f")+1]) as wav:
    assert wav.readframes(50000)==b"\x1a\x02"*32000
translate="--translate" in args
with (pathlib.Path.home()/"calls").open("a") as out:
    print(lang,"en" if translate else "raw",file=out)
if translate:
    assert lang=="tr" and args[args.index("-m")+1].endswith("ggml-small.bin")
    if (pathlib.Path.home()/"fail").exists():
        sys.exit("PRIVATE EXCEPTION")
else:
    print("whisper_full_with_state: auto-detected language: tr (p = 0.96)",file=sys.stderr)
pathlib.Path(args[args.index("-of")+1]+".txt").write_text("Good morning" if translate else "Günaydın")
""")
        exe.chmod(0o700)
        return base64.b64encode(b"\x1a\x02"*32000).decode()

    def test_whisper_audio_english_and_partial_translation(self):
        pcm=self.whisper_fixture()
        with self.live_native() as (write,read):
            write(op="hello",id=1)
            found=read()["translation"]
            self.assertTrue(found["whisperEnglish"])
            self.assertFalse(found["worker"])
            write(op="start",id=2,speech="smart",sourceLanguage="auto",targets=["en","de"])
            self.assertIn("ggml-small.bin · CPU",read()["backend"])
            write(op="pcm",id=3,data=pcm)
            raw=read()
            self.assertEqual((raw["language"],raw["text"]),("tr","Günaydın"))
            self.assertNotIn("audio",raw)
            self.assertEqual(read(),dict(id=3,event="translation",target="en",engine="whisper",text="Good morning"))
            self.assertEqual(read()["issues"],{"de":"need_target_model"})
            (self.root/"fail").touch()
            write(op="start",id=4,speech="media",sourceLanguage="tr",translator="whisper",targets=["en"])
            self.assertIn("CPU",read()["backend"])
            write(op="pcm",id=5,data=pcm)
            self.assertEqual(read()["text"],"Günaydın")
            failed=read()
            self.assertNotIn("PRIVATE",str(failed))
            self.assertEqual(failed["issues"],{"en":"whisper_failed"})
            write(op="start",id=6,speech="media",translator="madlad",targets=["en"])
            read()
            write(op="pcm",id=7,data=pcm)
            self.assertTrue(read()["translating"])
            self.assertEqual(read()["issues"],{"en":"no_worker"})
        self.assertEqual((self.root/"calls").read_text().splitlines(),
                         ["auto raw","tr en","tr raw","tr en","auto raw"])

    def test_stable_worker_english_pivot(self):
        pcm=self.whisper_fixture()
        stable=self.root/".local/opt/tihulu-media-stable"
        pkg=stable/"current/py/tv_center"
        pkg.mkdir(parents=True)
        (pkg/"translation_worker.py").touch()
        # A CPU-only translation installation and Argos in the isolated preview HOME.
        preview=stable/"preview-home/.local/share"
        rt=preview/"tihulu-tv-center/ai-runtime"
        (rt/"bin").mkdir(parents=True)
        for marker in (".tihulu-owned-ai-runtime",".tihulu-argos-ready"):
            (rt/marker).touch()
        pair=preview/"argos-translate/packages/translate-en_de"
        pair.mkdir(parents=True)
        (pair/"metadata.json").write_text('{"from_code":"en","to_code":"de"}')
        exe=rt/"bin/python3"
        exe.write_text("""#!/usr/bin/env python3
import os,json,sys
assert os.environ["PYTHONPATH"].endswith("current/py")
assert os.environ["HOME"].endswith("/preview-home")
assert os.environ["ARGOS_PACKAGES_DIR"].endswith("/preview-home/.local/share/argos-translate/packages")
assert sys.argv[-1]=="--serve-argos"
for line in sys.stdin:
    assert json.loads(line)==dict(source="en",target="de",text="Good morning")
    print(json.dumps({"translated":"Guten Morgen"}),flush=True)
""")
        exe.chmod(0o700)
        with self.live_native() as (write,read):
            write(op="hello",id=1)
            info=read()
            self.assertNotIn(str(self.root),str(info))
            self.assertTrue(info["translation"]["worker"])
            self.assertEqual(info["translation"]["pairs"],["en-de"])
            write(op="start",id=2,speech="media",sourceLanguage="tr",targets=["de","tr","en"])
            self.assertIn("Media Center",read()["backend"])
            write(op="pcm",id=3,data=pcm)
            self.assertEqual(read()["text"],"Günaydın")
            self.assertEqual(read(),dict(id=3,event="translation",target="de",engine="whisper_argos",text="Guten Morgen"))
            self.assertEqual(read()["text"],"Good morning")
            self.assertEqual(read()["missing"],[])
        self.assertEqual((self.root/"calls").read_text().splitlines(),["tr raw","tr en"])

    def test_whisper_no_translation_for_turbo_or_english_only(self):
        for name in ("ggml-small.en.bin","ggml-small.en-q5_1.bin","ggml-large-v3-turbo.bin"):
            self.whisper_fixture(name)
            info,=self.native(dict(op="hello"))
            self.assertFalse(info["translation"]["whisperEnglish"])
        self.assertFalse((self.root/"calls").exists())

    def test_market_preview_inventory_and_single_pass(self):
        import base64
        preview=self.root/".local/opt/tihulu-media-stable/preview-home"
        config=preview/".config/tihulu-tv-center"
        config.mkdir(parents=True)
        (config/"ai-settings.json").write_text(json.dumps({"model_dir":"~/models"}))
        models=preview/"models"
        models.mkdir()
        model=models/"ggml-small.bin"
        model.write_bytes(b"lmgg"+bytes(1048576))
        link=models/"ggml-duplicate.bin"
        link.symlink_to(model)
        cli=self.root/"whisper-cli-cpu"
        cli.write_text("""#!/usr/bin/env python3
from pathlib import Path
import sys
a=sys.argv
assert "--translate" in a and "-ng" in a and a[a.index("-m")+1].endswith(".bin")
assert "-nt" not in a and "-ojf" in a and a[a.index("-ac")+1]=="320"
if (Path.home()/"calls").exists():
 Path(a[a.index("-of")+1]+".json").write_text('{"transcription":[{"tokens":[{"text":"[_BEG_]","offsets":{"from":0,"to":0}},{"text":" Good","offsets":{"from":490,"to":730}},{"text":" morning","offsets":{"from":730,"to":1450}}]}]}')
with (Path.home()/"calls").open("a") as out: print("english",file=out)
Path(a[a.index("-of")+1]+".txt").write_text("Good morning")
""")
        cli.chmod(0o700)
        local=self.api("media")["media"]
        self.assertEqual(len(local["models"]),1)
        self.assertEqual(local["models"][0]["name"],"ggml-small.bin")
        self.assertTrue(self.api("market-install",id="small")["reused"])
        self.api("market-install",400,id="../not-a-model")
        self.api("preferences",settings={"captionTranslator":"whisper","englishModel":str(model)})
        self.api("preferences",400,settings={"captionTranslator":"arbitrary"})
        pcm=base64.b64encode(bytes(16000)+b"\x20\x10"*16000+bytes(16000)).decode()
        with self.live_native() as (write,read):
            write(op="hello",id=0)
            hello=read()
            self.assertNotIn(str(self.root),json.dumps(hello))
            self.assertEqual(hello["captionTranslator"],"whisper")
            key=hello["models"][0]["key"]
            write(op="start",id=1,speech="media",sourceLanguage="tr",targets=["en"],
                  keep=False,translator="desktop",modelKey=key,compute="cpu")
            self.assertIn("CPU",read()["backend"])
            write(op="pcm",id=2,data=pcm)
            r=read()
            self.assertEqual((r["language"],r["spokenLanguage"],r["text"]),("en","tr","Good morning"))
            self.assertTrue(r["directEnglish"] and not r["translating"])
            self.assertEqual(r["timing"],dict(source="energy",**{"from":420,"to":1580}))
            self.assertEqual((self.root/"calls").read_text().splitlines(),["english"])
            write(op="pcm",id=3,data=pcm)
            self.assertEqual(read()["timing"],dict(source="tokens",**{"from":490,"to":1450}))
            write(op="start",id=4,modelKey=str(model),speech="media")
            self.assertIn("error",read())

    def test_preview_cuda_model_clock_and_worker_home(self):
        import base64
        profile=self.root/".local/opt/tihulu-media-stable/preview-home"
        rt=profile/".local/share/tihulu-tv-center/cuda-faster-whisper"
        app=self.root/".local/opt/tihulu-media-stable/current/py"
        config=profile/".config/tihulu-tv-center"
        model=profile/"custom/faster-whisper-models/large-v3-turbo"
        for d in (model,config,rt/"bin",rt/"lib",app/"tv_center",app/"textcenter"):
            d.mkdir(parents=True)
        (config/"ai-settings.json").write_text(json.dumps({"model_dir":"~/custom"}))
        for filename in (".tihulu-verified-faster-whisper-turbo","model.bin","config.json","tokenizer.json"):
            (model/filename).touch()
        (rt/".tihulu-owned-faster-whisper-cuda").touch()
        (app/"tv_center/cuda_faster_whisper.py").touch()
        (app/"textcenter/compute.py").touch()
        exe=rt/"bin/python3"
        exe.write_text("""#!/usr/bin/env python3
import sys,json,os,base64,struct
assert os.environ["HOME"].endswith("preview-home")
for line in sys.stdin:
 assert json.loads(line)["model"].endswith("preview-home/custom/faster-whisper-models/large-v3-turbo")
 audio = base64.b64decode(json.loads(line)["audio"], validate=True)
 assert len(audio) == 2*32000*2
 assert all(a==b==i-16000 for i,(a,b) in enumerate(struct.iter_unpack("<hh",audio)))
 print(json.dumps({"text":"A sentence","language":"en","words":[{"start":.4,"end":.68},{"start":.73,"end":1.5}]}),flush=True)
""")
        exe.chmod(0o700)
        self.assertTrue(self.api("media")["media"]["cudaWorker"])
        r=self.native(dict(op="start",speech="media",compute="gpu",targets=[]),
             dict(op="pcm",data=base64.b64encode(b"".join(i.to_bytes(2,"little",signed=True) for i in range(-16000,16000))).decode()))[1]
        self.assertIn("GPU · CUDA",r["backend"])
        self.assertEqual(r["timing"],dict(source="words",**{"from":400,"to":1500}))

    def test_gpu_check_fresh_profile(self):
        data=self.root/"no engine"
        base=data/"jarvis/hex-helper"
        (base/"models").mkdir(parents=True)
        (base/"models/ggml-small.bin").write_bytes(b"lmgg"+bytes(1048576))
        cli=self.root/"whisper-cli-cuda"
        cli.write_text(r"""#!/usr/bin/env python3
import sys, pathlib, wave
a=sys.argv
assert '--translate' in a and a[a.index('-l')+1]=='tr' and '-ng' not in a
with wave.open(a[a.index('-f')+1]) as wav:
    assert wav.getnframes()==3*16000
print("whisper_backend_init_gpu: using CUDA0 backend",file=sys.stderr)
pathlib.Path(a[a.index('-of')+1]+".txt").write_text("OK")
""")
        cli.chmod(0o700)
        for empty in (False,True):
            db=base/"journal.sqlite3"
            if empty:
                db.touch()
            result=sp.check_output([*self.cli,"gpu-check","--english"],text=True,
                env=dict(self.env,XDG_DATA_HOME=str(data)),timeout=15)
            self.assertIn("GPU · CUDA · Whisper TR → EN",result)
            self.assertEqual(db.exists(),empty)
            if empty:
                self.assertEqual(db.stat().st_size,0)

    def test_caption_gpu_legacy_cli_and_cache(self):
        pcm=self.whisper_fixture()
        cli=self.root/"whisper-cli"
        cli.write_text(r"""#!/usr/bin/env python3
from pathlib import Path
import sys
a=sys.argv
assert '-ng' not in a and '--translate' in a and a[a.index('-l')+1]=='tr'
with (Path.home()/"opts").open("a") as out: print("short" if "-ojf" in a else "basic",file=out)
if '-ojf' in a:
    print('error: unknown argument: -ojf',file=sys.stderr)
    sys.exit(0)
print("whisper_backend_init_gpu: using CUDA0 backend",file=sys.stderr)
Path(a[a.index('-of')+1]+".txt").write_text("Good morning")
""")
        cli.chmod(0o700)
        with self.live_native() as (write,read):
            write(op="start",id=1,speech="smart",compute="auto",sourceLanguage="tr",targets=["en"],keep=False)
            self.assertIn("Checking GPU",read()["backend"])
            for i in [2,3]:
                write(op="pcm",id=i,data=pcm)
                result=read()
                self.assertIn("GPU · CUDA",result["backend"])
                self.assertEqual(result["text"],"Good morning")
                self.assertTrue(result["directEnglish"])
        self.assertEqual((self.root/"opts").read_text().splitlines(),["short","basic","basic"])
        self.assertEqual(self.api("test-gpu",english=True)["accelerator"],"CUDA")
        self.assertIn("GPU · CUDA",self.cli_run("gpu-check","--english"))

    def test_caption_gpu_diagnostics_are_redacted(self):
        pcm=self.whisper_fixture()
        for name,error,code in [
            ("whisper-cli-cuda","error while loading shared libraries: libcublas.so.12: cannot open shared object file",127),
            ("whisper-cli-vulkan","VK_ERROR_INCOMPATIBLE_DRIVER",3),
            ("whisper-cli","unexpected runtime",4)]:
            p=self.root/name
            p.write_text(f"#!/bin/sh\necho 'PRIVATE EXCEPTION /home/test {error}' >&2\nexit {code}\n")
            p.chmod(0o700)
        for setting in ["gpu","auto","cpu"]:
            _,reply=self.native(dict(op="start",speech="smart",compute=setting,sourceLanguage="tr",targets=["en"],keep=False),
                dict(op="pcm",data=pcm))
            tag=reply.get("error",reply.get("backend",""))
            self.assertNotIn("PRIVATE",str(reply))
            self.assertNotIn("/home/",str(reply))
            if setting!="cpu":
                self.assertIn("CUDA · libcublas missing",tag)
                self.assertIn("Vulkan · Vulkan driver or loader",tag)
                self.assertIn("Whisper CLI · exit 4",tag)
            if setting=="gpu":
                self.assertIn("No verified GPU",tag)
            else:
                self.assertIn("CPU",tag)
                self.assertEqual(reply["text"],"Good morning")

    def test_gpu_flash_attention_retry(self):
        pcm=self.whisper_fixture()
        p=self.root/"whisper-cli-vulkan"
        p.write_text(r"""#!/usr/bin/env python3
from pathlib import Path
import sys
a=sys.argv
assert '-ng' not in a and '--translate' in a
with (Path.home()/'opts').open('a') as f:print('-nfa' in a,file=f)
if '-nfa' not in a:sys.exit('ggml: flash attention kernel failed')
print("whisper_backend_init_gpu: using Vulkan0 backend",file=sys.stderr)
Path(a[a.index('-of')+1]+".txt").write_text("Good morning")
""")
        p.chmod(0o700)
        with self.live_native() as (write,read):
            write(op='start',id=1,speech='smart',compute='gpu',sourceLanguage='tr',targets=['en'],keep=False)
            self.assertIn("Checking GPU",read()["backend"])
            for i in [2,3]:
                write(op="pcm",id=i,data=pcm)
                self.assertIn("GPU · Vulkan",read()["backend"])
        self.assertEqual((self.root/'opts').read_text().splitlines(),["False","True","True"])

    @unittest.skipUnless(sys.platform.startswith("linux"), "Linux library search")
    def test_gpu_child_library_paths(self):
        self.whisper_fixture()
        rt=self.root/".local/share/tihulu-tv-center"
        gpu=rt/"whisper-runtime/build-cuda"
        (gpu/"bin").mkdir(parents=True)
        (gpu/"ggml/src/ggml-cuda").mkdir(parents=True)
        worker=rt/"cuda-faster-whisper"
        (worker/"lib/python3.12/site-packages/nvidia/cublas/lib").mkdir(parents=True)
        (worker/".tihulu-owned-faster-whisper-cuda").touch()
        cli=gpu/"bin/whisper-cli"
        cli.write_text(r"""#!/usr/bin/env python3
from pathlib import Path
import sys,os
paths=os.getenv("LD_LIBRARY_PATH","").split(":")
assert any(s.endswith("build-cuda/ggml/src/ggml-cuda") for s in paths)
assert any(s.endswith("site-packages/nvidia/cublas/lib") for s in paths)
assert '-ng' not in sys.argv and '--translate' in sys.argv and '-ojf' in sys.argv
print("whisper_backend_init_gpu: using CUDA0 backend",file=sys.stderr)
Path(sys.argv[sys.argv.index('-of')+1]+".txt").touch()
""")
        cli.chmod(0o700)
        self.assertTrue(self.api("test-gpu",english=True)["gpu_verified"])
        (worker/".tihulu-owned-faster-whisper-cuda").unlink()
        self.api("test-gpu",400,english=True)

    def test_accelerator_auto_fallback_and_strict_gpu(self):
        import base64
        pcm=base64.b64encode(b"\x20\x10"*16000).decode()
        model=self.root/"data/jarvis/hex-helper/models/ggml-small.bin"
        model.parent.mkdir(parents=True,exist_ok=True)
        model.write_bytes(b"lmgg"+b"\x00"*1048576)
        for kind in ("cuda","vulkan","cpu"):
            exe=self.root/("whisper-cli-"+kind)
            if kind=="cpu":exe=self.root/"whisper-cli"
            exe.write_text(r"""#!/usr/bin/env python3
from pathlib import Path
import sys
a=sys.argv
p=Path.home()
kind=Path(a[0]).name
with (p/"calls").open("a") as out:print(kind,"-ng" in a,"--translate" in a,file=out)
if kind.endswith("cuda"):
    print("no CUDA-capable device",file=sys.stderr)
    sys.exit(1)
if kind.endswith("vulkan") and not (p/"no-gpu").exists():
    print("whisper_backend_init_gpu: using Vulkan0 backend",file=sys.stderr)
else: print("whisper_backend_init_gpu: no GPU found",file=sys.stderr)
Path(a[a.index("-of")+1]+".txt").write_text("Good morning" if "--translate" in a else "Günaydın")
""")
            exe.chmod(0o700)
        with self.live_native() as (write,read):
            write(op="hello",id=0)
            self.assertEqual(read()["accelerators"],["CUDA","Vulkan","Auto"])
            write(op="start",id=1,speech="smart",compute="auto",sourceLanguage="tr",targets=["en"])
            self.assertIn("Checking GPU",read()["backend"])
            for i in [2,3]:
                write(op="pcm",id=i,data=pcm)
                self.assertIn("GPU · Vulkan",read()["backend"])
                self.assertEqual(read()["text"],"Good morning")
                self.assertTrue(read()["done"])
            self.assertEqual((self.root/"calls").read_text().splitlines(),
                ["whisper-cli-cuda False False"]+["whisper-cli-vulkan False False","whisper-cli-vulkan False True"]*2)
            result=self.api("test-gpu")
            self.assertTrue(result["gpu_verified"])
            self.assertEqual(result["accelerator"],"Vulkan")
            self.assertFalse(result["cuda_tested"])
            (self.root/"no-gpu").touch()
            for pref in ("auto","gpu","cpu","not-a-device"):
                write(op="start",id=4,speech="smart",compute=pref,sourceLanguage="tr")
                if pref=="not-a-device":
                    self.assertIn("error",read())
                    continue
                self.assertIn("backend",read())
                write(op="pcm",id=5,data=pcm)
                reply=read()
                if pref=="gpu":
                    self.assertIn("No verified GPU",reply["error"])
                else:
                    self.assertIn("CPU",reply["backend"])
                    self.assertEqual(reply["text"],"Günaydın")
            self.assertEqual((self.root/"calls").read_text().splitlines()[-1],"whisper-cli True False")
            self.api("test-gpu",400)

    def test_standard_cli_can_select_own_accelerator(self):
        import base64
        folder=self.root/"normal"
        folder.mkdir()
        (folder/"ggml-small.bin").write_bytes(b"lmgg"+b"\x00"*1048576)
        self.env["HEX_HELPER_MODELS"]=str(folder)
        cli=self.root/"whisper-cli"
        cli.write_text("""#!/usr/bin/env python3
import sys,pathlib
assert "-ng" not in sys.argv
print("whisper_backend_init_gpu: using MTL0 backend",file=sys.stderr)
pathlib.Path(sys.argv[sys.argv.index("-of")+1]+".txt").write_text("test")
""")
        cli.chmod(0o700)
        start,raw=self.native(dict(op="start",speech="media",compute="auto"),
            dict(op="pcm",data=base64.b64encode(b"\x10\x08"*2000).decode()))
        self.assertIn("Checking GPU",start["backend"])
        self.assertIn("GPU · Metal",raw["backend"])

    def test_media_center_ggml(self):
        import base64
        m=self.root/"models with spaces/ggml-small.bin"
        m.parent.mkdir()
        m.write_bytes(b"lmgg"+b"\x00"*1048576)
        (m.parent/"bad.bin").write_bytes(b"gguf"+b"\x00"*1048576)
        config=self.root/".config/tihulu-tv-center/ai-settings.json"
        config.parent.mkdir(parents=True)
        config.write_text(json.dumps(dict(model_dir=str(m.parent),model_path=str(m))))
        exe=self.root/".local/share/tihulu-tv-center/whisper-runtime/build-cuda/bin/whisper-cli"
        exe.parent.mkdir(parents=True)
        exe.write_text("""#!/usr/bin/env python3
import sys,pathlib
args=sys.argv
assert '-ng' not in args and args[args.index('-m')+1].endswith('ggml-small.bin')
print('whisper_backend_init_gpu: using CUDA0 backend',file=sys.stderr)
pathlib.Path(args[args.index('-of')+1]+'.txt').write_text('GPU subtitle')
""")
        exe.chmod(0o700)
        models=self.api("media")["media"]["models"]
        self.assertEqual([r["id"] for r in models],[str(m)])
        self.assertTrue(models[0]["gpu"])
        self.api("preferences",settings=dict(speech="media",mediaModel=str(m),compute="gpu"))
        self.assertTrue(self.api("test-gpu")["decoded"])
        voice,=self.native(dict(op="pcm",data=base64.b64encode(b"\x20\x10"*25000).decode()))
        self.assertEqual(voice["text"],"GPU subtitle")
        exe.unlink()
        self.api("test-gpu",400)

    def test_standalone_faster_whisper_enable_reuses_weights(self):
        import sys,base64
        base=self.root/".local/share/tihulu-tv-center"
        model=base/"faster-whisper-models/large-v3-turbo"
        model.mkdir(parents=True)
        for f in ["model.bin","config.json","tokenizer.json"]:(model/f).touch()
        py=base/"cuda-faster-whisper/bin/python3"
        py.parent.mkdir(parents=True)
        py.write_text("#!"+sys.executable+"\n"+"""import json,sys
if 'HEX_RUNTIME_OK' in sys.argv[-1]:print('HEX_RUNTIME_OK')
elif '--selftest' in sys.argv:print(json.dumps({'cuda_tested':True,'gpu_verified':True}))
else:
    for line in sys.stdin:
        job=json.loads(line)
        assert job['audio'] and job['model'].endswith('large-v3-turbo')
        print(json.dumps({'text':'Standalone CUDA','language':'tr','language_probability':.98}),flush=True)
""")
        py.chmod(0o700)
        self.assertFalse(self.api("media")["media"]["models"][0]["gpu"])
        self.api("market-install",id="faster-whisper-runtime")
        self.assertTrue(self.api("media")["media"]["models"][0]["gpu"])
        self.api("preferences",settings=dict(speech="media",mediaModel=str(model),compute="gpu"))
        self.assertTrue(self.api("test-gpu")["cuda_tested"])
        msg=dict(op="pcm",data=base64.b64encode(b"\x20\x10"*16000).decode())
        voice,=self.native(msg)
        self.assertEqual(voice["text"],"Standalone CUDA")

    def test_media_center_cuda_worker(self):
        import base64
        rt=self.root/".local/share/tihulu-tv-center"
        m=rt/"faster-whisper-models/large-v3-turbo"
        venv=rt/"cuda-faster-whisper"
        for path in [m,venv/"bin",venv/"lib",rt/"tv_center",rt/"textcenter"]:
            path.mkdir(parents=True)
        for filename in [".tihulu-verified-faster-whisper-turbo","model.bin","config.json","tokenizer.json"]:
            (m/filename).touch()
        (venv/".tihulu-owned-faster-whisper-cuda").touch()
        (rt/"tv_center/cuda_faster_whisper.py").touch()
        (rt/"textcenter/compute.py").touch()
        exe=venv/"bin/python3"
        exe.write_text("""#!/usr/bin/env python3
import sys,json,os
assert os.environ["HF_HUB_OFFLINE"]=="1"
assert "tv_center.cuda_faster_whisper" in sys.argv
if "--selftest" in sys.argv:
 print(json.dumps({"cuda_tested":True}))
else:
 assert "--serve" in sys.argv
 for i,s in enumerate(sys.stdin):
  obj=json.loads(s)
  assert obj["audio"] and obj["model"].endswith("large-v3-turbo")
  print(json.dumps({"text":"CT2 "+str(i),"language":"tr","language_probability":0.93}),flush=True)
""")
        exe.chmod(0o700)
        self.assertTrue(self.api("media")["media"]["cudaWorker"])
        self.api("preferences",settings=dict(speech="media",compute="gpu"))
        self.assertTrue(self.api("test-gpu")["cuda_tested"])
        msg=dict(op="pcm",data=base64.b64encode(b"\x20\x10"*16000).decode())
        first,second=self.native(msg,msg)
        self.assertEqual(first["language"],"tr")
        self.assertEqual((first["text"],second["text"]),("CT2 0","CT2 1"))
        exe.write_text("#!/bin/sh\nexit 1\n")
        _,smart=self.native(dict(op="start",speech="smart",compute="auto",sourceLanguage="en"), msg)
        self.assertIn("Hex CLI",smart["backend"])
        self.assertIn("16000",smart["text"])
        _,forced=self.native(dict(op="start",speech="media",sourceLanguage="en"), msg)
        self.assertIn("error",forced)
        # A stale installed CUDA worker should not mask a working GGML path.
        self.whisper_fixture()
        _,local=self.native(dict(op="start",speech="smart",compute="auto",sourceLanguage="tr"),
            dict(op="pcm",data=base64.b64encode(b"\x1a\x02"*32000).decode()))
        self.assertEqual(local["text"],"Günaydın")
        self.assertIn("ggml-small.bin · CPU",local["backend"])
        _,forced=self.native(dict(op="start",speech="smart",compute="gpu",sourceLanguage="tr"),msg)
        self.assertIn("error",forced)

    def test_model_research_and_safe_exports(self):
        import zipfile,xml.etree.ElementTree as ET
        seen=[]
        class Assistant(Mock):
            def do_POST(self):
                body=json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                seen.append(json.loads(body["messages"][1]["content"]))
                doc=dict(title="Deneme",summary="Ses",sections=[dict(title="Başlık",body="Metin </script><script>window.pwned=1</script>",
                    points=["Gözlem"],refs=[1,30],webRefs=[1,99,1],notes="Anlatım",question="Ne değişti?",answer="Konum")])
                self.send(dict(choices=[dict(message=dict(content=json.dumps(doc)))]))
        web=[dict(url="https://example.org/study",title="Study",text="Selected study excerpt")]
        self.api("research",400,engine="wiki",query="do not send")
        self.api("research",400,engines=["wiki","crossref"],query="do not send")
        self.api("research",400,engines=["wiki","wiki"],allowSearch=True,query="test")
        failed=self.api("research",engines=["openai"],allowSearch=True,query="test")
        self.assertEqual(failed["items"],[])
        self.assertEqual(failed["errors"][0]["engine"],"openai")
        self.api("prepare",400,source="abc",enhancements=["unknown"])
        self.assertEqual(self.api("prepare",source="abc",output="slides",enhancements=["evidence","slides"])["enhancements"],["evidence","slides"])
        self.api("research",400,engine="openai",allowSearch=True,query="key missing")
        self.api("prepare",400,source="abc",web=[dict(url="javascript:alert(1)",title="bad")])
        with mock_server(Assistant) as port:
            job=self.api("compose",provider="local",model="model",port=port,source="Mikrofon denemesi",web=web,mode="class")
            for _ in range(120):
                status=self.api("production",ticket=job["ticket"])
                if status["state"]!="running":break
                time.sleep(.02)
        self.assertEqual(status["state"],"ready",status)
        self.assertEqual(seen[0]["external"][0]["text"],web[0]["text"])
        d=status["draft"]
        self.assertEqual(d["sections"][0]["refs"],[1])
        self.assertEqual(d["sections"][0]["webRefs"],[1])
        for kind in ["report","slides","web"]:
            path=Path(self.api("publish-file",draft=d,format=kind,folder=str(self.root),evidence=True)["path"])
            if kind=="web":
                page=path.read_text()
                self.assertIn("Ne değişti?",page)
                self.assertIn("https://example.org/study",page)
                self.assertNotIn("Selected study excerpt",page)
                self.assertNotIn("<script>window.pwned",page)
            else:
                with zipfile.ZipFile(path) as f:
                    for part in f.namelist():
                        if part.endswith((".xml",".rels")): ET.fromstring(f.read(part))
                    self.assertIn(b"example.org/study",b"".join(f.read(n) for n in f.namelist()))

    def test_connected_drawing_no_image_key(self):
        calls=[]
        class Model(Mock):
            def do_POST(self):
                b=json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                calls.append(b)
                subject=b["messages"][-1]["content"]
                shapes=[["rect","#aabbcc",1,2,70,30],["oval","#ffddee",40,50,5,8]]
                if subject=="invalid":shapes[0][0]="script"
                text=json.dumps(dict(background="#000000",shapes=shapes))
                self.send(dict(choices=[dict(message=dict(content=text))]))
        with mock_server(Model) as port:
            a=dict(provider="local",model="model",port=port,imageMode="drawing",
                imageSources=[],allowIllustrations=True,query="pottery wheel")
            self.api("studio-image",400,**a)
            self.assertFalse(calls)
            a["allowModelImages"]=True
            photo=self.api("studio-image",**a)["photo"]
            self.assertEqual(photo["drawing"]["shapes"][0][0],"rect")
            self.assertEqual(calls[0]["messages"][-1]["content"],"pottery wheel")
            a["query"]="invalid"
            self.api("studio-image",400,**a)
            a["imageMode"]="connected"
            self.api("studio-image",400,**a)
            self.assertEqual(len(calls),2)

    def test_art_direction_and_image_consent(self):
        import zipfile
        seen=[]
        class Model(Mock):
            def do_POST(self):
                b=json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                prompt=b["messages"][0]["content"];seen.append(prompt)
                assert "separate-image-secret" not in str(b)
                if "Act as a presentation designer" in prompt:
                    response={"designs":[dict(section=1,visual=dict(kind="comparison",title="Microphone positions",items=[
                        dict(label="Near",detail="Less room sound"),dict(label="Far",detail="More room sound")]),
                        question="What changed?",answer="Microphone position.",notes="Discuss the room.")]}
                elif "Convert the proposed answer" in prompt:
                    response=dict(title="Recording setup",summary="Placement matters",sections=[
                        dict(title="Positions",body="Compare near and far.",points=["Near","Far"],refs=[1]),
                        dict(title="Other factors",body="Consider the room.",points=["Noise: Fans","Echo: Walls"],refs=[1])])
                else:
                    self.send(dict(choices=[dict(message=dict(content="Plain text answer about placement."))]))
                    return
                self.send(dict(choices=[dict(message=dict(content=json.dumps(response)))]))
        for opts in [{},{"allowIllustrations":True},{"allowIllustrations":True,"allowGeneration":True,"imageModel":"invalid"}]:
            denied=self.api("studio-image",expected=400,imageMode="generate",query="microphone",imageKey="separate-image-secret",**opts)
            self.assertNotIn("separate-image-secret",str(denied))
        self.api("studio-image",expected=400,imageMode="all",query="a@example.net",allowIllustrations=True)
        with mock_server(Model) as port:
            job=self.api("compose",provider="local",model="model",port=port,
                source="A near microphone captures less room sound than a distant one. Fans produce noise. Walls reflect sound.",
                output="slides",visualDesign=True,designSlides=True,designWeb=True,imageKey="separate-image-secret")
            for _ in range(160):
                state=self.api("production",ticket=job["ticket"])
                if state["state"]!="running":break
                time.sleep(.025)
            self.assertEqual(state["state"],"ready",state)
            self.assertEqual(len(seen),3)
            self.assertEqual(state["designReport"]["designed"],1)
            self.assertEqual(state["designReport"]["mapped"],1)
            self.assertNotIn("separate-image-secret",str(state))
            draft=state["draft"]
            self.assertEqual([s["visual"]["kind"] for s in draft["sections"]],["comparison","concept"])
            for kind in ("web","slides"):
                path=Path(self.api("publish-file",draft=draft,format=kind,folder=str(self.root))["path"])
                if kind=="web":
                    page=path.read_text()
                    for value in ("visualComparison","visualConcept","heroVisual","What changed?"):
                        self.assertIn(value,page)
                    self.assertNotIn("imageKey",page)
                else:
                    with zipfile.ZipFile(path) as f:
                        self.assertIn(b"Less room sound",f.read("ppt/slides/slide2.xml"))
                        self.assertIn(b"Fans",f.read("ppt/slides/slide3.xml"))

    def test_creation_research_and_visual_enhancement(self):
        import zipfile,xml.etree.ElementTree as ET
        seen=[]
        visual=dict(kind="line",title="Measured trend",unit="ms",illustrative=False,caption="Compare measured values",
                    items=[dict(label="A",value=10,detail="First"),dict(label="B",value=20,detail="Second")])
        class Model(Mock):
            def do_POST(self):
                b=json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                prompt=b["messages"][0]["content"];seen.append(prompt)
                if "Inspect this preliminary draft" in prompt:
                    response={"queries":[{"query":"public research topic","reason":"evidence"}]}
                else:
                    response=dict(title="Measured values",summary="Compare",sections=[dict(title="Trend",body="A 10 ms; B 20 ms.",
                        points=["B is larger than A"],refs=[1],notes="Values",visual=visual)])
                self.send(dict(choices=[dict(message=dict(content=json.dumps(response)))]))
        def production(**args):
            job=self.api("compose",**args)
            for _ in range(160):
                state=self.api("production",ticket=job["ticket"])
                if state["state"]!="running":return state
                time.sleep(.025)
            self.fail("Generation timed out")
        with mock_server(Model) as port:
            a=dict(provider="local",model="model",port=port,source="A 10 ms; B 20 ms.",output="web",enhancements=["visuals"],researchEngines=["openai"])
            self.assertEqual(production(**a,researchDuring=True)["state"],"error")
            self.assertFalse(seen)
            # OpenAI search deliberately has no credentials in this fixture.
            # The first draft must survive even when research is unavailable.
            result=production(**a,researchDuring=True,allowResearchDuring=True)
            self.assertEqual(result["state"],"ready",result)
            self.assertEqual(result["researchQueries"][0]["query"],"public research topic")
            self.assertTrue(result["warnings"])
            self.assertIn("Inspect this preliminary draft",seen[1])
            draft=result["draft"]
            self.assertEqual(draft["sections"][0]["visual"]["kind"],"line")
            refined=production(**a,refine=draft)
            self.assertEqual(refined["state"],"ready",refined)
            self.assertIn("Refine this existing document",seen[-1])
            self.assertEqual(refined["draft"]["sources"],draft["sources"])
        draft["sections"][0]["visual"]["kind"]="script"
        self.assertIsNone(self.api("draft",draft=draft)["sections"][0]["visual"])
        draft["sections"][0]["visual"]=visual
        for kind in ("web","slides"):
            path=Path(self.api("publish-file",draft=draft,format=kind,folder=str(self.root),evidence=True)["path"])
            if kind=="web":
                page=path.read_text()
                self.assertIn("studioVisual",page)
                self.assertIn("Measured trend",page)
                self.assertIn("slider.oninput",page)
                self.assertNotIn("@@VISUAL_JS@@",page)
            else:
                with zipfile.ZipFile(path) as f:
                    xml=f.read("ppt/slides/slide2.xml")
                    self.assertIn(b"Measured trend",xml)
                    self.assertIn(b"p:cxnSp",xml)
                    for n in f.namelist():
                        if n.endswith((".xml",".rels")): ET.fromstring(f.read(n))

    def test_openai_login_challenge_and_denial(self):
        from urllib.parse import urlparse,parse_qs
        exe=self.root/"xdg-open"
        exe.write_text('#!/bin/sh\nprintf "%s" "$1" > "$HOME/login"\n')
        exe.chmod(0o700)
        self.assertTrue(self.api("link",provider="chatgpt")["pending"])
        file=self.root/"login"
        for _ in range(80):
            if file.exists() and file.stat().st_size: break
            time.sleep(.03)
        url=urlparse(file.read_text())
        self.assertEqual(url.hostname,"auth.openai.com")
        q=parse_qs(url.query)
        self.assertEqual(q["code_challenge_method"],["S256"])
        self.assertTrue(q["state"] and q["nonce"] and q["code_challenge"])
        self.assertNotIn("code_verifier",q)
        self.assertNotIn(self.conn["token"],file.read_text())
        for state in ["wrong",q["state"][0]]:
            conn=http.client.HTTPConnection("127.0.0.1",self.conn["port"],timeout=5)
            conn.request("GET","/auth/callback?error=access_denied&state="+state)
            self.assertEqual(conn.getresponse().status,400)
            conn.close()
            info=self.api("connections")["accounts"]
            self.assertEqual("chatgpt" in info["pending"],state=="wrong")
            self.assertFalse(info["profiles"])


if __name__=="__main__":
    unittest.main()
