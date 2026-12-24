// SPDX-License-Identifier: AGPL-3.0-only
// Unit-test the presentation logic with an in-memory view double and fake data.
// No browser, microphone, disk access to user notes or external client.
const assert=require("node:assert/strict");
const fs=require("node:fs"),vm=require("node:vm"),path=require("node:path");
const source=name=>fs.readFileSync(path.join(__dirname,"..","ui",name),"utf8");
class View {
  constructor(tag="",name=""){
    this.nodeName=tag;this.id=name;this.value="";this.textContent="";this.title="";
    this.style={};this.dataset={};this.hidden=false;this.checked=false;this.children=[];this.options=[];
    this.classList={remove(){},add(){},toggle(){}};
  }
  querySelector(){return new View()}
  addEventListener(){}
  getContext(){}
  append(...items){for(const x of items){if(typeof x==="object")x.parentElement=this;this.children.push(x)}}
  click(){return this.onclick?.()}
  replaceChildren(...items){this.children=items;if(this.nodeName==="select")this.options=items}
  add(item){this.options.push(item)}
  get childElementCount(){return this.children.length}
  setAttribute(key,value){this[key]=value}
  showModal(){this.open=true}
  show(){this.open=true}
  prepend(...args){this.children.unshift(...args)}
  before(){}
  remove(){
    if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(n=>n!==this);
    this.parentElement=null;
  }
  close(){this.open=false}
  dispatchEvent(e){this["on"+e.type]?.(e)}
  focus(){}
  scrollIntoView(){}
}
const fields={};
for(const [,tag,attrs,id] of (source("index.html")+source("lan.html")).matchAll(/<(\w+)([^>]*? id="([\w-]+)"[^>]*)>/g)){
  let node=fields[id]=new View(tag,id);
  node.hidden=attrs.includes(" hidden");node.checked=/\bchecked\b/.test(attrs);
}
let current={state:"idle"},entries=[],requests=[],share=false,writes=[],sent=[];
const session={id:"aa",title:"Laboratuvar",path:"/test/Lab.txt",created:900,source:"mic",
               duration:2000,backend:"Hex"};
const settings={folder:"/test",title:"",mode:"auto",device:"",ui:"en",model:"m",
                language:"",port:1337,stt:"",fmt:"txt",timestamps:true};
const handlers={
 catalog:()=>Array.from({length:11},(_,i)=>({id:"model-"+i,label:"Model "+i,embedding:i===10})),
 "translate-text":a=>({text:"Translated "+a.text,engine:a.engine,source:a.source}),
 connections:()=>({accounts:{profiles:[],pending:[],cli:[],tools:{},errors:{}},runtime:{running:false,installed:{}}}),
 prepare:args=>({...args,count:1,calls:1}),
 draft:args=>args.draft,
 compose:()=>({ticket:"temp"}),
 production:()=>({state:"ready",draft:{title:"Örnek",summary:"Yazı",lang:"tr",actions:["Test"],sources:["Deneme"],
    sections:[{title:"Başlık",body:"İçerik",points:["Fikir"],notes:"Not",refs:[1]}]}}),
 "publish-file":()=>({path:"/test/report.docx"}),
 "save-translation":a=>({path:"/test/translation-"+a.target+".txt"}),
 setup:()=>({settings,audio:{cli:true,api:true,devices:[{id:"d",name:"Mic"}]}}),
 status:()=>current,preferences:a=>Object.assign(settings,a.settings), list:()=>current.id?[session]:[],
 start:()=>current={...current,id:"aa",state:"recording",elapsed:1000,partial:true,draft:"Draft"},
 read:args=>({session:{...session,shared:share},rows:entries.filter(e=>e.seq>args.after)}),
 mark:a=>{entries.push({seq:2,kind:"mark",text:a.label,start:1200});return current},
 stop:()=>current={...current,state:"done",draft:""},
 pause:()=>current={...current,state:"paused"}, resume:()=>current={...current,state:"recording"},
 "desktop-caption-start":a=>({token:"caption-token"}),
 "desktop-caption-translate":a=>({text:"Deutsche Übersetzung",engine:"Argos",source:"tr"}),
 "desktop-caption-heartbeat":()=>({}),
 "desktop-caption-stop":()=>({}),
 live:a=>({text:"Live output",after:a.after+1,start:1000}),
 excerpt:a=>({text:"A recent line",path:a.save?"/test/Last.txt":undefined}),
 search:a=>({items:[{...session,seq:1,start:1000,offset:0,text:"İstanbul denemesi"}]}),
 answer:a=>({text:"İstanbul [1]"}),
 share:a=>{share=a.enabled;return {}},assist:()=>({text:"Done"}),export:()=>({path:"/test/copy.txt"})
};
const pip={closed:false,document:{documentElement:{},head:new View(),body:new View(),createElement:t=>new View(t)},
           close(){this.closed=true},addEventListener(){}};
const context=vm.createContext({
 Event,AbortController,location:{hash:"#fake",origin:"http://127.0.0.1:1234"},
 navigator:{clipboard:{writeText:async text=>writes.push(text)}},
 document:{getElementById:key=>fields[key],body:new View(),documentElement:{},createElement:t=>new View(t),
           querySelectorAll:()=>[],addEventListener(){}},
 sessionStorage:{setItem(){}},window:{documentPictureInPicture:{requestWindow:async()=>pip},addEventListener(){},history:{replaceState(){}}},
 setTimeout(fn,delay){if(delay===75||delay===650)queueMicrotask(fn)},clearTimeout(){},setInterval(){},confirm(){return true},Option:View,
 fetch:async (url,opt)=>{
    if(url.endsWith("/window"))return {ok:false};
    const op=url.slice(5);
    requests.push(op);
    sent.push([op,JSON.parse(opt.body)]);
    const payload=handlers[op](JSON.parse(opt.body));
    return {ok:true,json:async()=>payload}
 }
});
const evaluate=s=>vm.runInContext(s,context);
(async()=>{
 evaluate(source("project.js"));evaluate(source("review.js"));evaluate(source("catalog.js"));
 evaluate(source("visual-example.js"));evaluate(source("photos.js"));evaluate(source("visual.js"));evaluate(source("create.js"));
 evaluate(source("../extension/appearance.js"));
 evaluate(source("studio.js"));
 evaluate(source("market.js"));
 evaluate(source("workspace.js"));
 evaluate(source("meeting.js"));
 const spoken=[{side:0,seq:1,end:1000,text:"old sentence",translated:"eski cümle",target:"tr"},{side:0,seq:2,end:2000,text:"new sentence",target:"tr"},{side:1,seq:3,end:2000,text:"other speaker",target:"none"}];
 assert.equal(evaluate("meetingCaption("+JSON.stringify(spoken)+",0,'both',2100)"),"old sentence\neski cümle");
 assert.equal(evaluate("meetingCaption("+JSON.stringify(spoken)+",0,'translated',2100)"),"eski cümle");
 assert.equal(evaluate("meetingCaption("+JSON.stringify(spoken)+",1,'both',2100)"),"other speaker");
 assert.equal(evaluate("meetingCaption("+JSON.stringify(spoken)+",0,'translated',25000)"),"");

 if(process.argv.includes("--control")){
  const invite="k".repeat(43),credential="a".repeat(43);
  context.location={host:"192.168.10.100:8765",protocol:"https:",hash:"#"+invite,replace(){this.hash=""}};
  context.history={replaceState(){context.location.hash=""}};
  context.document.querySelector=()=>new View();
  fields.pairHost.nextElementSibling=new View();
  let stored="",approved=false;
  context.sessionStorage={getItem:()=>stored,setItem:(k,v)=>stored=v,removeItem:()=>stored=""};
  context.setTimeout=(fn,delay)=>{if(delay===1400)queueMicrotask(fn)};
  handlers.pair=()=>({code:"1234ABCD",key:credential});
  handlers.paired=()=>{const was=approved;approved=true;return {approved:was,code:"1234ABCD"}};
  handlers.disconnect=()=>({});
  const original=context.fetch;
  context.fetch=(url,opt)=>{
   assert.equal(opt.headers.Authorization,"Bearer "+(url==="/api/pair"?invite:credential));
   assert(approved||["/api/paired","/api/pair"].includes(url));
   return original(url,opt)
  };
  evaluate(source("control.js"));
  await evaluate(source("app.js").replace(/init\(\)\.catch.*$/m,"init()"));
  assert.deepEqual(requests.slice(0,5),["pair","paired","paired","setup","status"],fields.pairStatus.textContent);
  assert(!requests.includes("window"));
  assert(fields.pairing.hidden,fields.pairStatus.textContent);
  assert.equal(stored,credential);
  assert(fields.outputDrive.hidden);
  assert(!requests.includes("output-storage"));
  for(const name of ["record","libraryDesk","market","researchDesk","studioDesk","settingsDesk","integration","meetingDesk","translationDesk","batch"])
    assert.equal(typeof fields[name].onclick,"function",name);
  await fields.record.click();assert(requests.includes("start"));
  await fields.record.click();assert(requests.includes("stop"));
  await fields.studioDesk.click();assert(fields.creator.open);
  await fields.closeMaker.click();
  await evaluate("HexControl.leave()");
  assert.equal(stored,"");
  assert(requests.includes("disconnect"));
  console.log("Full controller pairing, desktop navigation, record, stop, studio and sign-out OK");return
 }
 if(process.argv.includes("--remote")){
  context.location.hash="#"+"k".repeat(43);
  context.navigator.language="tr";context.history={replaceState(){context.location.hash=""}};
  context.location.host="100.64.0.2:8765";
  context.sessionStorage={setItem(){throw Error("unexpected storage access")}};
  context.setTimeout=(fn,delay)=>{if(delay<2000)queueMicrotask(fn)};
  handlers.status=()=>({version:"test",model:"host-llm"});
  const ready=handlers.production;
  let lost=true;
  handlers.production=data=>{
   if(data.cancel)return {state:"cancelled"};
   assert(data.retain);
   if(lost){lost=false;throw evaluate('new TypeError("disconnected")')}
   return ready(data)
  };
  evaluate(source("remote.js"));
  await evaluate(source("app.js").replace(/init\(\)\.catch.*$/m,"init()"));
  assert.equal(fields.pairStatus.textContent,"Bağlanıyor…");
  assert(fields.creator.open);assert.equal(context.location.hash,"");
  assert.equal(evaluate("outputFolder()"),"");assert(!requests.includes("output-storage"));
  assert.equal(fields.makeModel.value,"host-llm");
  assert.equal(fields.reviewDock.hidden,false);
  fields.makeProvider.value="offline";fields.makeProvider.onchange();
  assert(fields.reviewDock.hidden);
  fields.docSource.value="Sample passage.";fields.makeSize.value=5;
  fields.makeIntent.value="slides";fields.makeIntent.onchange();
  await fields.createDoc.click();
  assert.equal(evaluate("maker.tab"),"slides",fields.makeStatus.textContent);
  assert(fields.draftView.children.some(n=>n.className==="deckViewer"));
  assert.deepEqual(requests,["status","prepare","compose","production","production","production"]);
  await fields.saveTab.click();
  assert(fields.draftView.children.some(n=>n.className==="exports"));
  await assert.rejects(evaluate('api("browse")'));
  assert(!requests.includes("browse"));console.log("Remote desktop studio and interrupted response OK");return
 }
 await evaluate(source("app.js").replace(/init\(\)\.catch.*$/m,"init()"));
 handlers["research-transcript-plan"]=a=>{assert(a.source.includes("actual lecture"));assert(a.allowPlan);return {queries:[{query:"public term one",reason:"evidence"},{query:"public term two",reason:"context"}]}};
 handlers["research"]=a=>{assert(!Object.hasOwn(a,"source"));assert(a.allowSearch);return {items:[{url:"https://example.org/shared",title:a.query,text:"evidence"},{url:"https://example.org/"+a.query.replaceAll(" ","-"),title:a.query,text:"evidence"}]}};
 // The planner uses actual lecture passages; public search only receives queries.
 const automatic=await evaluate('autoResearchPlan({provider:"local",model:"m",port:1337},"actual lecture","Test","brief",["wiki"],"en")');
 assert.equal(automatic.items.length,3);
 assert.deepEqual(sent.filter(([op])=>op==="research").map(([,args])=>args.query),["public term one","public term two"]);
 let providerCalls=0,followCount=0;
 handlers["research-transcript-plan"]=arg=>{
  if(arg.followUp){followCount++;assert.equal(arg.evidence.length,3);assert.equal(arg.searched.length,3);return {queries:[{query:"final term"}]}}
  return {queries:["first","second","third","fourth"].map(query=>({query}))}
 };
 handlers.research=a=>{
  if(a.engines.includes("openai"))providerCalls++;
  return {items:[{url:"https://example.org/"+a.query,title:a.query,text:"evidence"}],
   errors:a.engines.map(engine=>({engine,message:engine==="wiki"?"No usable citations.":"HTTP 400"}))}
 };
 const follow=await evaluate('autoResearchPlan({provider:"local",model:"m",port:1337},"actual lecture","Test","brief",["wiki","openai"],"en",()=>false,()=>{},true)');
 assert.equal(providerCalls,1);assert.equal(followCount,1);assert.equal(follow.errors.length,2);
 assert.equal(follow.items.length,4);assert.equal(follow.items[3].title,"final term");
 requests=requests.filter(op=>!["research","research-transcript-plan"].includes(op));sent=sent.filter(([op])=>!["research","research-transcript-plan"].includes(op));

 assert.equal(fields.stage.textContent,"New session");
 const argosPrompt=evaluate('marketInstallPrompt("translation-runtime",{items:[],localTranslation:false,neural:[]})');
 assert(argosPrompt.includes("CTranslate2")&&!argosPrompt.includes("PyTorch"));
 const neuralPrompt=evaluate('marketInstallPrompt("nllb",{items:[],localTranslation:false,neural:[{id:"nllb",path:"/models/nllb"}]})');
 assert(neuralPrompt.includes("PyTorch")&&!neuralPrompt.includes("CTranslate2")&&neuralPrompt.includes("existing model weights"));

 assert(!requests.includes("start"));
 await fields.discover.onclick();
 assert.equal(fields.modelChoices.options.length,12);
 fields.modelChoices.value="model-8";fields.modelChoices.onchange();
 assert.equal(fields.model.value,"model-8");
 fields.model.value="m";await evaluate("saveQueue");requests.splice(requests.indexOf("catalog"),1);
 await fields.lang.onclick();
 assert.equal(fields.stage.textContent,"Yeni oturum");
 fields.title.value="Laboratuvar";
 await fields.record.onclick();
 assert.equal(fields.draft.textContent,"Draft");
 assert.equal(fields.pause.hidden,false);
 await fields.captions.onclick();
 assert.equal(evaluate("floating.draft.textContent").trim(),"Draft");
 assert.equal(evaluate("hasCaptions()"),true);
 evaluate("floating.larger.click()");
 assert.equal(evaluate("captionStyle.size"),20);
 assert.equal(evaluate("floating.sheet.style.fontSize"),"20pt");
 await evaluate("saveQueue");
 assert.equal(sent.filter(([op])=>op==="preferences").at(-1)[1].settings.captionStyle.size,20);
 assert(!requests.includes("live"));
 fields.liveTask.value="translate";
 fields.liveLang.value="tr";
 await fields.liveToggle.onclick();
 assert(evaluate("assistantJob.active"));
 entries.push({seq:1,start:1000,end:1600,kind:"speech",text:"İstanbul denemesi"});
 await evaluate("poll()");
 assert.equal(fields.rows.childElementCount,1);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(evaluate("assistantJob.latest"),"Live output");
 assert.equal(evaluate("floating.translated.textContent"),"");
 await evaluate("floating.langButton.click()");
 const captionOptions=evaluate("floating.panel.children[0]");
 const selects=captionOptions.children.slice(0,4).map(n=>n.children[0]);
 [selects[0].value,selects[1].value,selects[2].value,selects[3].value]=["translated","tr","de","argos"];
 selects[0].onchange();
 await captionOptions.children.at(-1).children.at(-1).click();
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(evaluate("floating.translated.textContent"),"Deutsche Übersetzung");
 assert.equal(evaluate("floating.box.hidden"),true);
 assert.equal(evaluate("floating.translationLine.hidden"),false);
 assert.equal(sent.find(([op])=>op==="desktop-caption-start")[1].target,"de");
 assert.equal(sent.find(([op])=>op==="desktop-caption-translate")[1].seq,1);
 evaluate("job.delay=3;job.elapsed=2500;captionDraw()");
 assert(!evaluate("floating.translated.textContent").includes("Deutsche"));
 evaluate("job.elapsed=4600;captionDraw()");
 assert.equal(evaluate("floating.translated.textContent"),"Deutsche Übersetzung");
 evaluate('cfg.desktopCaptionMode="both";captionDraw()');
 assert.equal(evaluate("floating.box.hidden"),false);
 assert.equal(evaluate("floating.source.textContent"),"İstanbul denemesi");
 // A completed translation must survive after its original scrolls out of view.
 entries.push(...[2,3,4,5].map(seq=>({seq,start:1600+seq,end:1600+seq+1,kind:"speech",text:"New speech "+seq})));
 evaluate("job.delay=0;rows=rows.concat("+JSON.stringify(entries.slice(-4))+");captionDraw()");
 assert.equal(evaluate("floating.translated.textContent"),"Deutsche Übersetzung");
 assert(!evaluate("floating.source.textContent").includes("İstanbul"));
 assert(evaluate("floating.sheet!==floating.translationSheet"));
 entries.splice(-4);evaluate("rows=rows.filter(r=>r.seq===1);captionDraw()");

 await evaluate("floating.langButton.click()");
 const originalOptions=evaluate("floating.panel.children[0]");
 originalOptions.children[0].children[0].value="original";
 await originalOptions.children.at(-1).children.at(-1).click();
 assert.equal(evaluate("floating.translated.textContent"),"");
 assert.equal(sent.filter(([op])=>op==="desktop-caption-stop").at(-1)[1].token,"caption-token");
 evaluate("job.delay=0;captionDraw()");
 assert.equal(requests.filter(op=>op==="live").length,1);
 assert.deepEqual(writes,[]);
 evaluate('studioKeys({altKey:true,code:"KeyS",target:{tagName:"INPUT"}})');
 assert(!requests.includes("stop"));
 evaluate('studioKeys({altKey:true,code:"KeyR",preventDefault(){}})');
 await new Promise(resolve=>setImmediate(resolve));
 assert(fields.modal.open);
 assert.equal(fields.content.children.find(n=>n.nodeName==="pre").textContent,"A recent line");
 assert.deepEqual(writes,[]);
 await fields.content.children.find(n=>n.textContent==="Metni kaydet").click();
 assert(!fields.modal.open);
 assert.equal(sent.filter(([name])=>name==="excerpt").at(-1)[1].save,true);
 assert.deepEqual(writes,[]);
 await fields.liveToggle.onclick();
 assert(!evaluate("assistantJob.active"));
 await fields.liveToggle.onclick();
 assert(evaluate("assistantJob.active"));
 await evaluate('openSession("bb")');
 assert.equal(evaluate("assistantJob"),null);
 assert.equal(evaluate("floating.translated.textContent"),"");
 await evaluate('openSession("aa")');
 await evaluate('poll()');
 assert.equal(requests.filter(op=>op==="live").length,1);
 await fields.captions.onclick();
 assert(!evaluate("hasCaptions()"));
 // A blocked browser window must keep the original studio DOM, captions and
 // translation alive. Closing its overlay must release only the caption lease.
 {
  const page=context.document,win=context.window,picture=win.documentPictureInPicture;
  const before=page.body.children.slice(),toast=fields.toast.textContent,oldTitle=page.title,oldClass=page.body.className;
  page.title="Hex Helper · Studio";page.body.className="focus hideRail";
  const oldLang=page.documentElement.lang;
  page.documentElement.lang="en";
  win.documentPictureInPicture={requestWindow:async()=>{throw Error("blocked")}};
  win.open=()=>null;
  evaluate('cfg.desktopCaptionMode="both";cfg.desktopCaptionTarget="de"');
  const stops=()=>requests.filter(name=>name==="desktop-caption-stop").length;
  const initialStops=stops();
  await fields.captions.click();
  await new Promise(resolve=>setImmediate(resolve));
  const overlay=evaluate("floating");
  assert.equal(overlay.win,null);
  assert.equal(overlay.root.className,"captionWindow captionInline");
  assert.equal(overlay.root.role,"region");
  assert.equal(overlay.close.title,"Altyazıyı kapat");
  assert.equal(overlay.close["aria-label"],overlay.close.title);
  assert.equal(fields.captions["aria-pressed"],"true");
  assert.equal(overlay.source.textContent,"İstanbul denemesi");
  assert.equal(overlay.translated.textContent,"Deutsche Übersetzung");
  assert.equal(overlay.translationLine.hidden,false);
  await overlay.root.children[0].children.find(n=>n.textContent==="↑").click();
  assert.equal(overlay.root.dataset.dock,"top");
  await overlay.langButton.click();assert.equal(overlay.panel.hidden,false);
  await overlay.langButton.click();assert.equal(overlay.panel.hidden,true);
  await overlay.close.click();
  assert.equal(stops(),initialStops+1);assert.equal(overlay.cache.size,0);
  assert.equal(evaluate("floating"),null);assert.equal(fields.captions["aria-pressed"],"false");
  assert.equal(page.body.className,"focus hideRail");assert.equal(page.documentElement.lang,"en");
  assert.equal(page.title,"Hex Helper · Studio");assert.deepEqual(page.body.children,before);
  assert.equal(fields.toast.textContent,toast);
  // WKWebView must not consume the trusted click on PiP. Test a throwing open,
  // then a native popup for which the red close button skips pagehide.
  let attempts=0,pipCalls=0,nativeWindow,openedUrl;
  win.documentPictureInPicture={requestWindow:async()=>{pipCalls++;return pip}};
  context.webkit={messageHandlers:{hexDesktop:{}}};
  win.open=url=>{openedUrl=url;if(++attempts===1)throw Error("blocked");return nativeWindow};
  evaluate('language="en";cfg.desktopCaptionMode="original"');
  await fields.captions.click();
  assert.equal(evaluate("floating.close.title"),"Close captions");
  assert.equal(evaluate("floating.translated.textContent"),"");
  assert.equal(evaluate("floating.notice.textContent"),"");
  await fields.captions.click();
  assert.deepEqual(page.body.children,before);
  nativeWindow={...pip,closed:false};
  evaluate('cfg.desktopCaptionMode="both"');
  await fields.captions.click();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(pipCalls,0);assert.equal(openedUrl,"about:blank");assert.equal(attempts,2);
  assert.equal(evaluate("floating.root"),nativeWindow.document.body);
  assert.equal(fields.toast.textContent,toast);
  nativeWindow.closed=true;
  evaluate("captionDraw()");
  assert.equal(evaluate("floating"),null);assert.equal(fields.captions["aria-pressed"],"false");
  assert.equal(stops(),initialStops+2);
  delete context.webkit;delete win.open;win.documentPictureInPicture=picture;
  page.title=oldTitle;page.body.className=oldClass;page.documentElement.lang=oldLang;
  evaluate('language="tr";cfg.desktopCaptionMode="original"');
 }
 await fields.bookmark.onclick();
 assert.equal(fields.rows.childElementCount,2);
 await fields.pause.onclick();
 assert.equal(fields.state.textContent,"Duraklatıldı");
 await fields.pause.onclick();
 assert.equal(fields.state.textContent,"Kaydediliyor");
 await fields.record.onclick();
 assert.equal(fields.state.textContent,"Kaydedildi");
 fields.search.value="istanbul";fields.search.oninput();
 assert.equal(fields.rows.childElementCount,1);
 await fields.export.onclick();
 assert(fields.modal.open);
 await fields.content.children.at(-1).onclick();
 assert(requests.includes("export"));
 await fields.aiTab.onclick();await fields.run.onclick();
 assert.equal(fields.result.textContent,"Done");
 assert.equal(share,false);
 fields.share.checked=true;await fields.share.onchange();
 assert(share);
 await fields.new.onclick();
 assert.equal(fields.rows.childElementCount,0);
 assert.equal(fields.title.value,"");
 assert.equal(evaluate("assistantJob"),null);
 assert.equal(fields.assistStrip.hidden,true);
 await fields.shortcuts.onclick();
 assert(fields.modal.open);
 await fields.close.onclick();
 await fields.memory.onclick();
 assert(fields.modal.open);
 assert(!requests.includes("search"));
 const area=fields.content.children;
 area[0].children[0].value="İstanbul";
 await area.find(n=>n.textContent==="Geçmişte ara").click();
 const results=area.at(-1);
 const ask=results.children.find(n=>n.textContent==="Seçilen metinleri sor");
 await ask.click();
 assert(!requests.includes("answer"));
 results.children.find(n=>n.className==="sourceCard").children[0].children[0].checked=true;
 await ask.click();
 assert.deepEqual(sent.filter(([name])=>name==="answer").at(-1)[1].refs,[{id:"aa",seq:1,offset:0}]);
 assert(!requests.includes("index"));
 assert.deepEqual(writes,[]);
 await fields.close.onclick();
 await evaluate('openSession("aa")');
 assert.equal(fields.copy.disabled,false);
 await fields.copy.onclick();
 assert.equal(writes.length,1);
 assert(writes[0].includes("İstanbul denemesi"));
 await fields.make.onclick();
 assert(fields.creator.open);
 assert(fields.docSource.value.includes("İstanbul"));
 await fields.appendNote.onclick();
 assert(fields.modal.open);
 await fields.content.children.at(-1).children[0].click();
 assert(!fields.modal.open);
 assert(fields.docSource.value.split("İstanbul").length>2);
 assert(!requests.includes("catalog")&&!requests.includes("compose"));
 fields.makeSize.value="4";fields.makeMode.value="general";
 fields.makeProvider.value="openai";await fields.makeProvider.onchange();
 fields.makeKey.value="secret";fields.makeModel.value="model";
 context.confirm=()=>false;
 await fields.createDoc.onclick();
 assert(!requests.includes("compose"));
 context.confirm=()=>true;
 fields.makeProvider.value="offline";await fields.makeProvider.onchange();
 assert.equal(fields.makeKey.value,"");
 await fields.createDoc.onclick();
 assert.equal(evaluate("maker.tab"),"brief");
 assert.equal(evaluate("maker.draft.title"),"Örnek");
 assert.equal(sent.filter(([name])=>name==="compose").at(-1)[1].allowCloud,false);
 await fields.reportTab.onclick();
 assert.equal(evaluate("maker.tab"),"report");
 await fields.editTab.onclick();
 assert.equal(evaluate("maker.tab"),"edit");
 await fields.slidesTab.onclick();
 assert.equal(evaluate("chapters(maker.draft).length"),3);
 assert(fields.draftView.children.some(n=>n.className==="deckViewer"));
 await fields.saveTab.onclick();
 const exportBox=fields.draftView.children[0];
 await exportBox.children.find(n=>n.textContent==="Dosyayı kaydet").click();
 assert(requests.includes("publish-file"));
 assert(!JSON.stringify(sent).includes("secret"));
 assert.equal(writes.length,1);
 await fields.closeMaker.onclick();
 await fields.openAI.onclick();
 assert.equal(fields.makeProvider.value,"chatgpt");
 await fields.apiSwitch.onclick();
 assert.equal(fields.makeProvider.value,"openai");
 assert(!requests.includes("link"));
 for(const [id,kind] of [["actionSlides","slides"],["actionReport","report"],["actionWeb","web"]]){
  await fields[id].onclick();
  assert.equal(evaluate("maker.intent"),kind);
  assert(fields.docSource.value.includes("İstanbul"));
 }
 assert(fields.researchBox.open);
 await fields.useDemo.onclick();
 assert.equal(evaluate("maker.intent"),"web");
 assert(fields.researchBox.open);
 assert(!requests.includes("research"));
 assert(fields.researchOpenAI.disabled);
 fields.researchAll.checked=true;fields.researchAll.onchange();
 assert(fields.researchWiki.checked&&fields.researchCrossref.checked&&!fields.researchOpenAI.checked);
 handlers.research=a=>({items:[{title:"Paper",url:"https://doi.org/10.1/test",text:"Evidence",engine:"crossref"}],errors:[{engine:"wiki",message:"Temporarily unavailable"}]});
 fields.researchQuery.value="test topic";
 await fields.searchWeb.onclick();
 assert.deepEqual(sent.filter(([op])=>op==="research").at(-1)[1].engines,["wiki","crossref","openaire"]);
 assert(fields.makeStatus.textContent.includes("Temporarily unavailable"));
 assert.equal(evaluate("maker.sources.length"),1);
 fields.researchSelectAll.checked=true;fields.researchSelectAll.onchange();
 assert.equal(evaluate("sourceArgs().web.length"),1);
 fields.enhanceAll.checked=true;fields.enhanceAll.onchange();
 assert.equal(evaluate("sourceArgs().enhancements.length"),6);
 assert(fields.enhanceVisuals.checked);
 assert.equal(evaluate("sourceArgs().output"),"web");
 await fields.webTab.onclick();
 assert(fields.draftView.children.some(n=>n.className==="reportPage interactivePreview"));
 // The desktop queue runs two selected media paths serially and exports each.
 const descendants=(root)=>[root,...root.children.filter(x=>x&&typeof x==="object").flatMap(descendants)];
 const buttonNamed=(root,name)=>descendants(root).find(n=>n.nodeName==="button"&&n.textContent===name);
 const fieldNamed=(root,name)=>descendants(root).find(n=>n.nodeName==="label"&&n.textContent===name)?.children[0];
 handlers.start=a=>current={id:"aa",state:"done",path:a.file};
 entries=[{seq:1,start:0,kind:"speech",text:"A transcribed sentence"}];
 // The output drive is opt-in. The model path and ordinary preference must survive all switches.
 const disk="/Volumes/Harici Disk/Çıktılar",local=fields.folder.value;
 let outputs={path:"",configured:false,available:true,writable:true,folder:local,freeBytes:3221225472};
 handlers["output-storage"]=a=>{
  if(a.action==="set")outputs={...outputs,configured:true,path:a.path,folder:a.path||local};
  return {...outputs}
 };
 handlers["model-storage"]=()=>({path:"/models",available:true,writable:true,copy:{},localCount:0,localBytes:0});
 handlers.choose=()=>({path:disk});
 evaluate('language="en";setup.media={market:{storage:{path:"/models",available:true,writable:true},items:[]}};setup.outputStorage={path:"",configured:false};session={...session,path:"/archive/Past.txt"}');
 assert.equal(evaluate("exportFolder()"),"/archive");
 assert.equal(fields.outputDrive.hidden,false);
 await evaluate("openMarket()");
 await buttonNamed(fields.content,"Storage").click();
 assert(fieldNamed(fields.content,"Model folder"));
 await buttonNamed(fields.content,"Outputs").click();
 const outputButton=name=>buttonNamed(fields.content,name);
 assert(!outputButton("Copy local models"));
 const driveField=fieldNamed(fields.content,"Output folder");
 await outputButton("Fill with model folder").click();
 assert.equal(driveField.value,"/models");assert.equal(outputs.path,"");
 await outputButton("Choose folder").click();
 assert.equal(driveField.value,disk);assert.equal(outputs.path,"");
 evaluate('maker.folder="/archive";maker.saveForm={name:"Keep me",folder:"/archive"}');
 await outputButton("Use this folder").click();
 assert.equal(evaluate("outputFolder()"),disk);assert.equal(evaluate("exportFolder()"),disk);
 assert.equal(evaluate("folderOfSession()"),"/archive");
 assert.equal(evaluate("maker.folder"),undefined);assert.equal(evaluate("maker.saveForm.folder"),undefined);
 assert.equal(evaluate("maker.saveForm.name"),"Keep me");
 assert(fields.defaultDestination.hidden);assert.equal(fields.outputDriveStatus.textContent,disk);
 await evaluate("persist()");
 assert.equal(settings.folder,local);assert.equal(evaluate("setup.media.market.storage.path"),"/models");
 outputs.available=false;
 await outputButton("Refresh").click();
 assert.equal(evaluate("outputFolder()"),disk);
 assert.match(fields.outputDriveStatus.textContent,/Reconnect the drive/);
 outputs.available=true;
 await outputButton("Refresh").click();
 assert.equal(fields.outputDriveStatus.textContent,disk);
 evaluate('savePanel($("draftView"),{title:"Draft",sections:[]})');
 const destination=descendants(fields.draftView).filter(n=>n.nodeName==="label"&&n.textContent==="Destination").at(-1).children[0];
 assert.equal(destination.value,disk);
 destination.value="/one-off";destination.oninput();
 await descendants(fields.draftView).filter(n=>n.textContent==="Save file").at(-1).click();
 assert.equal(sent.filter(([op])=>op==="publish-file").at(-1)[1].folder,"/one-off");
 assert.equal(evaluate("outputFolder()"),disk);
 evaluate('language="tr"');
 await evaluate("openBatch()");
 const batch=fields.content;
 const paths=descendants(batch).find(n=>n.nodeName==="textarea");
 paths.value="/test/first.mp4\n/test/second.wav";
 const start=descendants(batch).find(n=>n.nodeName==="button"&&["Start queue","Kuyruğu başlat"].includes(n.textContent));
 const startCount=sent.filter(([op])=>op==="start").length;
 const exportCount=sent.filter(([op])=>op==="publish-file").length;
 await start.click();
 assert.equal(sent.filter(([op])=>op==="start").length-startCount,2);
 assert.equal(sent.filter(([op])=>op==="publish-file").length-exportCount,8);
 assert.deepEqual(sent.filter(([op])=>op==="start").slice(-2).map(([,a])=>a.file),["/test/first.mp4","/test/second.wav"]);
 assert(sent.filter(([op])=>op==="start").slice(-2).every(([,a])=>a.settings.folder===disk));
 assert(sent.filter(([op])=>op==="publish-file").slice(-8).every(([,a])=>a.folder===disk));
 // Register independent cloud models, keep the current file paths, and select language/Whisper.
 const translationPicker=fieldNamed(batch,"Translation engine / model")||fieldNamed(batch,"Çeviri motoru / modeli");
 const documentPicker=fieldNamed(batch,"Document model")||fieldNamed(batch,"Belge modeli");
 assert(translationPicker.options.some(o=>o.id==="cloud-connect"));
 assert(documentPicker.options.some(o=>o.id==="cloud-connect"));
 const originalTranslation=translationPicker.value,originalDocument=documentPicker.value;
 translationPicker.value="cloud-connect";await translationPicker.onchange();
 assert(fields.creator.open);assert.equal(translationPicker.value,originalTranslation);
 await fields.closeMaker.onclick();
 assert.equal(translationPicker.value,originalTranslation);
 translationPicker.value="cloud-connect";await translationPicker.onchange();
 fields.makeProvider.value="openai";fields.makeModel.value="translate-model";fields.makeKey.value="test-key";
 await fields.saveWorkspaceModel.onclick();
 assert.equal(paths.value,"/test/first.mp4\n/test/second.wav");
 assert.equal(evaluate("workspaceCloudModels.length"),1);
 assert.equal(translationPicker.value,"cloud:1");assert.equal(documentPicker.value,originalDocument);
 assert(documentPicker.options.some(o=>o.id==="cloud:1"));
 documentPicker.value="cloud-connect";await documentPicker.onchange();
 fields.makeProvider.value="gemini";fields.makeModel.value="document-model";fields.makeKey.value="test-other-key";
 await fields.saveWorkspaceModel.onclick();
 assert.equal(documentPicker.value,"cloud:2");assert.equal(translationPicker.value,"cloud:1");
 assert(translationPicker.options.some(o=>o.id==="cloud:2"));
 evaluate('setup.media={models:[{id:"/models/whisper-large.bin",name:"large",gpu:true,cpu:true}]}');
 await evaluate("openBatch()");
 const queue=fields.content;
 descendants(queue).find(n=>n.nodeName==="textarea").value="/test/cloud.mp4";
 const named=(a,b)=>fieldNamed(queue,a)||fieldNamed(queue,b);
 named("Spoken language","Konuşma dili").value="de";
 named("Whisper model","Whisper modeli").value="/models/whisper-large.bin";
 named("Compute","İşlemci").value="gpu";
 named("Translation engine / model","Çeviri motoru / modeli").value="cloud:1";
 named("Translation target","Çeviri hedefi").value="tr";
 named("Document model","Belge modeli").value="cloud:2";
 await (buttonNamed(queue,"Start queue")||buttonNamed(queue,"Kuyruğu başlat")).click();
 const lastStart=sent.filter(([op])=>op==="start").at(-1)[1];
 assert.equal(lastStart.settings.language,"de");assert.equal(lastStart.settings.mediaModel,"/models/whisper-large.bin");assert.equal(lastStart.settings.compute,"gpu");
 const translation=sent.filter(([op])=>op==="translate-text").at(-1)[1];
 assert.equal(translation.provider,"openai");assert.equal(translation.model,"translate-model");assert.equal(translation.allowCloud,true);assert.equal(translation.source,"de");assert.equal(translation.target,"tr");
 const doc=sent.filter(([op])=>op==="compose").at(-1)[1];
 assert.equal(doc.provider,"gemini");assert.equal(doc.model,"document-model");assert.equal(doc.allowCloud,true);assert.equal(doc.source,"Translated A transcribed sentence");
 const save=sent.filter(([op])=>op==="save-translation").at(-1)[1];
 assert.equal(save.text,"Translated A transcribed sentence");assert(!("key" in save));
 assert.equal(save.folder,disk);
 await evaluate("openTranslation()");
 const trans=fields.content;
 const studioPicker=fieldNamed(trans,"Translation engine / model")||fieldNamed(trans,"Çeviri motoru / modeli");
 assert(studioPicker.options.some(o=>o.id==="cloud-connect"));
 assert(studioPicker.options.some(o=>o.id==="cloud:2"));
 const beforeStudio=studioPicker.value;
 studioPicker.value="cloud-connect";await studioPicker.onchange();
 assert(fields.creator.open);await fields.closeMaker.onclick();
 assert.equal(studioPicker.value,beforeStudio);
 const areas=descendants(trans).filter(n=>n.nodeName==="textarea");
 areas[0].value="Günaydın";
 await (buttonNamed(trans,"Translate text")||buttonNamed(trans,"Metni çevir")).click();
 assert.equal(areas[1].value,"Translated Günaydın");
 await buttonNamed(trans,"Çeviriyi kaydet").click();
 assert.equal(sent.filter(([op])=>op==="save-translation").at(-1)[1].folder,disk);
 // A connected account automatically discovers a real text model, rather than
 // leaving Model ID blank when the user has selected ChatGPT OAuth.
 handlers.connections=()=>({accounts:{profiles:[{id:"oauth-fixture",label:"Connected fixture",active:true,plan:true}],
  pending:[],cli:[],tools:{},errors:{}},runtime:{running:false,installed:{}}});
 handlers.catalog=a=>a.provider==="chatgpt"?[
  {id:"audio-only",nonText:true},{id:"embed-only",embedding:true},
  {id:"gpt-test",label:"Fixture text",recommended:true},{id:"gpt-other",label:"Other text"}
 ]:[{id:"local-model",label:"Local model"}];
 fields.makeProvider.value="chatgpt";evaluate("setProvider()");
 const beforeCatalog=sent.filter(([op])=>op==="catalog").length;
 studioPicker.value="cloud-connect";await studioPicker.onchange();
 assert.equal(sent.filter(([op])=>op==="catalog").length,beforeCatalog+1);
 assert.equal(fields.profile.value,"oauth-fixture");
 assert.equal(fields.makeModel.value,"gpt-test");
 assert.equal(fields.makeChoices.options.length,3); // placeholder + two text IDs
 assert.equal(fields.makeChoices.value,"gpt-test");
 fields.makeChoices.value="gpt-other";fields.makeChoices.onchange();
 await fields.saveWorkspaceModel.onclick();
 assert.equal(studioPicker.value,"cloud:3");
 assert.equal(evaluate("workspaceCloudModels[2].args.profile"),"oauth-fixture");
 assert(fields.assistantModel.options.some(o=>o.id==="cloud:3"));
 // The assistant and the Creation Studio use the same cloud selection.
 fields.assistantModel.value="cloud:3";await fields.assistantModel.onchange();
 assert.equal(evaluate("assistantModelPlan().model.model"),"gpt-other");
 assert.equal(evaluate("assistantModelPlan().engine"),"cloud");
 await evaluate("openMakerFromAssistant()");
 assert.equal(fields.makeProvider.value,"chatgpt");assert.equal(fields.makeModel.value,"gpt-other");
 assert.equal(fields.researchOpenAI.disabled,false);
 await fields.closeMaker.onclick();
 // Research, output, enhancement, writing controls and independent model choices survive queue launch.
 handlers.research=a=>({items:[
  {title:"Paper A",url:"https://doi.org/10.1/a",text:"A excerpt",engine:"crossref"},
  {title:"Paper B",url:"https://doi.org/10.1/b",text:"B excerpt",engine:"wiki"}],errors:[]});
 handlers["assist-text"]=a=>({text:"Assistant "+a.task});
 handlers["save-workspace-text"]=a=>({path:"/test/"+a.kind+".txt"});
 await evaluate('openBatch({paths:"/test/study.mp4",documentModel:"cloud:3",formats:["slides","web"],intent:"slides",style:"research",size:7,guidance:"Explain the equations",enhancements:["evidence","compare","slides","interactive"],tasks:["tasks","ask"],question:"What is the conclusion?",researchMode:"shared",research:{engines:["wiki","crossref"]}})');
 const shared=fields.content;
 const get=(root,en,tr)=>fieldNamed(root,en)||fieldNamed(root,tr);
 const btn=(root,en,tr)=>buttonNamed(root,en)||buttonNamed(root,tr);
 get(shared,"Research topic / search terms","Araştırma konusu / arama sorgusu").value="physics experiment";
 await btn(shared,"Search & review","Ara ve incele").click();
 assert.equal(sent.filter(([op])=>op==="research").at(-1)[1].query,"physics experiment");
 assert(!("text" in sent.filter(([op])=>op==="research").at(-1)[1]));
 const sourceCards=descendants(shared).filter(n=>n.className==="batchSource");
 assert.equal(sourceCards.length,2);
 const check=descendants(sourceCards[0]).find(n=>n.type==="checkbox");check.checked=true;check.onchange();
 let exportFrom=sent.length;
 await btn(shared,"Start queue","Kuyruğu başlat").click();
 const composed=sent.slice(exportFrom).find(([op])=>op==="compose")[1];
 assert.equal(composed.provider,"chatgpt");assert.equal(composed.profile,"oauth-fixture");assert.equal(composed.allowCloud,true);
 assert.equal(composed.mode,"research");assert.equal(composed.size,7);assert.equal(composed.guidance,"Explain the equations");
 assert.deepEqual(composed.enhancements,["evidence","compare","slides","interactive","visuals"]);
 assert(composed.visualDesign&&composed.designSlides&&composed.designWeb);
 assert(!composed.imageKey&&!composed.allowGeneration);
 assert.equal(composed.web.length,1);assert.equal(composed.web[0].title,"Paper A");
 assert.deepEqual(sent.slice(exportFrom).filter(([op])=>op==="publish-file").map(([,a])=>a.format),["slides","web"]);
 assert.deepEqual(sent.slice(exportFrom).filter(([op])=>op==="assist-text").map(([,a])=>a.task),["tasks","ask"]);
 assert.equal(sent.slice(exportFrom).filter(([op])=>op==="assist-text").at(-1)[1].question,"What is the conclusion?");
 assert(sent.slice(exportFrom).filter(([op])=>op==="save-workspace-text").every(([,a])=>!("key" in a)&&!("profile" in a)));
 assert(sent.slice(exportFrom).filter(([op])=>op==="save-workspace-text").every(([,a])=>a.folder===disk));
 // Reset while viewing history. Never reselect the old disk from the session or a cached form.
 await fields.outputDrive.click();
 assert.equal(fieldNamed(fields.content,"Çıktı klasörü").value,disk);
 await outputButton("Varsayılana dön").click();
 assert.equal(fields.defaultDestination.hidden,false);assert(fields.outputDriveStatus.hidden);
 assert.equal(evaluate("outputFolder()"),local);assert.equal(evaluate("exportFolder()"),local);
 assert.equal(settings.folder,local);assert.equal(evaluate("maker.saveForm?.folder"),undefined);
 assert(!sent.some(([op,a])=>op==="model-storage"&&a.action==="set"));
 // Per-document mode pauses before document generation and supports Stop.
 await evaluate('openBatch({paths:"/test/first.mp4\\n/test/second.wav",documentModel:"cloud:3",formats:["brief"],researchMode:"per-file"})');
 const per=fields.content;const initialCompose=sent.filter(([op])=>op==="compose").length;
 const running=btn(per,"Start queue","Kuyruğu başlat").click();
 await new Promise(resolve=>setImmediate(resolve));
 assert(btn(per,"Skip research","Araştırmayı atla"));
 assert.equal(sent.filter(([op])=>op==="compose").length,initialCompose);
 await btn(per,"Skip research","Araştırmayı atla").click();
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(sent.filter(([op])=>op==="compose").length,initialCompose+1);
 await btn(per,"Stop queue","Kuyruğu durdur").click();
 await running;
 assert.equal(evaluate("workspaceBusy"),false);
 assert.equal(sent.filter(([op])=>op==="compose").length,initialCompose+1);
 evaluate('setup.media={translation:{nllb:true},market:{items:[],neural:[]}}');
 await evaluate("openMarket()");
 const testMode=()=>descendants(fields.content).find(n=>n.options?.some(o=>o.id==="compare"));
 assert.deepEqual(testMode().options.map(o=>o.id),["auto","cpu","gpu","compare"]);
 const result=()=>evaluate("marketResults.get('nllb')");
 const checkMode=async mode=>{
   const select=testMode();select.value=mode;select.onchange();
   await btn(fields.content,"Test","Dene").click()
 };
 handlers["translate-text"]=a=>({text:"example",device:a.testDevice==="cpu"?"cpu":"cuda",gpu:"Fixture",memoryMiB:123,memoryKind:"peak",loadMs:7,inferenceMs:13,totalMs:26});
 await checkMode("compare");
 assert.equal(result().lines.length,2);
 assert.match(result().lines[0].text,/CPU.*7 ms.*13 ms.*26 ms/);
 assert.match(result().lines[1].text,/CUDA.*Fixture.*123 MiB/);
 await checkMode("auto");assert.equal(result().ok,true);
 handlers["translate-text"]=()=>({text:"test",device:"cpu"});
 await checkMode("gpu");assert.equal(result().failed,true);
 await checkMode("cpu");assert.equal(result().ok,true);
 await checkMode("compare");assert.equal(result().partial,true);
 assert.equal(sent.at(-1)[1].source,"en");
 assert.equal(sent.at(-1)[1].target,"tr");
 await btn(fields.content,"Needs attention · 1","Kontrol et · 1").click();
 assert.ok(btn(fields.content,"Retry failed · 1","Hatalıları dene · 1"));
 const advice=evaluate("hardwareAdvice");
 const macPlan=advice({memory:{unified:true,ram:16384}},{models:[
   {name:"Small",cpu:true,gpu:true},{name:"Tiny",gpu:true,cpu:true,coreml:true}
 ]},"en-tr",new Map());
 assert.equal(macPlan.speech.name,"Tiny");
 assert.equal(macPlan.chat,"3–4B Q4");
 assert.equal(macPlan.compute,"auto");
 const hardware={memory:{cards:[{name:"RTX 5080",free:13700,total:16384}],available:40000}};
 const inventory={models:[{kind:"ct2",name:"Turbo",gpu:true},{name:"Tiny",cpu:true}],translation:{pairs:["en-tr"],nllb:true,madlad:true}};
 const records=new Map();
 let plan=advice(hardware,inventory,"en-tr",records);
 assert.equal(plan.speech.name,"Turbo");assert.equal(plan.provider,"argos");
 records.set("en-tr",{direction:"en-tr",failed:true,mode:"cpu"});
 assert.equal(advice(hardware,inventory,"en-tr",records).provider,"nllb");
 records.set("nllb",{direction:"en-tr",failed:true,mode:"auto",repair:"repair-neural"});
 hardware.memory.cards[0].free=0;
 plan=advice(hardware,inventory,"en-tr",records);
 assert.equal(plan.speech.name,"Tiny");assert.equal(plan.provider,"offline");assert.equal(plan.compute,"cpu");
 assert.equal(advice({},inventory,"en-tr",records).chat,null);
 records.set("madlad",{direction:"en-tr",ok:true,mode:"gpu"});
 hardware.memory.cards[0].free=13700;
 assert.equal(advice(hardware,inventory,"en-tr",records).provider,"madlad");
 records.delete("en-tr");
 assert.equal(advice(hardware,inventory,"en-tr",records).provider,"madlad");
 handlers["translate-text"]=a=>({engine:a.engine,device:a.testDevice==="gpu"?"cuda":"cpu",translations:["Bir","İki","Üç"],sampleMs:[3300,140,110]});
 const checkLive=()=>btn(fields.content,"Check 3 lines","3 satırı dene").click();
 await checkLive();
 assert.equal(sent.at(-1)[1].liveSamples.length,3);
 const route=sent.at(-1)[1];
 assert.equal(route.engine,"nllb");
 assert.ok(descendants(fields.content).some(n=>String(n.textContent).includes("125 ms")));
 await btn(fields.content,"Save for browser","Tarayıcı için kaydet").click();
 assert.equal(sent.at(-1)[1].settings.captionPreset,"en/tr/nllb/"+route.testDevice);
 handlers["translate-text"]=a=>({engine:a.engine,device:"cpu",translations:["Bir","İki",""],sampleMs:[30,20,10]});
 await checkLive();
 assert(!btn(fields.content,"Save for browser","Tarayıcı için kaydet"));
 assert(!btn(fields.content,"Preset saved","Ön ayar kaydedildi"));
 await fields.find.onclick();
 assert.equal(fields.findBar.hidden,false);
 evaluate('rows=[{seq:1,kind:"speech",text:"İstanbul güzel"},{seq:2,kind:"speech",text:"Ankara"},{seq:3,kind:"speech",text:"İstanbul"}]');
 fields.search.value="istanbul";fields.search.oninput();
 assert.equal(fields.matchPosition.textContent,"1 / 2");
 assert.match(fields.count.textContent,/^3 /);
 await fields.nextMatch.onclick();assert.equal(fields.matchPosition.textContent,"2 / 2");
 fields.search.onkeydown({key:"Enter",preventDefault(){}});
 assert.equal(fields.matchPosition.textContent,"1 / 2");
 fields.search.onkeydown({key:"Enter",shiftKey:true,preventDefault(){}});
 assert.equal(fields.matchPosition.textContent,"2 / 2");
 evaluate('rows.push({seq:4,kind:"speech",text:"İstanbul bugün"});renderRows(rows.slice(-1))');
 assert.equal(fields.matchPosition.textContent,"2 / 3");
 assert.match(fields.count.textContent,/^5 /);
 await fields.copy.onclick();assert.equal(writes.at(-1),"İstanbul güzel\nİstanbul\nİstanbul bugün");
 await fields.closeFind.onclick();assert.equal(fields.findBar.hidden,true);
 assert.match(fields.count.textContent,/^6 /);
 // Image search and current-account generation are distinct permissions.
 const pictures=evaluate('imageSettings(document.createElement("section"))');
 const boxes=descendants(pictures.wrap).filter(e=>e.type==="checkbox");
 assert.equal(boxes.length,3);boxes[1].checked=false;
 const imageChoice=descendants(pictures.wrap).find(n=>n.nodeName==="select");
 imageChoice.value="model";imageChoice.onchange();
 const auth={provider:"chatgpt",model:"gpt-6-astra",profile:"current"};
 const preset=pictures.approve(1,"",auth);
 assert.deepEqual([...preset.imageSources],["openverse","nasa"]);
 assert.equal(preset.imageMode,"connected");
 assert(!preset.imageKey&&!preset.allowGeneration);
 boxes.forEach(b=>b.checked=false);
 assert.equal(pictures.approve(1,"",auth).imageSources.length,0);
 assert.equal(pictures.approve(1,"",{provider:"local",model:"model"}).imageMode,"drawing");
 imageChoice.value="paid";imageChoice.onchange();
 assert.throws(()=>pictures.approve(1,"",auth));
 pictures.clear();
 assert.equal(pictures.approve(1,"",auth).imageMode,"all");
 const base={lang:"en",title:"Old",summary:"Initial",sources:["First"],theme:"ink",actions:[],web:[],
   sections:[{title:"A",points:["1","2","3","4","5","6"],refs:[1],webRefs:[],body:"A",notes:"N"},
     {title:"B",points:["7"],refs:[1],webRefs:[],body:"B",notes:"B"}]};
 const updated=structuredClone(base);
 updated.title="New";updated.theme="ocean";updated.sections[0].points=["replacement","last"];updated.sections[1].title="Changed";
 context.base=base;context.updated=updated;
 const isolated=evaluate("isolateSlide(base,updated,chapters(base)[2])");
 assert.deepEqual([...isolated.sections[0].points],["1","2","3","4","replacement","last"]);
 assert.equal(isolated.sections[1].title,"B");assert.equal(isolated.theme,"ink");
 assert.equal(evaluate("isolateSlide(base,updated,chapters(base)[0]).title"),"New");
 evaluate('maker.editions={base,script:"First"};maker.edition="slides";maker.draft=updated;maker.versions=[];maker.sources=[];switchEdition("web")');
 assert.equal(evaluate('maker.draft.title'),"Old");
 evaluate('maker.draft.title="Web";switchEdition("slides")');
 assert.equal(evaluate('maker.draft.title'),"New");
 evaluate('switchEdition("web")');
 assert.equal(evaluate('maker.draft.title'),"Web");
 handlers["research-transcript-plan"]=()=>({queries:[{query:"drawing practice sketchbook"}]});
 const autoQueries=[];
 handlers.research=a=>{
   autoQueries.push(a);
   if(a.query==="drawing practice")return {items:[{engine:"wiki",url:"https://example.org/test",text:"drawing"}]};
   return {items:[],errors:[{engine:"wiki",message:"Wikipedia found no matching excerpts."}]}
 };
 const retry=await evaluate('autoResearchPlan({provider:"local",model:"m"},"test","title","slides",["wiki","openai"],"en")');
 assert.equal(autoQueries.length,2);
 assert.deepEqual(autoQueries[1].engines,["wiki"]);
 assert.equal(retry.items.length,1);assert.equal(retry.errors.length,0);
 // Exercise the real review action, confirmation, per-output history and save selection.
 evaluate('resetReview();maker.draft=JSON.parse(JSON.stringify(base));maker.page=2;maker.sources=[];maker.previous=null;maker.busy=false;maker.researchBusy=false;maker.theme="ink";showPanel("slides")');
 fields.makeProvider.value="chatgpt";fields.makeModel.value="gpt-6-astra";fields.profile.value="current";
 handlers.draft=a=>a.draft;
 context.nextReview={draft:structuredClone(updated),editMessage:"Updated the slide."};
 evaluate('studioJob=async args=>{globalThis.approvedReview=args;return globalThis.nextReview}');
 fields.scopeSlide.onclick();
 await evaluate("runReview(true)");
 assert.equal(context.approvedReview.slideScope,"bullets");
 assert.equal(context.approvedReview.pointOffset,4);
 assert.equal(context.approvedReview.targetSection,1);
 assert.equal(context.approvedReview.source,"First");
 assert.equal(evaluate('maker.draft.sections[0].points[4]'),"replacement");
 assert.equal(evaluate('maker.page'),2);
 evaluate('showPanel("web")');
 assert.equal(evaluate('maker.draft.sections[0].points[4]'),"5");
 context.nextReview={draft:structuredClone(updated),editMessage:"Updated web."};
 await evaluate("runReview(true)");
 assert.equal(context.approvedReview.output,"web");
 assert.equal(context.approvedReview.targetSection,0);
 assert.equal(evaluate("maker.draft.theme"),"ocean");
 evaluate('showPanel("slides")');
 assert.equal(evaluate("maker.draft.theme"),"ink");
 assert.equal(evaluate("maker.draft.sections[0].points[4]"),"replacement");
 evaluate('restoreProject()');
 assert.equal(evaluate("maker.draft.sections[0].points[4]"),"5");
 evaluate('showPanel("web")');
 assert.equal(evaluate("maker.draft.theme"),"ocean");
 // Whisper filters never reach the network. Only a verified requested transfer may select a model.
 {
  const priorTimeout=context.setTimeout,priorConfirm=context.confirm,confirmations=[],transfers=[];
  const files=JSON.parse(source("../src/whisper-models.json")).map(item=>{
   const turbo=item.file.includes("turbo"),englishOnly=item.file.includes(".en");
   return {...item,speech:true,repo:"ggerganov/whisper.cpp",turbo,englishOnly,translate:!turbo&&!englishOnly}
  });
  const whisperMedia={models:[],translation:{},market:{items:[...files,{id:"tr-en",title:"Argos · TR → EN",mb:121}],neural:[]}};
  const publicFile={...files.find(f=>f.id==="medium-q5"),repo:"fixture/turkish",id:"hf-id",title:"ggml-turkish-q5.bin",file:"ggml-turkish-q5.bin"};
  let nextPoll,download,fail=false;
  handlers.media=()=>({media:whisperMedia});
  handlers["whisper-market"]=a=>{
   transfers.push(a);
   if(a.action==="search"){
    assert.equal(a.query,"fixture/turkish");assert.equal(a.allowSearch,true);return {items:[publicFile]}
   }
   if(a.action==="install"){
    assert.equal(a.allowInstall,true);
    const item=[...files,publicFile].find(f=>f.id===a.id);assert.ok(item);
    return download={...item,transferId:"token-"+transfers.length,running:true,stage:"downloading",received:1000}
   }
   if(a.action==="cancel"){
    assert.equal(a.transferId,download.transferId);download={...download,running:false,stage:"cancelled"};return download
   }
   assert.equal(a.action,"status");
   if(!download.running)return download;
   if(fail)return {...download,running:false,stage:"failed",error:"Checksum mismatch"};
   const key=download.id+"-key",path="/models/"+download.file;
   const reused=whisperMedia.models.some(m=>m.id===path);
   if(!reused)whisperMedia.models.push({id:path,key,kind:"ggml",cpu:true,gpu:true,name:download.file,english:download.translate});
   const local=files.find(f=>f.id===download.id);if(local)Object.assign(local,{installed:true,key});
   return {...download,running:false,stage:"done",result:{key,path,reused}}
  };
  context.confirm=q=>{confirmations.push(q);return true};
  context.setTimeout=(fn,delay)=>{if(delay===950)nextPoll=fn;else priorTimeout(fn,delay)};
  evaluate('language="en";job={state:"idle"};workspaceBusy=false;setup.media={translation:{},market:{items:[],neural:[]}}');
  fields.language.value="tr";fields.mediaModel.value="";fields.appleEncoder.value="coreml";fields.compute.value="gpu";
  await evaluate("openMarket()");
  const market=descendants(fields.content).find(x=>x.className==="aiMarket");market.isConnected=true;
  await buttonNamed(market,"Rescan").click();
  await buttonNamed(market,"Get models").click();
  const panel=descendants(market).find(x=>x.className==="whisperCatalog");
  const input=fieldNamed(panel,"Search Whisper"),selector=fieldNamed(panel,"Filter");
  const type=q=>{input.value=q;input.oninput()};
  const textIn=(root,q)=>descendants(root).some(n=>n.textContent?.includes(q));
  const run=async(name,cancel=false)=>{
   nextPoll=null;
   const task=buttonNamed(panel,name).click();
   await new Promise(resolve=>setImmediate(resolve));assert.ok(nextPoll);
   assert.ok(descendants(market).find(n=>n.nodeName==="progress"&&n.value===1000));
   if(cancel)await buttonNamed(market,"Cancel").click();
   nextPoll();await task
  };
  assert.equal(selector.value,"multi");assert.ok(textIn(panel,"Large v3 Turbo"));
  assert.ok(textIn(market,"Argos · TR → EN"));
  type("large-v3");assert.ok(textIn(panel,"3.10 GB"));assert.ok(textIn(panel,"No direct English translation"));
  type("large-v3-q5");assert.ok(textIn(panel,"Whisper Large v3 · Q5"));assert(!textIn(panel,"Whisper Large v3 Turbo"));
  type("large-v3");
  selector.value="translate";selector.onchange();assert(!textIn(panel,"Whisper Large v3 Turbo"));
  await buttonNamed(panel,"Medium").click();type("medium q5");assert.equal(transfers.length,0);
  assert.ok(textIn(panel,"Whisper Medium · Q5"));assert(!textIn(panel,"Whisper Tiny"));
  await run("Download & use",true);assert.ok(textIn(market,"Download cancelled"));assert.equal(fields.mediaModel.value,"");
  fail=true;await run("Download & use");fail=false;assert.ok(textIn(market,"Checksum mismatch"));assert.equal(fields.mediaModel.value,"");
  await run("Download");assert.equal(fields.mediaModel.value,"");
  await run("Use model");assert.equal(fields.mediaModel.value,"/models/ggml-medium-q5_0.bin");
  assert.equal(transfers.filter(t=>t.action==="install").at(-1).reuseOnly,true);
  assert.equal(fields.compute.value,"gpu");assert.equal(fields.appleEncoder.value,"auto");assert.equal(fields.speechEngine.value,"media");
  assert.deepEqual(sent.filter(([op])=>op==="preferences").at(-1)[1].settings,{speech:"media",mediaModel:fields.mediaModel.value,appleEncoder:"auto"});
  assert(confirmations.some(c=>c.includes("SHA-256")));
  const selected=fields.mediaModel.value;
  type("small.en q5");assert.ok(textIn(panel,"English only"));
  const attempt=transfers.length;
  await buttonNamed(panel,"Download & use").click();
  assert.equal(transfers.length,attempt);assert.equal(fields.mediaModel.value,selected);assert.ok(textIn(market,"Select English"));
  type("fixture/turkish");assert(!transfers.some(a=>a.action==="search"));
  await buttonNamed(panel,"Search Hugging Face").click();assert.ok(textIn(panel,"fixture/turkish"));
  evaluate('job.state="recording"');await run("Download & use");assert.equal(fields.mediaModel.value,selected);
  evaluate('job.state="idle"');await run("Use model");assert.equal(fields.mediaModel.value,"/models/ggml-turkish-q5.bin");
  await buttonNamed(panel,"Back to catalog").click();await buttonNamed(panel,"Turbo").click();
  await run("Download & use");assert.equal(fields.mediaModel.value,"/models/ggml-large-v3-turbo-q5_0.bin");
  fields.language.value="en";
  await buttonNamed(panel,"Turkish speech").click();
  assert.equal(selector.value,"tr");assert.ok(textIn(panel,"21 / 33"));
  type("medium.en");assert.ok(textIn(panel,"No matches"));
  await buttonNamed(panel,"Turbo").click();assert.equal(selector.value,"tr");
  type("large-v3-turbo-q5");
  await run("Use model",true);assert.equal(fields.language.value,"en");
  fail=true;await run("Use model");fail=false;assert.equal(fields.language.value,"en");
  evaluate('job.state="recording"');await run("Use model");assert.equal(fields.language.value,"en");
  evaluate('job.state="idle"');
  await run("Use model");assert.equal(fields.language.value,"tr");
  assert.equal(sent.filter(([op])=>op==="preferences").at(-1)[1].settings.language,"tr");
  assert.ok(confirmations.at(-1).includes("set to Turkish"));
  fields.language.value="auto";type("large-v3-q5");
  await run("Download");assert.equal(fields.language.value,"auto");
  type("base q5");await run("Download & use");assert.equal(fields.language.value,"tr");
  await buttonNamed(panel,"Back to catalog").click();assert.equal(selector.value,"multi");
  await buttonNamed(panel,"Turbo").click();await run("Use model");
  await buttonNamed(market,"GPU & runtime").click();assert.equal(buttonNamed(market,"Test EN").disabled,false);
  context.setTimeout=priorTimeout;context.confirm=priorConfirm;
  delete handlers.media
 }
 // Mac GGUF downloads are reusable after upgrading, without another search or download.
 evaluate('language="en";maker.busy=maker.researchBusy=workspaceBusy=false;setup.home="/Users/fixture"');
 const gguf="Qwen3VL-8B-Instruct-Q4_K_M.gguf",prefix="/Users/fixture/Library/Application Support/jarvis/hex-helper/text-models/";
 const installedFile={name:"0123456789abcdef-"+gguf,path:prefix+"0123456789abcdef-"+gguf,size:5000000000,managed:true};
 const offer={file:"Second.gguf",id:"verified-id",repo:"fixture/model",size:5000000,downloads:1,sha:"a".repeat(64),fits:true};
 let runtime={installed:{gguf:true},bundled:true,running:false,port:0};
 let transfer={},starts=[],checks=0,warnings=[],polls=0;
 handlers["model-market"]=a=>{
  if(a.action==="scan"){assert(a.managedOnly);return {runtime:true,bundled:true,items:[installedFile],patches:["weights-patch-all-5.gguf"]}}
  if(a.action==="search")return {groups:[[offer]],folder:prefix,budget:10000000,basis:"unified"};
  if(a.action==="install"){
   assert(a.allowInstall);assert.equal(a.id,offer.id);
   return transfer={id:offer.id,file:offer.file,running:true,size:offer.size,received:100}
  }
  assert.equal(a.action,"status");return transfer
 };
 handlers.connections=()=>({runtime,accounts:{profiles:[],pending:[],cli:[],tools:{},errors:{}}});
 handlers["runtime-start"]=a=>{
  starts.push(a);return runtime={...runtime,...a,running:true,port:48110+starts.length}
 };
 handlers.catalog=a=>{
  assert.equal(a.port,runtime.port);assert.equal(a.provider,"managed");
  if(++checks===1)throw Error("Loading");
  return [{id:"hex-helper",label:"hex-helper"},{id:"embed",embedding:true}]
 };
 context.confirm=q=>{warnings.push(q);return true};
 let nextTransferCheck;
 context.setTimeout=(fn,delay)=>{
  if(delay===850){assert.equal(++polls,1);queueMicrotask(fn)}
  if(delay===900)nextTransferCheck=fn
 };
 await evaluate("openMarket()");
 await buttonNamed(fields.content,"Find models").click();
 const panel=descendants(fields.content).find(x=>x.className==="ggufCatalog");panel.isConnected=true;
 await new Promise(resolve=>setImmediate(resolve));
 const useLocal=buttonNamed(panel,"Use in place");
 assert.ok(buttonNamed(panel,"Find a complete model"));
 assert.equal(descendants(panel).filter(x=>x.textContent==="Use in place").length,1);
 assert.ok(useLocal);
 assert.equal(starts.length,0);
 await useLocal.click();
 assert.deepEqual(starts,[{kind:"gguf",path:installedFile.path,compute:"auto"}]);
 assert.equal(checks,2);assert.equal(warnings.length,1);
 assert.equal(fields.makeProvider.value,"managed");assert.equal(fields.modelFile.value,installedFile.path);
 assert.equal(fields.port.value,48111);assert.equal(fields.model.value,"hex-helper");
 assert.equal(fields.makeModel.value,"hex-helper");assert.equal(fields.assistantModel.value,"local");
 assert.ok(fields.providerHint.textContent.includes(gguf));
 assert.ok(descendants(panel).some(x=>x.textContent.startsWith("Selected for Assistant and Create")));
 await useLocal.click();assert.equal(starts.length,1);assert.equal(warnings.length,1);
 // Only a successful verification of the explicitly requested file may auto-start it.
 await buttonNamed(panel,"Find online · Hugging Face").click();
 await buttonNamed(panel,"Search & recommend").click();
 await buttonNamed(panel,"Install & use").click();
 assert.equal(starts.length,1);
 transfer={...transfer,running:false,error:"SHA-256 mismatch"};await panel.resume();
 assert.equal(starts.length,1);
 await buttonNamed(panel,"Install & use").click();
 transfer={...transfer,running:false,result:{path:prefix+offer.file}};
 panel.isConnected=false;nextTransferCheck();await new Promise(resolve=>setImmediate(resolve));
 assert.match(fields.toast.textContent,/Selected for Assistant and Create/);
 panel.isConnected=true;
 assert.deepEqual(starts[1],{kind:"gguf",path:prefix+offer.file,compute:"auto",replacePort:48111});
 assert.match(warnings.at(-1),/replace the active/);assert.equal(fields.port.value,48112);
 await panel.resume();assert.equal(starts.length,2);
 // A failed launch leaves no stale loading indicator. The user can retry in place.
 handlers["runtime-start"]=()=>runtime={...runtime,running:false,port:0,error:"Not enough memory"};
 await useLocal.click();
 assert.equal(useLocal.disabled,false);assert.equal(evaluate("loadingGGUF"),false);
 assert.ok(descendants(panel).some(x=>!x.hidden&&x.textContent==="Not enough memory"));
 console.log("UI logic OK");
})().catch(err=>{console.error(err);process.exitCode=1});
