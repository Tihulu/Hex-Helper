// SPDX-License-Identifier: AGPL-3.0-only
// Exercise the actual desktop panel without touching a user's drive or settings.
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),vm=require("node:vm"),path=require("node:path");
const ui=name=>fs.readFileSync(path.join(__dirname,"..","ui",name),"utf8");
const app=ui("app.js");
const slice=(from,to)=>app.slice(app.indexOf(from),app.indexOf(to,app.indexOf(from)));
const external="/Volumes/Harici Disk/Öğrenme";
function fixture(language="en"){
 const nodes=[],requests=[],prompts=[];
 const wrap={isConnected:true},modal={open:true};
 const state={path:"",defaultPath:"/home/alex/.local/share/hex",available:true,writable:true,
  localCount:2,localBytes:2147483648,freeBytes:3221225472,copy:{}};
 const ctx=vm.createContext({
  language,setup:{home:"/home/alex"},$:()=>modal,
  document:{createElement:tag=>{
   const node={tag,append(){},focus(){},click(){assert.ok(!this.disabled&&!this.hidden);return this.onclick()},
    classList:{toggle(){},add(){},remove(){}},setAttribute(key,value){this[key]=value}};
   nodes.push(node);return node
  }},
  choose:(kind,start,done,keepOpen)=>{
   assert.equal(kind,"directory");assert.ok(keepOpen);
   if(ctx.chosen){wrap.isConnected=false;done(ctx.chosen)}
  },
  dialog:title=>({append:view=>{assert.equal(title,"AI Market");assert.equal(view,wrap);view.isConnected=true}}),
  confirm:prompt=>{prompts.push(prompt);return ctx.approved},
  failure:e=>{throw e},
  setTimeout:fn=>{ctx.poll=fn},clearTimeout:()=>{ctx.poll=null},
  async api(name,args){
   assert.equal(name,"model-storage");
   requests.push({...args});
   if(args.action==="set"){
    if(args.path==="missing")throw Error("Choose an existing folder");
    state.path=args.path
   }
   if(args.action==="copy")state.copy={running:true,received:100,size:state.localBytes};
   if(args.action==="cancel")state.copy={running:false,cancelled:true};
   return structuredClone(state)
  },
  wrap,refreshed:0
 });
 vm.runInContext([
  slice("const el=","const any="),slice("function button(","function translate("),
  slice("function speechModelName(","function paintDevices("),ui("market.js"),
  "var panel=storageFolderPanel(wrap,'models',async()=>refreshed++);panel.update(false)"
 ].join("\n"),ctx);
 const button=label=>nodes.find(n=>n.tag==="button"&&n.textContent===label);
 return {ctx,state,requests,prompts,button,field:nodes.find(n=>n.tag==="input"),
  visible:text=>nodes.some(n=>!n.hidden&&n.textContent?.includes(text)),nodes}
}
test("Folder selection restores the market after browsing. Save and reset are explicit",async()=>{
 const {ctx,state,requests,button,field,visible}=fixture();
 await ctx.panel.check();
 assert.ok(visible("3.00 GiB free"));assert.ok(visible(state.defaultPath));assert.ok(button("Restore default").disabled);
 await button("Choose folder").click();assert.equal(field.value,"");
 ctx.chosen=external;await button("Choose folder").click();
 assert.ok(ctx.wrap.isConnected);assert.equal(field.value,external);
 assert.deepEqual(requests,[{action:"status"}]);
 await button("Use this folder").click();
 assert.deepEqual(requests.at(-1),{action:"set",path:external});
 assert.ok(visible(external));assert.equal(ctx.refreshed,1);
 field.value="missing";field.oninput();await button("Use this folder").click();
 assert.ok(visible("Choose an existing folder"));assert.equal(state.path,external);
 assert.ok(button("Copy local models").disabled);
 await button("Restore default").click();
 assert.deepEqual(requests.at(-1),{action:"set",path:""});
 assert.equal(field.value,"");assert.equal(ctx.refreshed,2);
});
test("A disconnected or read-only folder stays selected and cannot receive copies",async()=>{
 const {ctx,state,button,visible}=fixture("tr");
 Object.assign(state,{path:external,available:false,writable:false});
 await ctx.panel.check();
 assert.ok(visible("Diski yeniden bağla"));assert.ok(visible(external));
 assert.ok(button("Yerel modelleri kopyala").disabled);
 state.available=true;await button("Yenile").click();
 assert.ok(visible("Salt okunur"));assert.ok(button("Yerel modelleri kopyala").disabled);
 state.writable=true;await button("Yenile").click();
 assert.ok(!button("Yerel modelleri kopyala").disabled);
 ctx.panel.update(true);assert.ok(button("Yerel modelleri kopyala").disabled);
 assert.ok(button("Varsayılana dön").disabled);
});
test("A copy requires confirmation, keeps the folder stable and refreshes the model list when done",async()=>{
 const {ctx,state,requests,prompts,button,visible,nodes}=fixture();
 state.path=external;await ctx.panel.check();
 const copy=button("Copy local models");
 await copy.click();assert.equal(requests.length,1);
 assert.ok(prompts[0].includes(external));assert.match(prompts[0],/2.00 GiB/);
 ctx.approved=true;await copy.click();
 assert.deepEqual(requests.at(-1),{action:"copy"});
 assert.ok(button("Restore default").disabled);
 assert.equal(nodes.find(n=>n.tag==="progress").value,100);
 await button("Cancel copy").click();
 assert.deepEqual(requests.at(-1),{action:"cancel"});assert.ok(visible("Copy cancelled"));
 await copy.click();
 state.copy={running:false,copied:1,skipped:1};await ctx.poll();
 assert.equal(ctx.refreshed,2);assert.ok(visible("Copied · 1  /  Skipped · 1"));
 assert.ok(!button("Restore default").disabled);
});
test("Models in similarly named sibling folders do not get the selected folder label",()=>{
 const {ctx}=fixture();
 ctx.setup.media={market:{storage:{path:external}}};
 assert.match(ctx.speechModelName({name:"Tiny",id:external+"/models/tiny.bin"}),/Selected folder/);
 assert.equal(ctx.speechModelName({name:"Tiny",id:external+" 2/models/tiny.bin"}),"Tiny");
});
test("A desktop picker switches Windows drives without probing other letters or changing the selected folder",async()=>{
 const nodes=[],visited=[],selected=[],errors=[];
 const home="C:\\Users\\Örnek",drives=["C:\\","E:\\","F:\\"],folder="E:\\Dersler · Köln";
 const ctx=vm.createContext({
  language:"tr",Option:class{constructor(label,value){this.label=label;this.value=value}},
  dialog:()=>{nodes.length=0;return {append(){}}},
  document:{createElement:tag=>{
   const node={tag,options:[],append(){},prepend(){},add(option){this.options.push(option)}};
   nodes.push(node);return node
  }},
  icon:()=>"",failure:e=>errors.push(e.message),
  async api(name,args){
   assert.equal(args.kind,"directory");
   if(name==="choose")return {fallback:true,path:home,drives};
   assert.equal(name,"browse");visited.push(args.path);
   if(args.path===drives[2])throw Error("Drive unavailable");
   const items=args.path===drives[1]?[{dir:true,name:"Dersler · Köln",path:folder}]:[];
   return {path:args.path,items,home,parent:drives[1]}
  }
 });
 vm.runInContext([slice("const el=","const any="),slice("function button(","function translate("),
  slice("async function choose(","function exportDialog(")].join("\n"),ctx);
 const dropdown=()=>nodes.find(n=>n.tag==="select");
 const click=label=>nodes.find(n=>n.tag==="button"&&n.textContent===label).onclick();
 await ctx.choose("directory",home,p=>selected.push(p),true);
 assert.deepEqual(visited,[home]);
 assert.deepEqual(dropdown().options.map(o=>o.value),["",...drives]);
 dropdown().value=drives[2];await dropdown().onchange();
 assert.deepEqual(errors,["Drive unavailable"]);assert.equal(dropdown().value,"");
 dropdown().value=drives[1];await dropdown().onchange();
 await click("Dersler · Köln");
 assert.deepEqual(visited,[home,drives[2],drives[1],folder]);
 assert.deepEqual(selected,[]);
 await click("Klasörü kullan");assert.deepEqual(selected,[folder]);
 ctx.HexControl={};
 await ctx.choose("directory",home,()=>assert.fail("Unexpected selection"));
 assert.equal(dropdown(),undefined);
});
