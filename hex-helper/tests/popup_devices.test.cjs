// SPDX-License-Identifier: AGPL-3.0-only
// Run the actual popup with a local transport double. No browser privileges.
const assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const ext=file=>fs.readFileSync(path.join(__dirname,"..","extension",file),"utf8");
const fields={};
const node=()=>({classList:{toggle(){},remove(){}},setAttribute(){},replaceChildren(...a){this.children=a}});
for(const [,id] of ext("popup.html").matchAll(/id="([\w-]+)"/g))fields[id]=node();
fields.modelPanel.hidden=fields.lookBody.hidden=true;
const version=JSON.parse(ext("brave.json")).version;
let saved={},posted;
const box=vm.createContext({
 document:{documentElement:{},getElementById:id=>fields[id],createElement:node,querySelectorAll:()=>[],addEventListener(){}},
 navigator:{userAgent:"Linux"},Option:function(label,value){this.value=value},setInterval(){},
 localStorage:{getItem:()=>null,setItem:(key,v)=>{saved=JSON.parse(v)}},
 chrome:{tabs:{query:async()=>[{id:1}],sendMessage:async(id,data)=>{
  posted=data;return data.op==="on"?{active:true,backend:"Whisper · GPU · CUDA",waiting:2,skipped:1,translated:4,lastTranslation:"Argos → TR · CPU · 47 ms"}:{}
 }}},HexTransport:{probe:async()=>({info:{version,captionPreset:"en/tr/argos/cpu",translation:{pairs:["en-tr"],argos:true,madlad:true}},mode:"flatpak"})}
});
(async()=>{
 vm.runInContext(ext("appearance.js"),box);
 await vm.runInContext(ext("popup.js").replace(/init\(\)\.catch.*$/m,"init()"),box);
 assert.equal(fields.madladGpu.hidden,false);
 assert.equal(fields.marketPreset.hidden,false);
 assert.equal(fields.marketPreset.disabled,false);
 fields.marketPreset.onclick();
 assert.equal(saved.translator,"argos");
 assert.equal(saved.translationCompute,"cpu");
 assert.equal(saved.sourceLanguage,"en");
 assert.deepEqual(saved.targets,["tr"]);
 assert.equal(saved.keep,false);
 fields.madladGpu.onclick();
 assert.deepEqual(saved.targets,["tr"]);
 assert.equal(saved.sourceLanguage,"en");
 assert.equal(saved.translator,"madlad");
 assert.equal(saved.translationCompute,"gpu");
 assert.equal(saved.lead,10);
 fields.dual.onclick();
 fields.transDevice.onchange({target:{value:"gpu"}});
 assert.equal(saved.translationCompute,"gpu");
 fields.balanced.onclick();
 assert.deepEqual(saved.targets,["en","tr"]);
 assert.equal(saved.compute,"auto");
 assert.equal(saved.translationCompute,"cpu");
 assert.equal(saved.translator,"offline");
 assert.equal(saved.lead,10);
 await fields.toggle.onclick();
 assert.equal(posted.translationCompute,"cpu");
 assert.equal(posted.op,"on");
 assert.match(fields.hardware.textContent,/CUDA/);
 assert.match(fields.progressLine.textContent,/Translated 4.*Pending 2.*Incomplete 1/);
 assert.equal(fields.marketPreset.hidden,true);
 assert.match(fields.lastTranslation.textContent,/Argos.*CPU.*47 ms/);
 assert.match(fields.textRoute.textContent,/CPU/);
 console.log("PASS Flatpak popup, independent compute settings, low VRAM and counters");
})().catch(e=>{console.error(e);process.exitCode=1});
