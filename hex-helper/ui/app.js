// SPDX-License-Identifier: AGPL-3.0-only
"use strict";
const $=id=>document.getElementById(id);
const $$=sel=>[...document.querySelectorAll(sel)];
const icons={
 captions:"M3 5h18v14H3ZM6 11h4m3 0h5M6 15h7m3 0h2",
 rewind:"M4 10a8 8 0 1 1 1 7M4 4v6h6M12 8v5l3 2",
 keys:"M2 5h20v14H2ZM6 9h1m4 0h1m4 0h1M6 12h1m4 0h1m4 0h1M8 15h8",
 stack:"M2 7l10-5 10 5-10 5ZM2 12l10 5 10-5M2 17l10 5 10-5",
 plus:"M12 5v14M5 12h14", import:"M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5",
 download:"M12 3v13m-5-5 5 5 5-5M4 16v5h16v-5",
 refresh:"M20 5v6h-6M4 19v-6h6M5 9a8 8 0 0 1 14-2l1 4M4 13l1 4a8 8 0 0 0 14-2",
 search:"M16 16l5 5M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0",
 plug:"M14 4l6 6M16 6l4-4M18 8l4-4M3 11l10 10M5 13l5-5 6 6-5 5M8 16l-6 6",
 pulse:"M2 12h5l3-9 4 18 3-9h5",
 sidebar:"M3 4H21V20H3ZM9 4v16", right:"M9 5l7 7-7 7",
 globe:"M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M3 12h18M12 3c-5 5-5 13 0 18 5-5 5-13 0-18",
 focus:"M8 3H3v5M16 3h5v5M3 16v5h5M21 16v5h-5M8 12h8",
 settings:"M3 4H21V20H3ZM15 4v16",pen:"M4 16 17 3l4 4L8 20l-5 1ZM14 6l4 4",
 wave:"M2 10v4m4-8v12m4-15v18m4-12v6m4-9v12m4-8v4", flag:"M5 21V4q4-3 8 0t7 0v10q-3 3-7 0t-8 0",
 mic:"M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0ZM5 11v1a7 7 0 0 0 14 0v-1M12 19v3",
 pause:"M8 5v14m8-14v14",play:"M6 4v16l13-8Z",stop:"M6 6h12v12H6Z",
 copy:"M9 9h12v12H9ZM15 6V3H3v12h3",down:"M6 8l6 6 6-6M5 19h14",
 lines:"M4 5h16M4 10h10M4 15h7m-7 5h6M15 14v4m3-7v10m3-7v4",
 file:"M5 3h9l5 5v13H5ZM14 3v6h5M8 13h8m-8 4h6",
 open:"M14 3h7v7M21 3 10 14M10 5H4v15h15v-6",
 sliders:"M3 6h4m4 0h10M3 18h10m4 0h4M7 3v6h4V3ZM13 15v6h4v-6Z",
 spark:"M10 3c0 6 3 9 8 9-5 0-8 3-8 9 0-6-3-9-8-9 5 0 8-3 8-9ZM19 2v6m-3-3h6",
 folder:"M3 5h7l2 3h9v12H3ZM3 10h18",
 shield:"M12 2c3 2 6 3 8 3v7q0 6-8 10-8-4-8-10V5q4-1 8-3ZM8 12l3 3 5-6",
 trash:"M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7",
 x:"M6 6l12 12M6 18 18 6"
};
const icon=k=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+icons[k]+'"/></svg>';
$$("[data-icon]").forEach(el=>el.innerHTML=icon(el.dataset.icon));
const el=(tag,txt,cls)=>{const a=document.createElement(tag);if(txt!=null)a.textContent=txt;if(cls)a.className=cls;return a};
const set=(id,txt)=>{if($(id).textContent!==txt)$(id).textContent=txt};
const val=id=>$(id).value;
const active=()=>["recording","paused","starting","finishing","pausing","importing"].includes(job.state);
const ongoing=()=>active()&&view===job.id;
const tr=(a,b)=>language==="tr"?b:a;
const any=s=>s.split("|")[language==="tr"?1:0];
const clock=ms=>[3600,60,1].map((n,i)=>String(Math.floor((ms||0)/1000/n)%(i?60:10000)).padStart(2,"0")).join(":");
let language="en",cfg={},audio={},setup={},job={state:"idle"},view=null,session=null,rows=[],seq=0,
    marking=false,following=true,format="txt",sessionList=[],page=0,busy=false,historyRequest=0,
    connected=false,sending=false,report="",level=0,peaks=[],edit=0;
const token=globalThis.HexRemote||globalThis.HexControl?null:location.hash.slice(1)||sessionStorage.getItem("access");
if(token){sessionStorage.setItem("access",token);window.history.replaceState(null,"","/")}
const auth={"Content-Type":"application/json","Authorization":"Bearer "+token};
// AppKit provides these operations only to the local, top-level desktop page.
function macBridge(){
 if(globalThis.HexRemote||globalThis.HexControl)return null;
 return globalThis.webkit?.messageHandlers?.hexDesktop
}
let macWarn=false;
async function api(name,data={},signal){
 if(globalThis.HexRemote)return HexRemote.api(name,data,signal);
 if(globalThis.HexControl)return HexControl.api(name,data,signal);
 const mac=macBridge();
 if(mac&&name==="choose")return mac.postMessage({action:"choose",kind:data.kind,path:data.path||""});
 if(mac&&((name==="start"&&!data.file&&data.settings?.input!=="system")||name==="meeting-start")){
  const allowed=await mac.postMessage({action:"microphone"});
  if(!allowed)throw Error(tr("Allow Hex Helper in System Settings → Privacy & Security → Microphone, then retry.","Sistem Ayarları → Gizlilik ve Güvenlik → Mikrofon bölümünden Hex Helper’a izin verip yeniden dene."))
 }
 const r=await fetch("/api/"+name,{method:"POST",headers:auth,body:JSON.stringify(data),signal});
 const value=await r.json();if(!r.ok)throw Error(value.error||"Connection error");
 if(mac&&name==="shutdown")await mac.postMessage({action:"close"});
 return value
}
async function windowConnection(){
 while(true){
  try{
   const r=await fetch("/api/window",{method:"POST",headers:auth,body:"{}"});
   if(!r.ok)break;
   const body=r.body.getReader();
   while(!(await body.read()).done){}
  }catch{}
  await new Promise(resolve=>setTimeout(resolve,1500))
 }
}
let toastTimer;
function notify(msg,error=false){
 const t=$("toast");t.hidden=false;t.textContent=msg;t.className=error?"error":"";
 if($("modal").open)$("modal").append(t);else if($("creator").open)$("creator").append(t);else document.body.append(t);
 clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.hidden=true,error?6500:3500)
}
function failure(e){notify(e.message||String(e),true)}
function action(id,fn){
 $(id).onclick=async()=>{try{await fn()}catch(e){failure(e)}}
}
$("modal").addEventListener("close",()=>document.body.append($("toast")));
const closeDialog=()=>$("modal").close();
function dialog(title){
 set("modalTitle",title);$("content").replaceChildren();
 if(!$("modal").open)$("modal").showModal();
 return $("content")
}
function button(parent,label,fn,cls="outline"){
 const btn=el("button",label,cls);
 btn.onclick=async()=>{try{await fn()}catch(e){failure(e)}};
 parent.append(btn);return btn
}
function field(parent,title,value,options){
 const l=el("label",title), node=el(options?"select":"input");
 if(options)for(const [v,name] of options)node.add(new Option(name,v));
 node.value=value;l.append(node);parent.append(l);return node
}
function translate(){
 document.documentElement.lang=language;
 $$("[data-tr]").forEach(n=>{n.dataset.en??=n.textContent;n.textContent=tr(n.dataset.en,n.dataset.tr)});
 $$("[data-ph]").forEach(n=>{n.placeholder=any(n.dataset.ph);n.setAttribute("aria-label",n.placeholder)});
 $$("[data-tip]").forEach(n=>{n.title=any(n.dataset.tip);n.setAttribute("aria-label",n.title)});
 if(globalThis.HexRemote||globalThis.HexControl&&!HexControl.ready)return;
 if(globalThis.HexControl)HexControl.label();
 $("lang").querySelector("span").textContent=language.toUpperCase();
 populateSpeechLanguages();updateInputs();paintDevices();paintOutputDrive();formatUI();renderHistory();renderRows();render();modelTarget()
}
function populateSpeechLanguages(){
 const node=$("language"),selected=node.value||cfg.language||"";
 node.replaceChildren(new Option(tr("Use Hex setting","Hex ayarı"),""),...languageChoices().map(([id,label])=>new Option(label,id)));
 if(selected&&!["",...speechCodes,"auto"].includes(selected))node.add(new Option(selected,selected));
 node.value=selected
}
function updateInputs(){
 for(const [id,list,preferred] of [["device",audio.devices||[],audio.default],["monitor",audio.monitors||[],audio.monitor]]){
  const node=$(id),selected=node.options.length?node.value:cfg[id]||"",linked=list.find(d=>d.id===preferred);
  const title=linked?tr("Default · ","Varsayılan · ")+linked.name:tr("System default","Sistem varsayılanı");
  node.replaceChildren(new Option(title,""));
  for(const d of list)node.add(new Option(d.name,d.id));
  if(selected&&!list.some(d=>d.id===selected))node.add(new Option(tr("Unavailable","Kullanılamıyor"),selected));
  node.value=selected;node.title=selected||preferred||""
 }
}
function preferences(){
 return {folder:val("folder").trim(),fmt:format,timestamps:$("timestamps").checked,
         input:val("captureSource")||"mic",speech:val("speechEngine")||"hex",compute:val("compute")||"auto",appleEncoder:val("appleEncoder")||"auto",performance:val("performance")||"auto",mediaModel:val("mediaModel"),chunk:Number(val("chunk")),delay:Number(val("captionDelay")),
         device:val("device"),monitor:val("monitor"),mode:val("mode"),language:val("language"),stt:val("stt").trim(),
         model:val("model").trim(),port:Number(val("port")),ui:language,liveLanguage:val("liveLang")||"en",documentLanguage:val("makeLang")||"en"}
}
let saveQueue=Promise.resolve();
function persist(){
 const settings=preferences();
 saveQueue=saveQueue.catch(()=>{}).then(async()=>{cfg=await api("preferences",{settings})});
 return saveQueue
}
function formatUI(){
 $$("#formats button").forEach(b=>b.classList.toggle("on",b.dataset.fmt===format));
 $("timestamps").disabled=format==="srt";
 set("formatTip",format==="srt"?tr("Timed subtitle cues. Bookmarks stay in history.","Zamanlı altyazı. İşaretler geçmişte kalır."):
      format==="md"?tr("Markdown with a heading and highlighted bookmarks.","Başlık ve işaretlerle Markdown."):
      tr("UTF-8 plain text.","UTF-8 düz metin."))
}
function stateLabel(state){
 const strings={idle:"Ready|Hazır",starting:"Starting|Başlıyor",recording:"Recording|Kaydediliyor",
  paused:"Paused|Duraklatıldı",pausing:"Pausing|Duraklatılıyor",finishing:"Saving|Kaydediliyor",
  done:"Saved|Kaydedildi",error:"Check session|Oturumu kontrol et",interrupted:"Interrupted|Kesildi",
  importing:"Transcribing|Çevriliyor"};
 return any(strings[state]||strings.idle)
}
function labelDate(ms){
 return new Date(ms).toLocaleString(language==="tr"?"tr-TR":"en-GB",
    {month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"})
}
function renderHistory(){
 const box=$("history");box.replaceChildren();
 if(!sessionList.length)box.append(el("p",val("query")?tr("No matches","Sonuç yok"):tr("Your recordings will appear here.","Kayıtların burada görünecek.")));
 for(const s of sessionList){
  const btn=button(box,"",()=>openSession(s.id),s.id===view?"on":"");
  btn.title=s.title;btn.append(el("strong",s.title));
  let when=el("small",labelDate(s.created)+" · "+(s.state==="active"?tr("Live","Canlı"):clock(s.duration)));
  if(s.shared){const symbol=el("i");symbol.innerHTML=icon("plug");when.append(symbol)}
  btn.append(when)
 }
 if(page)button(box,tr("Previous","Önceki"),()=>loadHistory(page-1));
 if(sessionList.length===100)button(box,tr("Next","Sonraki"),()=>loadHistory(page+1))
}
async function loadHistory(p=page){
 const req=++historyRequest;
 const items=await api("list",{query:val("query"),offset:p*100});
 if(req===historyRequest){page=p;sessionList=items;renderHistory()}
}
function resetSession(){
 studioReset();
 rows=[];seq=0;session=null;marking=false;following=true;edit++;
 $("response").hidden=true;report="";set("result","");$("question").value="";
 $("search").value="";$("findBar").hidden=true;$("find").setAttribute("aria-expanded","false");
 $("filter").classList.remove("on");$("follow").classList.add("on");
 $("rail").scrollTop=0;document.body.classList.remove("showRail","showPanel");
 $("sheet").scrollTop=0;tab(false);renderRows()
}
async function openSession(id){
 view=id;resetSession();captionDraw();
 if(!id){$("title").value="";render();renderHistory();return}
 await readPage();render();renderHistory()
}
async function newSession(){
 if(active())return openSession(job.id);
 await openSession(null);$("title").focus()
}
async function readPage(){
 const id=view, version=edit;
 if(!id)return;
 let more=true;
 while(more){
  const data=await api("read",{id,after:seq});
  if(view!==id||edit!==version)return;
  session=data.session;
  if($("title").value!==session.title)$("title").value=session.title;
  const fresh=data.rows.filter(row=>row.seq>seq);
  if(fresh.length){
   rows.push(...fresh);seq=fresh[fresh.length-1].seq;
   renderRows(fresh)
  }
  more=data.more
 }
}
const fold=text=>text.toLowerCase().replaceAll("i\u0307","i");
const visibleRows=()=>rows.filter(r=>(!marking||r.kind==="mark")&&fold(r.text).includes(fold(val("search"))));
let matchIndex=0,displayWords=0;
function moveMatch(step=0,scroll=true){
 const body=$("rows"),total=val("search")?body.childElementCount:0;
 body.children[matchIndex]?.classList.remove("currentMatch");
 matchIndex=total?(matchIndex+step+total)%total:0;
 set("matchPosition",val("search")?(total?matchIndex+1:0)+" / "+total:"");
 $("prevMatch").disabled=$("nextMatch").disabled=total<2;
 if(total){
  const node=body.children[matchIndex];
  node.classList.add("currentMatch");
  if(scroll)node.scrollIntoView({block:"center"})
 }
}
function findTranscript(open){
 $("findBar").hidden=!open;$("find").setAttribute("aria-expanded",String(open));
 if(open){$("search").focus();$("search").select?.();return}
 $("search").value="";renderRows();render();$("find").focus()
}
function scrollDown(){if(following&&!val("search"))$("sheet").scrollTop=$("sheet").scrollHeight}
function renderRows(fresh){
 const body=$("rows"),q=fold(val("search"));
 if(!fresh){body.replaceChildren();matchIndex=0;displayWords=0}
 for(const r of fresh||rows){
  if(marking&&r.kind!=="mark"||!fold(r.text).includes(q))continue;
  if(r.kind==="speech")displayWords+=r.text.match(/\S+/g)?.length||0;
  const node=el("div",null,"row "+r.kind);node.dataset.seq=r.seq;
  if(session?.source!=="file")node.append(el("time",clock(r.start)));
  node.append(el("span",(r.kind==="mark"?"★  ":"")+r.text));
  body.append(node)
 }
 set("count",displayWords.toLocaleString()+" "+tr(displayWords===1?"word":"words","kelime"));
 moveMatch(0,!fresh);
 $("filter").setAttribute("aria-pressed",String(marking));
 $("copy").setAttribute("aria-label",q||marking?tr("Copy matching lines","Eşleşen satırları kopyala"):tr("Copy transcript","Metni kopyala"));
 $("copy").disabled=!body.childElementCount;
 scrollDown()
}
// Keep the user's ordinary destination in preferences even while the drive is selected.
function outputStorage(){return globalThis.HexRemote||globalThis.HexControl?null:setup.outputStorage}
function outputFolder(){return globalThis.HexRemote?"":outputStorage()?.path||val("folder").trim()}
function parentFolder(path){
 const split=Math.max(path.lastIndexOf("/"),path.lastIndexOf("\\"));
 return path.slice(0,split===0||path[split-1]===":"?split+1:split)
}
function folderOfSession(){return session?.path?parentFolder(session.path):outputFolder()}
function exportFolder(){
 const storage=outputStorage();
 return storage?.path||storage?.configured?outputFolder():folderOfSession()
}
function paintOutputDrive(){
 const button=$("outputDrive"),status=$("outputDriveStatus"),storage=outputStorage();
 button.hidden=!!(globalThis.HexControl||globalThis.HexRemote);
 $("defaultDestination").hidden=!!storage?.path;
 status.hidden=!storage?.path;
 button.textContent=storage?.path?tr("Change output folder","Çıktı klasörünü değiştir"):tr("External output folder","Harici çıktı klasörü");
 if(storage?.path){
  const warning=outputStorageWarning(storage);
  status.classList.toggle("unavailable",!!warning);
  status.textContent=[storage.path,warning].filter(Boolean).join(" · ")
 }
}
function updateOutputStorage(state){
 if(outputStorage()?.path!==state.path){
  // A retained draft should use the new destination on its next save.
  delete maker.folder;
  if(maker.saveForm)delete maker.saveForm.folder
 }
 setup.outputStorage=state;
 paintOutputDrive();render()
}
function renderMeta(){
 if(!session)return;
 const m=$("meta");
 const entries=[
  [tr("Created","Oluşturuldu"),labelDate(session.created)],
  [tr("Source","Kaynak"),session.source==="file"?tr("Imported file","İçe aktarılan dosya"):tr("Microphone","Mikrofon")],
  [tr("Engine","Motor"),session.backend||"Hex CLI"],
  [tr("File","Dosya"),session.path]
 ];
 if(m.dataset.entries!==JSON.stringify(entries)){
  m.dataset.entries=JSON.stringify(entries);m.replaceChildren();
  entries.forEach(([key,value])=>{const p=el("p",key);p.append(el("b",value));m.append(p)})
 }
 $("share").checked=Boolean(session.shared);
 $("forget").hidden=$("again").hidden=ongoing()
}
function render(){
 const mac=macBridge();
 if(mac){
  const warn=!!(active()&&job.owner==="ui"||job.meetingActive||maker.busy||maker.draft);
  if(warn!==macWarn){
   macWarn=warn;
   mac.postMessage({action:"warn",active:warn}).catch(()=>{})
  }
 }
 const live=ongoing(),selected=Boolean(view),historyView=selected&&!live;
 const state=view&&view===job.id?job.state:session?.state||"idle";
 $("lamp").classList.toggle("off",!connected);
 if(typeof job.lanRunning==="boolean")showLanIndicator(job.lanRunning);
 const pending=job.controlState==="pending";
 $("controlNotice").hidden=!!globalThis.HexControl||!pending&&job.controlState!=="connected";
 if(!$("controlNotice").hidden)set("controlNotice",pending?tr("Pair device","Cihaz onayı"):tr("Remote access","Uzak erişim"));
 $("liveLink").hidden=!active()||live;
 $("title").disabled=selected;
 $("setup").hidden=selected;$("detail").hidden=!selected;
 $("stage").textContent=live?tr("Live session","Canlı oturum"):selected?tr("History","Geçmiş"):tr("New session","Yeni oturum");
 set("state",!selected&&audio.error?tr("Check input","Girişi kontrol et"):stateLabel(state));$("state").classList.toggle("hot",state==="recording");
 set("timer",session?.source==="file"?"– – : – –":clock(live?job.elapsed:session?.duration));
 set("modeInfo",live?((job.lag>1?job.lag+" s · ":"")+(job.backend||"Hex")):
   selected?session?.backend||"Hex CLI":val("speechEngine")==="media"?"Whisper · "+val("compute").toUpperCase():(val("mode")==="clips"||val("language")||val("stt")?"Hex CLI":"Hex · "+tr("Local","Yerel")));
 $("record").disabled=busy||!connected||(live&&["finishing","pausing"].includes(state));
 $("record").classList.toggle("stop",live);
 const recLabel=live?(state==="importing"?tr("Cancel","İptal"):tr("Stop & save","Bitir ve kaydet")):
    historyView?(active()?tr("Return to live","Canlıya dön"):tr("New session","Yeni oturum")):tr("Start recording","Kaydı başlat");
 $("record").title=recLabel;$("record").setAttribute("aria-label",recLabel);
 if($("record").dataset.label!==recLabel){
  const sym=el("i");sym.innerHTML=icon(live?"stop":historyView?"plus":"mic");
  $("record").replaceChildren(sym,el("span",recLabel));$("record").dataset.label=recLabel
 }
 $("pause").hidden=$("bookmark").hidden=!live||!["recording","paused"].includes(state);
 const paused=state==="paused";
 $("pause").title=paused?tr("Resume","Sürdür"):tr("Pause","Duraklat");
 $("pause").setAttribute("aria-label",$("pause").title);
 if($("pause").dataset.state!==state){
  $("pause").innerHTML=icon(paused?"play":"pause");$("pause").dataset.state=state
 }
 $("import").disabled=active()||busy;
 $("export").disabled=!rows.length;
 const draft=live&&!marking&&!val("search")?job.draft||"":"";
 if($("draft").textContent!==draft){set("draft",draft);scrollDown()}
 const filtered=marking||val("search");
 $("empty").hidden=Boolean($("rows").childElementCount||draft);
 set("emptyTitle",filtered?tr("No matching lines","Eşleşen satır yok"):live?stateLabel(state):
    selected?tr("No text yet","Henüz metin yok"):tr("Ready when you are","Hazır olduğunda başla"));
 set("emptyBody",filtered?tr("Try another filter.","Filtreyi değiştir."):live?
    state==="importing"?tr("Hex is processing the file.","Hex dosyayı işliyor."):
    paused?tr("The microphone is off.","Mikrofon kapalı."):
    job.partial?tr("Waiting for audio…","Ses bekleniyor…"):
      tr("Text appears as speech segments finish.","Konuşma parçaları tamamlandıkça metin görünür."):
    selected?"":tr("Start recording or transcribe a file to see text here.","Metni burada görmek için kayıt başlat veya bir dosya seç."));
 const error=!connected?tr("Connection lost. Reopen Hex Helper.","Bağlantı kesildi. Hex Helper'ı tekrar aç."):
    session?.error||(!selected?(audio.error||(val("speechEngine")!=="media"&&!audio.cli&&!audio.api?tr("Open Hex and load a speech model.","Hex'i aç ve bir konuşma modeli yükle."):"")):"");
 $("fixInputs").hidden=!connected||selected||!audio.error;
 const noInput=mac||setup.gpu?.platform==="macos"
   ?tr("Check the selected audio device and Microphone access in System Settings → Privacy & Security. You can still transcribe files.","Ses aygıtını ve Sistem Ayarları → Gizlilik ve Güvenlik → Mikrofon iznini kontrol et. Dosyadan deşifre kullanılabilir.")
   :setup.gpu?.platform==="windows"
    ?tr("Check the input and output devices in Windows Sound settings. Allow desktop apps to access the microphone in Privacy settings.", "Windows Ses ayarlarından giriş ve çıkış aygıtlarını kontrol et. Gizlilik ayarlarından masaüstü uygulamalarının mikrofona erişmesine izin ver.")
   :tr(error,"Ses girişi bulunamadı. PipeWire ve ses aygıtlarını kontrol et. Dosyadan deşifre kullanılabilir.");
 $("issue").hidden=!error;set("issue",error===audio.error&&error?noInput:error);
 const path=session?.path||outputFolder()+"  /  "+format.toUpperCase();
 set("path",path);$("path").title=path;
 $("run").disabled=sending||!rows.length;
 $("new").disabled=active()&&live;
 renderMeta();studioRender();
 const caption=live?stateLabel(state)+" · "+clock(job.elapsed):"Hex Helper";
 if(document.title!==caption+" · Jarvis")document.title=caption+" · Jarvis"
}
async function poll(){
 try{
  const prev=job;
  const snapshot=await api("status");connected=true;
  if(prev!==job){setTimeout(poll,150);return}
  job=snapshot;
  const change=prev.id!==job.id||prev.state!==job.state;
  if(active()&&!view&&!busy)await openSession(job.id);
  if(view&&view===job.id&&(change||active()||session?.state==="active"))await readPage();
  if(change)await loadHistory();
  if(job.state==="recording"){
   level=job.level||0;peaks.push(level);
   if(peaks.length>250)peaks.shift()
  }else level=0;
  liveTick();captionTick();render()
 }catch(e){connected=false;stopLive();if(floating)stopCaptionWork(floating);render()}
 setTimeout(poll,active()&&(!document.hidden||hasCaptions())?280:1300)
}
async function start(file=""){
 if(active()||busy)return;
 if(!file&&["mix","system"].includes(val("captureSource"))&&!confirm(tr("Record all apps on the selected audio output?","Seçili çıkıştaki tüm uygulamaların sesleri kaydedilsin mi?")))return;
 busy=true;render();
 try{
  await persist();
  const settings={...preferences(),folder:outputFolder(),title:val("title").trim()};
  if(file&&settings.fmt==="srt")settings.fmt="txt";
  if(file&&view)settings.title="";
  job=await api("start",{ui:true,file,settings,buffer:file?0:Number(val("buffer"))||0});
  $("buffer").value="0";
  peaks=[];await openSession(job.id);await loadHistory(0)
 }finally{busy=false;render()}
}
async function control(op,args={}){
 if(op==="stop"&&floating)stopCaptionWork(floating);
 job=await api(op,args);if(view===job.id)await readPage();render();if(!active())await loadHistory()
}
async function choose(kind,initial,done,keepOpen=false){
 const v=await api("choose",{kind,path:initial});
 if(!v.fallback){if(v.path)await done(v.path);return}
 const list=async path=>{
  const dir=await api("browse",{kind,path});
  const box=dialog(kind!=="directory"?tr("Choose a file","Dosya seç"):tr("Choose a folder","Klasör seç"));
  if(v.drives?.length&&!globalThis.HexControl&&!globalThis.HexRemote){
   const drive=field(box,tr("Drive","Sürücü"),"",[["",tr("Choose drive…","Sürücü seç…")],...v.drives.map(d=>[d,d])]);
   drive.onchange=async()=>{
    const root=drive.value;
    drive.value="";
    if(root)await list(root).catch(failure)
   }
  }
  const text=field(box,tr("Location","Konum"),dir.path);
  text.onkeydown=e=>{if(e.key==="Enter")list(text.value).catch(failure)};
  button(box,tr("Home","Ev dizini"),()=>list(dir.home),"");
  button(box,tr("Parent folder","Üst klasör"),()=>list(dir.parent),"");
  button(box,tr("Go","Git"),()=>list(text.value),"");
  const files=el("div",null,"files");box.append(files);
  for(const entry of dir.items){
   const b=button(files,entry.name,async()=>{
    if(entry.dir)await list(entry.path);
    else{if(!keepOpen)closeDialog();await done(entry.path)}
   },"");
   const sym=el("i");sym.innerHTML=icon(entry.dir?"folder":"file");b.prepend(sym)
  }
  if(kind==="directory")button(box,tr("Use this folder","Klasörü kullan"),async()=>{if(!keepOpen)closeDialog();await done(dir.path)},"primary")
 };
 await list(v.path)
}
function exportDialog(isReport=false,preset="",saved={}){
 const id=view,original=session,body=dialog(isReport?tr("Save response","Yanıtı kaydet"):tr("Export a copy","Kopya aktar"));
 const title=field(body,tr("File name","Dosya adı"),saved.title||original.title+(isReport?tr(" notes"," notları"):""));
 const folder=field(body,tr("Folder","Klasör"),preset||exportFolder());
 button(body,tr("Browse folders","Klasörlere göz at"),()=>choose("directory",folder.value,p=>exportDialog(isReport,p,{title:title.value,fmt:formatField?.value,stamps:stamps?.value})),"");
 const options=[["txt","TXT"],["md","Markdown"],["json","JSON"]];
 if(original.source==="mic")options.push(["srt","SRT"]);
 const formatField=isReport?null:field(body,tr("Format","Biçim"),saved.fmt||"txt",options);
 const stamps=isReport?null:field(body,tr("Timestamps · TXT / MD","Zaman damgası · TXT / MD"),saved.stamps||"yes",
   [["yes",tr("Include","Ekle")],["no",tr("Hide","Gizle")]]);
 body.append(el("p",tr("Existing files are kept. Copies get a new name.","Var olan dosyalar korunur. Kopyalara yeni ad verilir.")));
 button(body,tr("Save copy","Kopyayı kaydet"),async()=>{
  const result=await api("export",{id,folder:folder.value,title:title.value,fmt:isReport?"md":formatField.value,
    timestamps:stamps?.value==="yes",report:isReport?report:null});
  closeDialog();notify(result.path)
 },"primary")
}
async function clipboard(text){
 try{await navigator.clipboard.writeText(text);notify(tr("Copied","Kopyalandı"))}
 catch{const box=dialog(tr("Select and copy","Seç ve kopyala"));box.append(el("pre",text))}
}
function tab(ai){
 $("settingsTab").classList.toggle("on",!ai);$("aiTab").classList.toggle("on",ai);
 $("assistant").hidden=!ai;$("settings").hidden=ai
}
function modelTarget(){
 const selected=workspaceCloudModels.find(x=>"cloud:"+x.id===val("assistantModel"));
 const dest=selected?selected.label:"127.0.0.1:"+val("port");
 set("target",tr("Send selected text to "+dest+". Check whether the provider forwards data.",
       "Seçilen metin "+dest+" adresine gönderilir. Sunucunun veriyi dışarı aktarıp aktarmadığını kontrol et."))
}
function connections(initial="lan",folder=outputFolder()||setup.home){
 const box=dialog(tr("Connections","Bağlantılar")),wrap=el("div",null,"connectionDesk");
 const tabs=el("div",null,"formats"),network=el("section"),agent=el("section");
 wrap.append(tabs,network,agent);box.append(wrap);
 const lanTab=button(tabs,tr("Local network","Yerel ağ"),()=>show("lan"),"");
 const aiTab=button(tabs,"OpenCode & MCP",()=>show("ai"),"");
 function show(name){
  const lan=name==="lan";
  network.hidden=!lan;agent.hidden=lan;
  if(!lan)for(const d of network.querySelectorAll("details"))d.open=false;
  for(const [tab,on] of [[lanTab,lan],[aiTab,!lan]]){
   tab.classList.toggle("on",on);tab.setAttribute("aria-pressed",String(on))
  }
  box.scrollTop=0;
  if(lan&&!network.childElementCount)lanPanel(network);
  if(!lan&&!agent.childElementCount)guidePanel(agent,folder)
 }
 $("modal").addEventListener("close",()=>wrap.remove(),{once:true});
 show(initial)
}
function guidePanel(panel,initial){
 panel.append(el("h2",tr("AI setup guide","AI kurulum rehberi")),el("p",tr(
  "Give this Markdown file to OpenCode or another MCP client on this computer. It includes local paths, connection settings, tools and verification steps. Review the paths before sharing.",
  "Markdown dosyasını bu bilgisayardaki OpenCode’a veya başka bir MCP istemcisine ver. Dosya yerel yolları, bağlantı ayarlarını, araçları ve doğrulama adımlarını içerir. Paylaşmadan önce yolları kontrol et.")));
 const folder=field(panel,tr("Save to","Kayıt klasörü"),initial);
 const actions=el("div",null,"connectionActions");panel.append(actions);
 button(actions,tr("Choose folder","Klasör seç"),()=>choose("directory",folder.value,path=>{
  if(panel.isConnected)folder.value=path;
  else connections("ai",path)
 }));
 const save=button(actions,tr("Save guide · MD","Rehberi kaydet · MD"),async()=>{
  if(!folder.value.trim())throw Error(tr("Choose a folder.","Bir klasör seç."));
  save.disabled=true;
  try{
   const result=await api("ai-guide",{folder:folder.value.trim()});
   receipt.textContent=tr("Saved · ","Kaydedildi · ")+result.path;
   if(!panel.isConnected)notify(result.path)
  }finally{save.disabled=false}
 },"primary");
 const receipt=el("p",null,"guideSaved");receipt.setAttribute("role","status");panel.append(receipt);
 const preview=el("details"),doc=el("pre");
 preview.append(el("summary",tr("Preview guide","Rehberi önizle")));
 const copy=button(preview,tr("Copy Markdown","Markdown’ı kopyala"),()=>clipboard(doc.textContent));
 preview.append(doc);panel.append(preview,el("hr"),el("h2",tr("Manual setup","Elle kurulum")));
 const select=field(panel,tr("Client","İstemci"),"2",[["2","OpenCode v2"],["1","OpenCode v1"],["0","MCP · stdio"]]);
 const pre=el("pre");panel.append(pre);
 const configButton=button(panel,tr("Copy configuration","Ayarı kopyala"),()=>clipboard(pre.textContent));
 panel.append(el("p",tr("Merge the settings and restart the client. To grant transcript access, open a session and turn on Share with MCP. Only shared sessions are readable.",
  "Ayarları mevcut yapılandırmayla birleştirip istemciyi yeniden başlat. Bir oturumu okuyabilmesi için oturumu aç ve MCP ile paylaş seçeneğini etkinleştir. Yalnızca paylaştığın oturumlar okunabilir.")));
 let generic;
 select.onchange=()=>{
  const config=select.value==="0"?generic:select.value==="1"?setup.opencode1:setup.opencode2;
  configButton.disabled=!config;
  pre.textContent=config?JSON.stringify(config,null,2):tr("Waiting for configuration…","Ayarlar bekleniyor…")
 };
 select.onchange();copy.disabled=true;doc.textContent=tr("Preparing guide…","Rehber hazırlanıyor…");
 api("ai-guide").then(result=>{
  if(!panel.isConnected)return;
  generic=result.config;select.onchange();doc.textContent=result.text;copy.disabled=false
 }).catch(e=>{doc.textContent=e.message;if(panel.isConnected)failure(e)})
}
function showLanIndicator(on){
 const button=$("integration");
 button.classList.toggle("lanRunning",on);
 button.title=on?tr("Local network server is on","Yerel ağ sunucusu açık"):""
}
function lanPanel(panel){
 if(globalThis.HexControl){
  panel.append(el("h2",tr("Full control","Tam kontrol")),el("p",location.host),
   el("p",tr("Recordings and local paths belong to the computer. Manage the server and approvals there.","Kayıtlar ve yerel dosya yolları bilgisayara ait. Sunucuyu ve onayları bilgisayardan yönet.")));
  button(panel,tr("Disconnect","Bağlantıyı kes"),HexControl.leave,"outline full");return
 }
 const head=el("div",null,"connectionHead"),status=el("span"),controls=el("section");
 status.setAttribute("role","status");
 head.append(el("h2",tr("Web server","Web sunucusu")),status);
 const refresh=button(head,tr("Refresh","Yenile"),()=>load(),"");
 panel.append(head,el("p",tr(
  "Connect over Wi-Fi or Tailscale. Studio only keeps recordings, files and accounts private. Full control requires approval on this computer.",
  "Wi-Fi veya Tailscale üzerinden bağlan. Sadece stüdyo modunda kayıtlar, dosyalar ve hesaplar gizli kalır. Tam kontrol için bu bilgisayardan onay gerekir.")),controls);
 const notice=el("p",tr(
  "HTTP is unencrypted. Anyone with the private link and network access can submit jobs. Never forward the port to the internet.",
  "HTTP şifresizdir. Özel bağlantıya ve ağa erişebilen herkes iş gönderebilir. Portu internete yönlendirme."),"connectionWarning");
 panel.append(notice);
 const studioNotice=notice.textContent,controlNotice=tr(
  "Full control can record this computer’s audio, read or delete history, use accounts and models, access files, install models and change settings. Only approve your own device. HTTPS uses a temporary certificate unless configured. Never forward the port.",
  "Tam kontrol bu bilgisayarda ses kaydedebilir, geçmişi okuyup silebilir, hesapları ve modelleri kullanabilir, dosyalara erişebilir, model kurabilir ve ayarları değiştirebilir. Yalnız kendi cihazını onayla. Özel sertifika yoksa HTTPS geçici sertifika kullanır. Portu internete yönlendirme.");
 let pending=false,watch=0;
 function monitor(current){
  clearTimeout(watch);
  if(!current.control||current.control.state==="expired")return;
  watch=setTimeout(async()=>{
   if(!panel.isConnected||pending)return;
   try{
    const next=await api("lan-status");
    if(next.control?.state!==current.control.state||next.control?.code!==current.control.code){await load();return}
   }catch{}
   if(panel.isConnected&&!pending)monitor(current)
  },1800)
 }
 async function load(op="lan-status",args={}){
  if(pending)return;
  clearTimeout(watch);pending=refresh.disabled=true;controls.inert=true;
  status.textContent=tr("Checking…","Kontrol ediliyor…");
  try{
   const state=await api(op,args);
   showLanIndicator(state.running);
   if(!panel.isConnected)return;
   status.classList.toggle("lanOn",state.running);
   status.textContent=state.running?(state.busy?tr("Busy","Meşgul"):tr("On","Açık")):tr("Off","Kapalı");
   controls.replaceChildren();
   notice.textContent=state.control?controlNotice:studioNotice;
   if(state.running){running(state);monitor(state)}else setupLan(state)
  }catch(e){
   status.textContent=tr("Check server","Sunucuyu kontrol et");
   if(panel.isConnected)failure(e)
  }finally{pending=refresh.disabled=false;controls.inert=false}
 }
 function networkName(ip){
  const [a,b]=ip.split(".").map(Number);
  return a===127?tr("This computer only","Yalnız bu bilgisayar"):a===100&&b>=64&&b<=127?"Tailscale / CGNAT":tr("Local network","Yerel ağ")
 }
 function running(state){
  const control=state.control;
  if(control){
   const info=el("section",null,"controlInfo");
   controls.append(info);
   info.append(el("strong",tr("Full control · HTTPS","Tam kontrol · HTTPS")));
   if(control.state==="pending"){
    info.append(el("p",tr("Check the code on your phone before approving ","Onaylamadan önce telefonundaki kodla karşılaştır · ")+control.peer),el("code",control.code));
    button(info,tr("Approve device","Cihazı onayla"),()=>load("lan-approve",{code:control.code}),"primary full")
   }else if(control.state==="connected"){
    info.append(el("p",tr("Approved device · ","Onaylanmış cihaz · ")+control.peer));
   }else if(control.state==="expired"){
    info.append(el("p",tr("Access ended. Stop and restart for a new invitation.","Erişim sona erdi. Yeni davet için durdurup yeniden başlat.")))
   }else{
    info.append(el("p",tr("Scan within 10 minutes. Compare the certificate fingerprint on your phone if a warning appears. Approve only the matching code below.",
      "10 dakika içinde okut. Sertifika uyarısı çıkarsa telefondaki parmak izini karşılaştır. Yalnız eşleşen kodu onayla.")))
   }
   info.append(el("small","SHA-256"),el("pre",control.fingerprint));
   if(control.state!=="inviting"){
    button(controls,tr("Stop server and revoke access","Sunucuyu durdur ve erişimi iptal et"),()=>load("lan-stop"),"outline lanStop full");return
   }
  }else controls.append(el("p",state.model?tr("Host model · ","Sunucu modeli · ")+state.model:tr("Processing · Extract text without AI","İşlem · Yapay zekâ olmadan metin seçkisi")));
  for(const link of state.links||[state]){
   const card=el("section",null,"lanEndpoint"),actions=el("div",null,"connectionActions"),reveal=el("details"),secret=el("pre"),qr=el("div");
   controls.append(card);
   const elapsed=n=>n<60?tr("under a minute ago","bir dakikadan kısa süre önce"):Math.floor(n/60)+tr(" min ago"," dk önce");
   card.append(el("strong",networkName(link.address)),el("pre",(control?"https://":"http://")+link.address+":"+state.port),
    el("small",link.authorized!=null?tr("Last verified request · ","Son doğrulanan istek · ")+elapsed(link.authorized):
     link.opened!=null?tr("Page reached. Waiting for the private link.","Sayfa açıldı. Özel bağlantı bekleniyor."):
     tr("Listening · No page requests yet","Dinleniyor · Henüz sayfa isteği yok")),actions,reveal);
   reveal.append(el("summary",tr("Show private link and QR","Özel bağlantıyı ve QR kodunu göster")),qr,secret);
   reveal.ontoggle=()=>{
    secret.textContent=reveal.open?link.url:"";qr.replaceChildren();
    if(reveal.open)qr.append(privateLinkCode(link.url))
   };
   button(actions,tr("Copy private link","Özel bağlantıyı kopyala"),async()=>{
    try{await navigator.clipboard.writeText(link.url);notify(tr("Private link copied","Özel bağlantı kopyalandı"))}
    catch{reveal.open=true;notify(tr("Select and copy the link.","Bağlantıyı seçip kopyala."))}
   },"primary");
  }
  controls.append(el("p",state.address.startsWith("127.")&&!state.links?.[1]?tr("Loopback is accessible on this computer only. Stop and choose a LAN or Tailscale address for a phone.","Bu adrese yalnızca bu bilgisayar erişebilir. Telefon için durdurup yerel ağ veya Tailscale adresini seç."):tr(
   "Scan the QR or open the full link including #. Refresh to check requests. If none arrive, check Wi-Fi isolation, firewall and Tailscale access to TCP port ","QR kodunu okut veya # dahil tam bağlantıyı aç. İstekleri Yenile ile kontrol et. Hiç istek yoksa Wi-Fi izolasyonunu, güvenlik duvarını ve Tailscale erişimini kontrol et. TCP portu ")+state.port));
  button(controls,tr("Stop server","Sunucuyu durdur"),()=>load("lan-stop"),"outline lanStop")
 }
 function setupLan(state){
  const access=field(controls,tr("Access on the other device","Diğer cihazın erişimi"),"studio",[
   ["studio",tr("Studio only · HTTP","Sadece stüdyo · HTTP")],
   ["full",tr("Full control · HTTPS","Tam kontrol · HTTPS")]]);
  access.id="lanAccess";
  const form=el("div",null,"connectionGrid");controls.append(form);
  const choices=state.addresses||[];
  const address=field(form,tr("This computer’s private IPv4","Bu bilgisayarın özel IPv4 adresi"),
   choices.find(ip=>ip!=="127.0.0.1")||state.suggestedAddress||choices[0]||"");
  address.autocomplete="off";address.placeholder="192.168.1.23";address.maxLength=15;address.inputMode="decimal";
  const list=el("datalist");list.id="lanAddresses";
  for(const ip of choices)list.append(new Option(networkName(ip),ip));
  address.setAttribute("list",list.id);controls.append(list);
  const port=field(form,tr("Web port","Web portu"),"8765");
  const routes=el("div",null,"lanChoices");controls.append(routes);
  const also=field(controls,tr("Second IPv4 · optional","İkinci IPv4 · isteğe bağlı"),"");
  also.setAttribute("list",list.id);also.placeholder=tr("e.g. Tailscale 100.x.x.x","Örn. Tailscale 100.x.x.x");also.maxLength=15;also.autocomplete="off";
  const pickers=choices.map(ip=>{
   const pick=button(routes,networkName(ip)+" · "+ip,()=>{
    if(!address.value||address.value.startsWith("127.")||ip.startsWith("127.")){address.value=ip;also.value=""}
    else if(ip===address.value){address.value=also.value||ip;also.value=""}
    else also.value=also.value===ip?"":ip;
    highlight()
   });
   return {ip,pick}
  });
  function highlight(){
   for(const {ip,pick} of pickers)pick.setAttribute("aria-pressed",String([address.value,also.value].includes(ip)))
  }
  address.oninput=also.oninput=highlight;highlight();
  controls.append(el("p",tr("Choose the computer’s Wi-Fi address. Add its Tailscale IPv4 to use both, or enter it alone in the first field.","Bilgisayarın Wi-Fi adresini seç. İkisini birlikte kullanmak için Tailscale IPv4 adresini ekle. Yalnız Tailscale için ilk alana bu adresi yaz.")));
  const mode=field(controls,tr("Remote processing","Uzak işlem"),"offline",[
   ["offline",tr("Offline · extract source text","Çevrimdışı · metinden alıntı yap")],
   ["local",tr("Local AI · one fixed model","Yerel AI · tek sabit model")]]);
  const extra=el("section"),modelGrid=el("div",null,"connectionGrid");
  controls.append(extra);extra.append(modelGrid);
  const model=field(modelGrid,tr("Local model ID","Yerel model kimliği"),val("model"));
  const modelPort=field(modelGrid,tr("Model port","Model portu"),val("port")||"1234");
  for(const box of [port,modelPort]){box.type="number";box.min=1024;box.max=65535;box.required=true}
  const scan=button(extra,tr("List local models","Yerel modelleri listele"),async()=>{
   if(!modelPort.reportValidity())return;
   const p=Number(modelPort.value);scan.disabled=true;
   try{
    const found=await api("catalog",{provider:"local",port:p});
    if(!extra.isConnected||Number(modelPort.value)!==p)return;
    const ids=found.filter(v=>!v.nonText).map(v=>v.id);
    if(!ids.length)throw Error(tr("No text models found. Enter the ID manually.","Metin modeli bulunamadı. Kimliği elle gir."));
    models.replaceChildren(...ids.map(id=>new Option(id,id)));
    if(ids.includes(model.value))models.value=model.value;
    model.value=models.value;models.hidden=false;models.focus()
   }finally{scan.disabled=false}
  });
  const models=el("select");models.hidden=true;models.setAttribute("aria-label",tr("Local model list","Yerel model listesi"));
  models.onchange=()=>model.value=models.value;
  model.oninput=()=>models.hidden=true;
  modelPort.oninput=()=>{models.hidden=true;model.value=""};
  extra.append(models,el("p",tr(
   "Use a trusted OpenAI-compatible server on 127.0.0.1 that accepts requests without an API key. It may forward text.",
   "127.0.0.1 üzerinde API anahtarı istemeyen, OpenAI uyumlu ve güvendiğin bir sunucu seç. Metni başka bir servise iletebilir.")));
  access.onchange=mode.onchange=()=>{
   const full=access.value==="full";
   mode.parentElement.hidden=full;extra.hidden=full||mode.value!=="local";
   notice.textContent=full?controlNotice:studioNotice
  };mode.onchange();
  button(controls,tr("Start server","Sunucuyu başlat"),()=>{
   const full=access.value==="full",local=!full&&mode.value==="local";
   if(!address.value.trim())throw Error(tr("Enter this computer’s private IPv4 address.","Bu bilgisayarın özel IPv4 adresini gir."));
   if(!port.reportValidity()||local&&!modelPort.reportValidity())return;
   const args={address:address.value.trim(),port:Number(port.value)};
   if(full)args.fullControl=true;
   if(also.value.trim())args.also=also.value.trim();
   if(local){
    if(!model.value.trim())throw Error(tr("Choose a local text model.","Yerel bir metin modeli seç."));
    args.model=model.value.trim();args.modelPort=Number(modelPort.value);
    if(args.port===args.modelPort)throw Error(tr("Choose different web and model ports.","Web ve model için farklı portlar seç."))
   }
   if(confirm(tr("Start the web server on ","Web sunucusu bu adreste başlatılsın mı? ")+[args.address,args.also].filter(Boolean).map(ip=>ip+":"+args.port).join(" + ")+"\n\n"+notice.textContent))return load("lan-start",args)
  },"primary")
 }
 load()
}
async function diagnostics(){
 audio=await api("devices");updateInputs();render();
 const box=dialog("Hex Helper · "+job.version);
 for(const [k,v] of [
   [tr("Engine","Motor"),connected?tr("Connected","Bağlı"):tr("Offline","Bağlı değil")],
   ["Hex CLI",audio.cli?"✓":"—"],["Hex API",audio.api?tr("Discovery file found","Bağlantı dosyası var"):"—"],
   [tr("System input","Sistem girişi"),audio.default||"—"],
   [tr("Microphones","Mikrofonlar"),audio.devices.length],
   [tr("Session","Oturum"),stateLabel(job.state)]]){
    const p=el("p");p.append(el("b",k+"   "),el("span",v));box.append(p)
 }
 box.append(el("pre",["engine","start","watch --text","stop","toggle"].map(desktopCommand).join("\n")));
 box.append(el("p",tr("Closing all windows stops a microphone session started here after about 15 seconds. CLI sessions continue until stopped.",
  "Tüm pencereler kapandığında arayüzden başlatılan mikrofon kaydı yaklaşık 15 saniyede durur. Komut satırından başlatılan kayıtlar sen durdurana kadar sürer.")));
 if(!active())button(box,tr("Quit engine","Motoru kapat"),async()=>{await api("shutdown");closeDialog();window.close()},"outline full")
}
function bind(){
 action("controlNotice",()=>connections());
 action("studioDesk",()=>openMaker());
 action("researchDesk",async()=>{
  await openMaker();if(maker.busy)return;
  showPanel("source");$("researchBox").open=true;$("researchBox").scrollIntoView({block:"start"});$("researchQuery").focus()
 });
 action("libraryDesk",()=>{
  const box=dialog(tr("Library","Arşiv"));
  const actions=el("div",null,"workspaceActions");box.append(actions);
  for(const [id,en,tu] of [["import","Transcribe","Deşifre"],["batch","File queue","Dosya kuyruğu"],["make","Open project","Proje aç"]])
   button(actions,tr(en,tu),async()=>{closeDialog();if(id==="make"){await openMaker();if(!maker.busy)$("loadDoc").click()}else $(id).click()});
  const q=field(box,tr("Search all recordings","Kayıtlarda ara"),"");
  const list=el("div",null,"files");box.append(list);
  let serial=0;
  async function search(offset=0){
   const seq=++serial,results=await api("list",{query:q.value,offset});
   if(serial!==seq)return;
   list.replaceChildren();
   if(!results.length)list.append(el("p",tr("No recordings","Kayıt yok")));
   for(const s of results)button(list,s.title+" · "+labelDate(s.created),()=>{closeDialog();return openSession(s.id)},"");
   if(offset)button(list,tr("Previous","Önceki"),()=>search(offset-100));
   if(results.length===100)button(list,tr("Next","Sonraki"),()=>search(offset+100))
  }
  q.oninput=()=>search().catch(failure);q.focus();return search()
 });
 action("settingsDesk",()=>{
  const box=dialog(tr("Settings","Ayarlar"));
  for(const id of ["diagnostics","shortcuts","openAI","captionStyle","captionTranslation","market"]){
   button(box,$(id).textContent.trim(),()=>{closeDialog();$(id).click()},"outline full")
  }
 });
 action("fixInputs",()=>$("refresh").click());
 studioBind();makeBind();
 action("record",()=>ongoing()?control("stop"):view?newSession():start());
 action("pause",()=>control(job.state==="paused"?"resume":"pause"));
 action("bookmark",async()=>{
  const backup=tr("Bookmark","İşaret")+" "+(rows.filter(r=>r.kind==="mark").length+1);
  const recent=[...rows].reverse().find(r=>r.kind==="speech");
  const label=job.draft?.trim()||recent?.text||backup;
  await control("mark",{label:label.length>115?"…"+label.slice(-114):label});
  notify(tr("Bookmark added","İşaret eklendi"))
 });
 action("new",newSession);action("again",newSession);
 action("liveLink",()=>openSession(job.id));
 action("import",async()=>{
  const box=dialog(tr("Transcribe a file","Dosyayı yazıya çevir"));
  box.append(el("p",tr("Choose local audio or video. Hex returns continuous text without word timing. SRT settings switch to TXT for this import.",
   "Yerel ses veya video seç. Hex metni zaman bilgisi olmadan verir. Bu aktarımda SRT yerine TXT kullanılır.")));
  const text=field(box,tr("File path","Dosya yolu"),"");
  text.placeholder="~/Downloads/voice.m4a";
  button(box,tr("Browse files","Dosyalara göz at"),()=>choose("file",setup.home,p=>{closeDialog();return start(p)}),"");
  button(box,tr("Transcribe","Yazıya çevir"),()=>{if(!text.value.trim())throw Error(tr("Choose a file","Dosya seç"));closeDialog();return start(text.value.trim())},"primary")
 });
 action("export",()=>exportDialog());
 action("saveResult",()=>exportDialog(true));
 action("choose",()=>choose("directory",val("folder"),async path=>{$("folder").value=path;await persist();render()}));
 if(!globalThis.HexControl)action("outputDrive",()=>openMarket("outputs"));
 action("reveal",()=>api("open",{folder:folderOfSession()}));
 action("refresh",async()=>{audio=await api("devices");Object.assign(setup,await api("media"));updateInputs();paintDevices();render();notify(tr("Inputs refreshed","Girişler yenilendi"))});
 action("integration",connections);action("diagnostics",diagnostics);action("close",closeDialog);
 if($("meetingDesk"))action("meetingDesk",openMeeting);
 action("lang",async()=>{language=tr("tr","en");translate();await persist()});
 action("railToggle",()=>{document.body.classList.toggle(matchMedia("(max-width:1040px)").matches?"showRail":"hideRail");document.body.classList.remove("showPanel")});
 action("rightToggle",()=>{document.body.classList.toggle("showPanel");document.body.classList.remove("showRail")});
 action("compact",()=>{document.body.classList.remove("showPanel","showRail");document.body.classList.toggle("focus");$("compact").classList.toggle("on");scrollDown()});
 document.addEventListener("keydown",ev=>{
  if($("modal").open||$("creator").open||ev.defaultPrevented||ev.isComposing)return;
  if((ev.ctrlKey||ev.metaKey)&&!ev.altKey&&!ev.shiftKey&&ev.key.toLowerCase()==="f"&&view&&
     (ev.target===$("search")||!ev.target.closest?.("input,textarea,select,[contenteditable=true]"))){
   ev.preventDefault();findTranscript(true);return
  }
  if(ev.key==="Escape"){
   if(!$("findBar").hidden){ev.preventDefault();findTranscript(false);return}
   document.body.classList.remove("showPanel","showRail","focus");$("compact").classList.remove("on")
  }
 });
 action("filter",()=>{marking=!marking;$("filter").classList.toggle("on",marking);renderRows();render()});
 action("find",()=>findTranscript($("findBar").hidden));
 action("closeFind",()=>findTranscript(false));
 action("nextMatch",()=>moveMatch(1));
 action("prevMatch",()=>moveMatch(-1));
 $("search").onkeydown=e=>{
  if(e.key==="Enter"&&!e.isComposing){e.preventDefault();moveMatch(e.shiftKey?-1:1)}
 };
 $("search").oninput=()=>{renderRows();render()};
 action("follow",()=>{following=!following;$("follow").classList.toggle("on",following);scrollDown()});
 action("copy",()=>clipboard(visibleRows().map(r=>r.text).join("\n")));
 action("reload",()=>loadHistory(0));
 $("folder").addEventListener("input",()=>{$("path").textContent=val("folder")+"  /  "+format.toUpperCase()});
 let delay;
 $("query").oninput=()=>{clearTimeout(delay);delay=setTimeout(()=>loadHistory(0).catch(failure),200)};
 for(const id of ["makeLang","liveLang","captureSource","speechEngine","mediaModel","performance","compute","appleEncoder","chunk","captionDelay","folder","device","monitor","mode","stt","language","timestamps","model","port"]){
  $(id).onchange=()=>{
   if(["chunk","captionDelay"].includes(id))$(id).value=Math.min(Number($(id).max),Math.max(Number($(id).min),Math.round(Number(val(id)))));
   if(id==="performance")$("mediaModel").value="";
   if(["captureSource","monitor","speechEngine","compute","mediaModel","performance"].includes(id))paintDevices();
   if(id==="mode"&&val("mode")==="stream"){$("language").value="";$("stt").value=""}
   if((id==="stt"||id==="language")&&(val("stt")||val("language")))$("mode").value="clips";
   if(["port","model"].includes(id)){stopLive();if(floating&&floatingSettings().engine==="local")stopCaptionWork(floating,true);captionLocalApproval=""}
   if(id==="port"){$("key").value="";$("models").replaceChildren();$("modelChoices").hidden=true;modelTarget()}
   persist().catch(failure);render()
  }
 }
 $$("#formats button").forEach(b=>b.onclick=()=>{format=b.dataset.fmt;formatUI();persist().catch(failure);render()});
 $("share").onchange=async()=>{
  const enabled=$("share").checked, id=view;
  try{
   if(enabled&&!confirm(tr("Let connected MCP clients read this session, including new lines? Clients may use external models.",
      "Bağlı MCP istemcileri bu oturumu ve yeni satırları okuyabilsin mi? İstemciler harici model kullanabilir."))){
     $("share").checked=false;return
   }
   await api("share",{id,enabled});await readPage();render();await loadHistory()
  }catch(e){failure(e)}
 };
 action("forget",async()=>{
  if(confirm(tr("Remove this session from history and MCP? Files in your destination folder will stay.",
    "Bu oturum geçmişten ve MCP'den kaldırılsın mı? Hedef klasördeki dosyalar kalacak."))){
    await api("forget",{id:view});await newSession();await loadHistory()
  }
 });
 action("aiTab",()=>tab(true));action("settingsTab",()=>tab(false));
 $("provider").onchange=()=>{
  stopLive();if(floating&&floatingSettings().engine==="local")stopCaptionWork(floating,true);captionLocalApproval="";
  if(val("provider")!=="0")$("port").value=val("provider");else $("port").focus();
  $("key").value="";$("model").value="";$("models").replaceChildren();$("modelChoices").hidden=true;modelTarget();persist().catch(failure)
 };
 $("task").onchange=()=>{set("run",["slides","report","web"].includes(val("task"))?tr("Open studio","Stüdyoda hazırla"):tr("Send to model","Modele gönder"));$("question").hidden=val("task")!=="ask";if(val("task")==="translate"&&val("output")==="auto")$("output").value=language};
 action("discover",async()=>{
   stopLive();
   const catalog=await api("catalog",{provider:"local",port:Number(val("port")),key:val("key")});
   const models=catalog.map(m=>m.id);
   populateModelPicker("modelChoices","model",catalog);
   $("models").replaceChildren(...models.map(m=>new Option(m,m)));
   if(models.length&&!models.includes(val("model")))$("model").value=catalog.find(m=>!m.embedding)?.id||"";
   $("modelChoices").value=val("model");
   await persist();notify(models.length+tr(" models found"," model bulundu"));$("modelChoices").focus()
 });
 action("run",async()=>{
  if(!view||sending)return;
  if(["slides","report","web"].includes(val("task")))return fromAction(val("task"),true);
  const plan=assistantModelPlan();
  if(!approveWorkspace([plan],tr("the selected transcript","seçilen deşifre")))return;
  const prev=edit;
  sending=true;$("run").disabled=true;$("response").hidden=false;$("saveResult").hidden=true;
  set("result",tr("Waiting for model…","Model yanıtı bekleniyor…"));$("result").scrollIntoView({block:"nearest"});
  try{
   const v=await api("assist",{id:view,...plan.model,allowCloud:plan.engine==="cloud",
    task:val("task"),language:val("output"),question:val("question"),scope:val("scope")});
   if(prev===edit){report=v.text;set("result",report);$("saveResult").hidden=false}
  }catch(e){if(prev===edit)set("result",e.message)}
  finally{sending=false;render()}
 })
}
function draw(){
 const canvas=$("wave"),c=canvas.getContext("2d");
 if(!canvas.offsetWidth||document.hidden)return;
 const w=canvas.offsetWidth,h=canvas.offsetHeight,dpr=devicePixelRatio||1;
 if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){
   canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)
 }
 c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,w,h);
 const color=c.createLinearGradient(0,0,w,0);
 color.addColorStop(0,"#59d9b2");color.addColorStop(.38,"#89f6dc");color.addColorStop(1,"#86aafa");
 const n=Math.floor(w/5),live=ongoing();
 c.lineCap="round";c.lineWidth=2.7;c.strokeStyle=color;
 for(let i=0;i<n;i++){
   const x=(i+.5)*w/n,t=i/n;
   const amp=live?(peaks[peaks.length-n+i]||0)/100:
     0;
   const y=Math.max(.4,Math.min(.47,.44*amp)*h);
   c.globalAlpha=live?1:(session ? .55 : .82);
   c.beginPath();c.moveTo(x,h*.5-y);c.lineTo(x,h*.5+y);c.stroke()
 }
}
function speechModelName(model){
 const root=setup.media?.market?.storage?.path;
 const inFolder=root&&(model.id?.startsWith(root+"/")||model.id?.startsWith(root+"\\"));
 return model.name+(inFolder?" · "+tr("Selected folder","Seçili klasör"):"")
}
function paintDevices(){
 const media=val("speechEngine")==="media",models=setup.media?.models||[],preferred=$("mediaModel").options.length?val("mediaModel"):cfg.mediaModel||"";
 $("appleLine").hidden=!(setup.gpu?.memory?.unified);
 $("appleEncoder").disabled=val("compute")==="cpu";
 $("mcFields").hidden=!media;$("hexMode").hidden=$("hexStt").hidden=media;
 $("micLine").hidden=val("captureSource")==="system";$("monitorLine").hidden=$("systemNotice").hidden=val("captureSource")==="mic";
 if(setup.gpu?.platform==="windows"&&(val("monitor")||audio.monitor||"").startsWith("wasapi:system")){
  set("systemNotice",tr("Windows records all apps playing through this output. Choose the headphones or speakers you are using.","Windows bu çıkıştan ses veren tüm uygulamaları kaydeder. Kullandığın kulaklık veya hoparlörü seç."))
 }else if(audio.monitors?.some(item=>item.id==="mac:system")){
  set("systemNotice",(val("monitor")||audio.monitor)==="mac:system"
   ?tr("Captures audio from other apps. Allow Screen & System Audio Recording in Privacy & Security. No screen images are saved.","Diğer uygulamaların sesi alınır. Gizlilik ve Güvenlik bölümünde ekran ve sistem sesi kaydına izin ver. Ekran görüntüsü kaydedilmez.")
   :tr("Records all apps routed to this audio device.","Bu aygıta yönlendirilen tüm uygulamaların sesi kaydedilir."))
 }else if(setup.gpu?.platform==="windows"){
  set("systemNotice",tr("Records all apps routed to this audio device.","Bu aygıta yönlendirilen tüm uygulamaların sesi kaydedilir."))
 }
 $("mediaModel").replaceChildren(new Option(tr("Auto · installed models","Otomatik · kurulu modeller"),""));
 for(const m of models)$("mediaModel").add(new Option(speechModelName(m)+" · "+([m.coreml&&"Core ML",m.gpu&&tr("GPU candidate","GPU adayı"),m.cpu&&"CPU"].filter(Boolean).join(" / ")||tr("Runtime missing","Motor eksik")),m.id));
 if(preferred&&!models.some(m=>m.id===preferred))$("mediaModel").add(new Option(tr("Unavailable","Kullanılamıyor"),preferred));
 $("mediaModel").value=preferred;
 const count=models.length;
 set("gpuInfo",[setup.gpu?.description||tr("No GPU identified","GPU belirlenemedi"),(setup.media?.accelerators||[]).map(k=>k==="Auto"?"Whisper CLI":k).join(" / "),count?count+tr(" installed models"," kurulu model"):tr("No model found. Check ","Model bulunamadı. ")+(setup.media?.root||"Media Center")].join(" · "));
 $("testGPU").disabled=!models.some(m=>m.gpu&&(!preferred||m.id===preferred))
}
async function init(){
 if(globalThis.HexRemote)return HexRemote.init();
 if(globalThis.HexControl&&!HexControl.ready)return HexControl.connect();
 if(!globalThis.HexControl){
  if(!token)throw Error("Open Hex Helper from the app menu.");
  windowConnection()
 }
 setup=await api("setup");audio=setup.audio;cfg=setup.settings;language=cfg.ui;format=cfg.fmt;
 captionStyle=HexAppearance.normalize(cfg.captionStyle);
 for(const id of ["folder","mode","language","stt","port","model"])$(id).value=cfg[id];
 $("liveLang").value=cfg.liveLanguage||"en";$("makeLang").value=cfg.documentLanguage||"en";
 $("timestamps").checked=cfg.timestamps;
 $("captureSource").value=cfg.input||"mic";$("speechEngine").value=cfg.speech||"hex";$("compute").value=cfg.compute||"auto";$("appleEncoder").value=cfg.appleEncoder||"auto";$("performance").value=cfg.performance||"auto";
 $("chunk").value=cfg.chunk||4;$("captionDelay").value=cfg.delay||0;
 $("provider").value=[1337,11434,1234].includes(cfg.port)?String(cfg.port):"0";
 $("speech").open=!!(cfg.language||cfg.stt);
 job=await api("status");connected=true;
 bind();bindAssistantModels();translate();
 action("batch",openBatch);action("translationDesk",openTranslation);
 action("market",openMarket);action("marketPanel",openMarket);
 action("testGPU",async()=>{
   $("testGPU").disabled=true;
   set("gpuInfo",tr("Checking GPU backends with synthetic audio…","GPU motorları yapay sesle deneniyor…"));
   try{const r=await api("test-gpu",{settings:preferences()});set("gpuInfo",(r.gpu_verified||r.cuda_tested)?(r.accelerator||"CUDA")+tr(" · GPU test passed"," · GPU testi başarılı"):tr("Audio decoded. GPU use not verified.","Ses işlendi. GPU kullanımı doğrulanamadı."))}
   catch(e){set("gpuInfo",e.message)}finally{$("testGPU").disabled=false}
 });
 if(active())await openSession(job.id);
 await loadHistory();draw();setInterval(draw,200);poll();
 if(macBridge())await macBridge().postMessage({action:"ready"})
}
init().catch(e=>{set("issue",e.message);$("issue").hidden=false});
