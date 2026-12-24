// SPDX-License-Identifier: AGPL-3.0-only
// Exercise the real JavaScript bridge against a fake WKWebView host. No captures.
"use strict";
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const assert = require("node:assert/strict");
const test = require("node:test");
const app = fs.readFileSync(path.join(__dirname, "../ui/app.js"),"utf8");
const bridge = app.slice(app.indexOf("function macBridge("), app.indexOf("async function windowConnection("));
const picker = app.slice(app.indexOf("async function choose("), app.indexOf("function exportDialog("));
function session(allowed,choose=()=>({path:"/Users/demo/Örnek kayıt.m4a"})) {
 const calls=[];
 const ctx=vm.createContext({auth:{},tr:a=>a,webkit:{messageHandlers:{hexDesktop:{postMessage:async msg=>{
  calls.push(msg.action);
  if (msg.action==="choose") return choose(msg);
  return allowed;
 }}}},fetch:async(url)=>{calls.push(url);return {ok:true,json:async()=>({ok:true})}}});
 vm.runInContext(bridge+"\n"+picker,ctx);
 return {ctx,calls};
}
test("File imports and system audio avoid microphone access",async()=>{
 const {ctx,calls}=session(false);
 await ctx.api("start",{file:"/Users/demo/Örnek kayıt.m4a"});
 await ctx.api("start",{settings:{input:"system"}});
 assert.deepEqual(calls,["/api/start","/api/start"]);
});
test("A denied microphone request blocks new audio and meeting jobs",async()=>{
 const {ctx,calls}=session(false);
 for(const opts of ["mic","mix"]) await assert.rejects(ctx.api("start",{settings:{input:opts}}),/Microphone/);
 await assert.rejects(ctx.api("meeting-start"),/Microphone/);
 assert.deepEqual(calls,["microphone","microphone","microphone"]);
});
test("Native picker, microphone approval and shutdown",async()=>{
 const {ctx,calls}=session(true);
 const choice=await ctx.api("choose",{kind:"file"});
 assert.equal(choice.path,"/Users/demo/Örnek kayıt.m4a");
 await ctx.api("start",{settings:{input:"mic"}});
 await ctx.api("shutdown");
 assert.deepEqual(calls,["choose","microphone","/api/start","/api/shutdown","close"]);
});
test("Model folder picker preserves external paths and leaves the selection alone on cancel",async()=>{
 const folder="/Volumes/External SSD/Çağıl’ın Modelleri", requests=[], selected=[];
 const {ctx,calls}=session(false,msg=>{
  requests.push([msg.kind,msg.path]);
  return {path:requests.length===1?folder:""};
 });
 await ctx.choose("directory","",path=>selected.push(path));
 await ctx.choose("directory",folder,path=>selected.push(path));
 assert.deepEqual(requests,[["directory",""],["directory",folder]]);
 assert.deepEqual(selected,[folder]);
 assert.deepEqual(calls,["choose","choose"]);
});
test("Paired sessions cannot invoke local AppKit dialogs",async()=>{
 const {ctx,calls}=session(true);
 ctx.HexControl={api:async()=>({remote:true})};
 assert.equal((await ctx.api("choose")).remote,true);
 await ctx.choose("directory","",()=>assert.fail("Unexpected local directory"));
 assert.equal(ctx.macBridge(),null);
 assert.deepEqual(calls,[]);
});
