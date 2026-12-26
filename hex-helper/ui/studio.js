// SPDX-License-Identifier: AGPL-3.0-only
// Window-scoped controllers. Credentials and live output never enter preferences.
let floating=null, assistantJob=null, indexing=false, captionStyle=HexAppearance.normalize(), faded=false;
let captionLocalApproval="";
const memorySettings={embedding:""};

function hasCaptions(){
 // A native close may invalidate the WindowProxy without dispatching pagehide.
 if(floating?.win?.closed)releaseCaptions(floating);
 return !!floating
}
function releaseCaptions(f){
 if(floating!==f)return;
 floating=null;stopCaptionWork(f,true);
 $("captions").classList.remove("on");$("captions").setAttribute("aria-pressed","false");
 if(!f.win){
  const returnFocus=f.root.contains?.(document.activeElement);
  f.root.remove();
  if(returnFocus)$("captions").focus()
 }
}
function closeCaptions(){
 const f=floating;
 if(!f)return;
 releaseCaptions(f);
 if(f.win&&!f.win.closed)f.win.close()
}
function studioReset(){
 stopLive(true);
 if(hasCaptions()){stopCaptionWork(floating,true);floating.last=""}
}
function buttonState(node,txt){
 if(node.textContent!==txt)node.textContent=txt;
}
function applyFloatingStyle(){
 if(!hasCaptions())return;
 const f=floating;
 for(const [sheet,box,ink] of [[f.sheet,f.box,f.ink],[f.translationSheet,f.translation,f.translated]]){
  HexAppearance.apply(sheet,box,ink,captionStyle,"clamp(16px,3.7vw,32px)")
 }
 f.sheet.scrollTop=f.sheet.scrollHeight;f.translationSheet.scrollTop=f.translationSheet.scrollHeight;
 f.larger.disabled=!captionStyle.auto&&captionStyle.size>=44;
 f.smaller.disabled=!captionStyle.auto&&captionStyle.size<=10
}
function changeCaptionStyle(style,commit,from){
 captionStyle=HexAppearance.normalize(style);
 applyFloatingStyle();
 if(hasCaptions()&&from!==floating.panel)floating.editor?.set(captionStyle);
 if($("modal").open&&from!==$("content"))$("content").appearanceEditor?.set(captionStyle);
 if(!commit)return;
 const settings={captionStyle};
 saveQueue=saveQueue.catch(()=>{}).then(async()=>{cfg=await api("preferences",{settings})});
 saveQueue.catch(failure)
}
function styleEditor(root){
 return HexAppearance.editor(root,captionStyle,tr,(style,commit)=>changeCaptionStyle(style,commit,root),{position:false})
}
function captionStyleDialog(){
 const root=dialog(tr("Caption style","Altyazı görünümü"));
 root.appearanceEditor=styleEditor(root);
 $("modal").addEventListener("close",()=>{delete root.appearanceEditor},{once:true})
}
function resizeCaptions(step){
 const host=floating.win||window;
 const measured=captionStyle.auto&&host.getComputedStyle?
  Math.round(parseFloat(host.getComputedStyle(floatingSettings().mode==="translated"?floating.translationSheet:floating.sheet).fontSize)*.75):captionStyle.size;
 changeCaptionStyle({...captionStyle,auto:false,size:measured+step},true)
}
function floatingSettings(){
 return {mode:cfg.desktopCaptionMode||"original",source:cfg.desktopCaptionSource||"auto",
         target:cfg.desktopCaptionTarget||"en",engine:cfg.desktopCaptionEngine||"offline"}
}
function localCaptionFingerprint(){return val("port")+"|"+val("model").trim()+"|"+val("key")}
function stopCaptionWork(f,clear=false){
 const task=f.task;f.task=null;
 if(task){task.abort?.abort();if(task.token)api("desktop-caption-stop",{token:task.token}).catch(()=>{})}
 if(clear){f.cache.clear();f.error="";f.retryAt=0;f.failures=0;f.last=""}
}
function visibleCaptionRows(){
 const delay=ongoing()?(job.delay||0)*1000:0,until=delay?job.elapsed-delay:Infinity;
 const result=[];
 for(let i=rows.length-1;i>=0&&result.length<3;i--){
  if(rows[i].kind==="speech"&&(!delay||rows[i].end<=until))result.unshift(rows[i]);
 }
 return result
}
function captionTranslationOptions(root,done){
 const cur=floatingSettings();
 const wrap=el("div",null,"captionTranslateOptions");root.append(wrap);
 const languages=[...langs,["sk","Slovenčina"],["bg","Български"],["hr","Hrvatski"],["sr","Српски"],["ca","Català"],["he","עברית"]];
 const mode=field(wrap,tr("Display","Görüntüleme"),(cur.mode==="original"?"both":cur.mode),[["original",tr("Original only","Yalnız orijinal")],["translated",tr("Translation only","Yalnız çeviri")],["both",tr("Original + translation","Orijinal + çeviri")]]);
 const source=field(wrap,tr("Spoken language","Konuşma dili"),cur.source,[["auto",tr("Auto-detect","Otomatik algıla")],...languages]);
 const target=field(wrap,tr("Target language","Hedef dil"),cur.target,languages);
 const engine=field(wrap,tr("Translation engine","Çeviri motoru"),cur.engine,[...engines,["local",tr("Local chat model","Yerel sohbet modeli")]]);
 const status=el("small",null,"captionOptionStatus");wrap.append(status);
 const explain=()=>{
   const selected=engine.value,ready=setup.media?.translation||{};
   source.disabled=target.disabled=engine.disabled=mode.value==="original";
   const pair=source.value+"-"+target.value;
   if(mode.value==="original")status.textContent=tr("No translation model is used.","Çeviri modeli kullanılmaz.");
   else if(source.value===target.value)status.textContent=tr("Speech is already in the target language.","Konuşma zaten hedef dilde.");
   else if(selected==="local")status.textContent=val("model")?tr("Local server: ","Yerel sunucu: ")+val("model"):tr("Select a chat model in Assistant first.","Önce Asistan bölümünde sohbet modeli seç.");
   else if(selected==="argos"&&ready.pairs&&!ready.pairs.includes(pair)&&source.value!=="auto")status.textContent=tr("A direct or English-pivot pair must be installed in AI Market.","AI Market'te doğrudan veya İngilizce üzerinden dil çifti kurulu olmalı.");
   else if(["nllb","madlad"].includes(selected)&&!ready[selected])status.textContent=tr("Enable this model in AI Market first.","Önce AI Market'te bu modeli etkinleştir.");
   else status.textContent=tr("Uses installed models only. Finalized speech is translated as it arrives.","Yalnızca kurulu modeller kullanılır. Kesinleşen konuşma geldikçe çevrilir.");
 };
 for(const x of [mode,source,target,engine])x.onchange=explain;
 explain();
 api("media").then(fresh=>{Object.assign(setup,fresh);explain()}).catch(()=>{});
 const actions=el("div",null,"captionOptionActions");wrap.append(actions);
 button(actions,tr("AI Market","AI Market"),()=>{if(hasCaptions())closeCaptions();$("marketPanel").click()});
 button(actions,tr("Apply","Uygula"),async()=>{
  if(mode.value!=="original"&&engine.value==="local"&&source.value!==target.value){
   if(!val("model").trim())throw Error(tr("Select a local chat model in Assistant.","Asistan'da yerel sohbet modeli seç."));
   if(!confirm(tr("Send finalized speech to the selected local model server? It may relay data.","Kesinleşen konuşma seçilen yerel model sunucusuna gönderilsin mi? Sunucu veriyi aktarabilir.")))return;
   captionLocalApproval=localCaptionFingerprint()
  }
  const settings={desktopCaptionMode:mode.value,desktopCaptionSource:source.value,desktopCaptionTarget:target.value,desktopCaptionEngine:engine.value};
  if(floating)stopCaptionWork(floating,true);
  cfg={...cfg,...settings};
  saveQueue=saveQueue.catch(()=>{}).then(async()=>{cfg=await api("preferences",{settings})});
  await saveQueue;
  done();captionDraw();captionTick()
 },"primary");
}
function captionTranslationDialog(){
 captionTranslationOptions(dialog(tr("Caption translation","Altyazı çevirisi")),closeDialog)
}
function captionFailure(f,e){
 f.error=e.message||String(e);
 stopCaptionWork(f);
 f.failures=(f.failures||0)+1;
 f.retryAt=/stopped|busy|timed out|network|fetch|connection/i.test(f.error)&&f.failures<=4?Date.now()+Math.min(15000,1000*2**f.failures):0;
 if(hasCaptions())captionDraw()
}
async function captionTick(){
 if(!hasCaptions())return;
 const f=floating,opt=floatingSettings();
 if(!connected||!ongoing()||job.state==="finishing"||job.state==="importing"||opt.mode==="original"){
  if(f.task)stopCaptionWork(f);
  return
 }
 if(f.error){
  if(!f.retryAt||Date.now()<f.retryAt)return;
  f.error="";f.retryAt=0
 }
 if(opt.engine==="local"&&opt.source!==opt.target&&captionLocalApproval!==localCaptionFingerprint()){
  stopCaptionWork(f);f.error=tr("Confirm the local model in caption translation settings.","Altyazı çevirisi ayarlarında yerel modeli onayla.");captionDraw();return
 }
 let task=f.task;
 if(!task){
  task={id:view,token:"",busy:true,heart:Date.now()};f.task=task;
  try{
   const lease=await api("desktop-caption-start",{id:view,source:opt.source,target:opt.target,engine:opt.engine,
        performance:val("performance"),...(opt.engine==="local"?localArgs():{})});
   if(!hasCaptions()||floating!==f||f.task!==task){api("desktop-caption-stop",{token:lease.token}).catch(()=>{});return}
   task.token=lease.token;
  }catch(e){if(f.task===task)captionFailure(f,e);return}
  finally{task.busy=false;captionDraw()}
 }
 if(!task.token||f.task!==task)return;
 if(Date.now()-task.heart>4000){
  task.heart=Date.now();
  api("desktop-caption-heartbeat",{token:task.token}).catch(e=>{
   if(f.task===task)captionFailure(f,e)
  })
 }
 if(task.busy)return;
 const recent=[];for(let i=rows.length-1;i>=0&&recent.length<8;i--)if(rows[i].kind==="speech")recent.unshift(rows[i]);
 // Translate the newest displayed lines first and prefetch upcoming delayed lines.
 const priorities=[...visibleCaptionRows(),...recent];
 const row=priorities.find(r=>!f.cache.has(r.seq));
 if(!row)return;
 task.busy=true;task.abort=new AbortController();
 try{
  const result=await api("desktop-caption-translate",{token:task.token,seq:row.seq},task.abort.signal);
  if(f.task!==task||floating!==f)return;
  f.cache.set(row.seq,{...result,seq:row.seq,end:row.end});f.failures=0;
  while(f.cache.size>128)f.cache.delete(f.cache.keys().next().value);
 }catch(e){
  if(f.task===task){
   // Very short auto-detection failures should not wedge the live session.
   if(e.message.includes("Source language uncertain"))f.cache.set(row.seq,{seq:row.seq,end:row.end,text:"",error:e.message});
   else captionFailure(f,e)
  }
 }finally{task.busy=false;if(floating===f)captionDraw()}
}
function captionDraw(){
 if(!hasCaptions())return;
 const f=floating,live=ongoing(),opt=floatingSettings();
 f.root.lang=language;
 f.root.classList.toggle("faded",faded);
 if(!f.win){
  f.root.setAttribute("aria-label",tr("Captions","Altyazı"));
  f.close.title=tr("Close captions","Altyazıyı kapat");
  f.close.setAttribute("aria-label",f.close.title)
 }
 const lines=visibleCaptionRows();
 const delay=live?(job.delay||0)*1000:0;
 const original=lines.map(r=>r.text).join(" ").slice(-520);
 const pending=live&&!delay?job.draft||"":"";
 const until=delay?job.elapsed-delay:Infinity;
 const available=[...f.cache.values()].filter(r=>r.end<=until).sort((a,b)=>a.seq-b.seq);
 const translations=available.filter(r=>r.text).slice(-3);
 const output=translations.map(r=>r.text).filter(Boolean).join(" ").slice(-750);
 const waiting=tr("Waiting for translated speech…","Çevrilmiş konuşma bekleniyor…");
 const latest=[language,opt.mode,opt.target,original,pending,output].join("|");
 if(f.last!==latest){
  f.last=latest;
  f.source.textContent=original||pending?original:tr("Waiting for speech…","Konuşma bekleniyor…");
  f.draft.textContent=pending?" "+pending:"";
  f.box.hidden=f.originalPane.hidden=opt.mode==="translated";
  f.translationLine.hidden=opt.mode==="original";
  f.translated.hidden=opt.mode==="original";
  f.translated.textContent=opt.mode==="original"?"":output||waiting;
  f.sheet.scrollTop=f.sheet.scrollHeight;f.translationSheet.scrollTop=f.translationSheet.scrollHeight;
 }
 const status=live?job.state:session?.state||"idle";
 f.state.textContent=connected?stateLabel(status)+"  "+clock(live?job.elapsed:session?.duration):tr("Offline","Bağlantı yok");
 f.state.classList.toggle("hot",status==="recording");
 f.pause.hidden=f.mark.hidden=!live||!["recording","paused"].includes(status);
 f.stop.hidden=!live||job.state==="importing"||job.state==="finishing";
 f.pause.textContent=status==="paused"?"▶":"Ⅱ";
 f.pause.title=status==="paused"?tr("Resume","Sürdür"):tr("Pause","Duraklat");
 f.pause.setAttribute("aria-label",f.pause.title);
 f.langButton.textContent=opt.mode==="original"?tr("Translate","Çevir"):opt.target.toUpperCase()+" ⇄";
 f.targetLabel.textContent=tr("Translation","Çeviri")+" · "+opt.target.toUpperCase();
 f.originalLabel.textContent=tr("Original","Orijinal");
 f.retry.hidden=!f.error||opt.mode==="original";
 f.langButton.classList.toggle("on",opt.mode!=="original");
 f.notice.hidden=opt.mode==="original";
 const lastTranslation=translations.at(-1), missing=available.at(-1)?.error?available.at(-1):null;
 f.notice.textContent=opt.mode==="original"?"":f.error||missing?.error||opt.target.toUpperCase()+" · "+(f.task?.busy?tr("Translating…","Çevriliyor…"):lastTranslation?.engine||tr("Waiting for speech","Konuşma bekleniyor"));
 f.notice.classList.toggle("error",!!(f.error||missing?.error));
 $("captions").classList.add("on");$("captions").setAttribute("aria-pressed","true")
}
let openingCaptions=false;
async function toggleCaptions(){
 if(hasCaptions()){closeCaptions();return}
 if(openingCaptions)return;
 openingCaptions=true;
 try{await openCaptions()}finally{openingCaptions=false}
}
async function openCaptions(){
 const native=!!macBridge();
 let win=null,root,link,popup=false;
 if(!native&&window.documentPictureInPicture){
  try{win=await window.documentPictureInPicture.requestWindow({width:625,height:340})}catch{}
 }
 if(!win){
  try{win=window.open("about:blank","_blank","popup,width=625,height=340");popup=true}catch{}
 }
 // A blocked or inaccessible popup is a supported case. Never reuse the studio
 // document as the popup document or replace its body to render captions.
 try{
  if(win&&win!==window&&!win.closed&&win.document!==document){
   const doc=win.document;
   doc.title="Hex Helper · "+tr("Captions","Altyazı");
   link=doc.createElement("link");link.rel="stylesheet";link.href=location.origin+"/style.css";doc.head.append(link);
   const css=doc.createElement("link");css.rel="stylesheet";css.href=location.origin+"/appearance.css";doc.head.append(css);
   doc.body.className="captionWindow";root=doc.body
  }
 }catch{}
 if(!root){
  if(win&&win!==window){try{win.close()}catch{}}
  win=null;
  root=el("section",null,"captionWindow captionInline");
  root.tabIndex=-1;root.setAttribute("role","region");
  document.body.append(root)
 }else if(popup&&!native){
  notify(tr("Opened a regular window. Pin it in your window manager if supported.",
     "Normal pencere açıldı. Destekleniyorsa pencere yöneticisinden üste sabitle."))
 }
 const head=el("div",null,"captionHead"),state=el("div",null,"badge"),sheet=el("div",null,"captionSheet"),panes=el("div",null,"captionPanes");
 head.append(state,el("div",null,"spacer"));
 const add=(symbol,title,fn)=>{
  const b=button(head,symbol,fn,"mini");
  b.title=title;b.setAttribute("aria-label",title);return b
 };
 const smaller=add("A−",tr("Smaller text","Yazıyı küçült"),()=>resizeCaptions(-2));
 const larger=add("A+",tr("Larger text","Yazıyı büyüt"),()=>resizeCaptions(2));
 const panel=el("div",null,"captionPanel");panel.hidden=true;
 const look=add("Aa",tr("Caption style","Altyazı görünümü"),()=>showPanel("style"));
 const langButton=add(tr("Translate","Çevir"),tr("Caption translation","Altyazı çevirisi"),()=>showPanel("translation"));
 let panelKind="";
 function showPanel(kind){
  if(floating?.panel!==panel)return;
  const next=panelKind===kind?"":kind;
  panelKind=next;panel.hidden=!next;panes.hidden=!!next;
  floating.editor=null;panel.replaceChildren();
  look.setAttribute("aria-expanded",String(next==="style"));look.textContent=next==="style"?"‹ Aa":"Aa";
  langButton.setAttribute("aria-expanded",String(next==="translation"));
  if(next==="style")floating.editor=styleEditor(panel);
  if(next==="translation")captionTranslationOptions(panel,()=>showPanel("translation"));
  if(!next){sheet.scrollTop=sheet.scrollHeight;translationSheet.scrollTop=translationSheet.scrollHeight}
 }
 look.setAttribute("aria-expanded","false");langButton.setAttribute("aria-expanded","false");
 (win||root).addEventListener("keydown",ev=>{
  if(ev.key!=="Escape"||ev.defaultPrevented||floating?.panel!==panel)return;
  if(panelKind){ev.preventDefault();showPanel(panelKind)}
  else if(!win){ev.preventDefault();closeCaptions()}
 });
 add("◐",tr("Dim controls","Kontrolleri soluklaştır"),()=>{faded=!faded;captionDraw()});
 const mark=add("⚑",tr("Bookmark","İşaretle"),()=>$("bookmark").click());
 const pause=add("Ⅱ",tr("Pause / resume","Duraklat / sürdür"),()=>$("pause").click());
 const stop=add("■",tr("Stop and save","Bitir ve kaydet"),()=>{if(ongoing())$("record").click()});
 const source=el("span"),draft=el("span",null,"draftText"),translated=el("span");
 const box=el("span"),ink=el("span"),translation=el("span"),translationLine=el("section",null,"captionPane translationPane");
 const originalPane=el("section",null,"captionPane"), originalLabel=el("div",null,"captionPaneLabel"),targetLabel=el("div",null,"captionPaneLabel");
 const translationSheet=el("div",null,"captionSheet");
 ink.append(source,draft);box.append(ink);translation.append(translated);translationSheet.append(translation);translationLine.append(targetLabel,translationSheet);originalPane.append(originalLabel,sheet);panes.append(originalPane,translationLine);
 const notice=el("div",null,"captionTranslationNotice");notice.hidden=true;notice.setAttribute("role","status");
 const retry=button(head,tr("Retry","Tekrar dene"),()=>{floating.error="";floating.retryAt=0;floating.failures=0;for(const [seq,r] of floating.cache)if(r.error)floating.cache.delete(seq);captionTick()},"mini");
 retry.hidden=true;
 let close;
 if(!win){
  const dock=add("↑",tr("Move captions to top","Altyazıyı üste taşı"),()=>{
   const top=root.dataset.dock!=="top";
   root.dataset.dock=top?"top":"bottom";dock.textContent=top?"↓":"↑";
   dock.title=top?tr("Move captions to bottom","Altyazıyı alta taşı"):tr("Move captions to top","Altyazıyı üste taşı");
   dock.setAttribute("aria-label",dock.title)
  });
  close=add("×",tr("Close captions","Altyazıyı kapat"),closeCaptions);
  close.className="mini captionClose"
 }
 sheet.append(box);root.replaceChildren(head,notice,panes,panel);
 floating={win,root,close,state,sheet,translationSheet,originalPane,originalLabel,targetLabel,retry,source,draft,translated,pause,stop,mark,smaller,larger,box,ink,translation,translationLine,panel,langButton,notice,cache:new Map(),task:null,error:"",retryAt:0,failures:0};
 applyFloatingStyle();
 if(win){
  const owner=floating;
  win.addEventListener("pagehide",()=>releaseCaptions(owner),{once:true});
  win.addEventListener("keydown",studioKeys);
  link.onload=()=>{sheet.scrollTop=sheet.scrollHeight;translationSheet.scrollTop=translationSheet.scrollHeight}
 }else root.focus({preventScroll:true});
 captionDraw();captionTick()
}

function momentDialog(){
 if(!session||session.source!=="mic")return;
 const box=dialog(tr("Last moments","Son bölüm")),id=view;
 const live=ongoing(),limit=live?job.buffer:0;
 const until=live?job.elapsed:session.duration;
 const second=field(box,tr("Look back","Geriye git"),"30",
     [[30,"30 s"],[60,"1 min"],[120,"2 min"],[300,"5 min"]]);
 box.append(el("p",tr("Text ends at ","Metin bitişi ")+clock(until)+tr(". Includes complete finalized speech segments.",". Kesinleşmiş konuşma satırlarını içerir.")));
 const text=el("pre",null,"excerpt");
 box.append(text);
 const selected=()=>({id,seconds:Number(second.value),until});
 let tick=0;
 const preview=async()=>{
  const n=++tick;
  save.disabled=copy.disabled=true;
  try{
   const data=await api("excerpt",selected());
   if(tick!==n)return;
   text.textContent=data.text;text.scrollTop=text.scrollHeight;
   save.disabled=copy.disabled=false
  }catch(e){if(tick===n){text.textContent=e.message;save.disabled=copy.disabled=true}}
 };
 const copy=button(box,tr("Copy","Kopyala"),()=>clipboard(text.textContent));
 const save=button(box,tr("Save text","Metni kaydet"),async()=>{
  const out=await api("excerpt",{...selected(),save:true});
  closeDialog();notify(out.path)
 });
 save.disabled=copy.disabled=true;
 if(limit){
  box.append(el("hr"),el("p",tr("WAV uses available audio ending when you click Save. Buffer limit ",
    "WAV, kaydettiğin anda bellekte olan son sesi içerir. Bellek sınırı ")+limit+" s."));
  const clip=button(box,tr("Save WAV","WAV kaydet"),async()=>{
   const out=await api("clip",{id,seconds:Number(second.value)});
   closeDialog();notify(out.path)
  },"primary");
  second.onchange=()=>{clip.disabled=Number(second.value)>limit;preview()}
 }else{
  second.onchange=preview;
  box.append(el("p",tr("No audio buffer is available.","Bu oturumda ses belleği yok.")))
 }
 preview()
}

function stopLive(clear=false){
 if(assistantJob){
  assistantJob.active=false;
  assistantJob.secret="";assistantJob.args={};
  assistantJob.abort?.abort()
 }
 if(clear)assistantJob=null;
}
function startLive(){
 if(assistantJob?.active){stopLive();studioRender();return}
 if(!ongoing()||session?.source!=="mic")return;
 const plan=assistantModelPlan(),{model,port,key}=plan.model;
 const task=val("liveTask"),lang=val("liveLang");
 const prompt=tr("Send newly finalized text to ","Yeni kesinleşen metinler şuraya gönderilsin mi? ")+
    plan.label+"\n"+tr("Only this session, until you stop or switch notes. The provider may store text and charge.",
    "Bu oturumda durdurana veya başka bir nota geçene kadar. Sunucu veriyi dışarı aktarabilir.");
 if(!confirm(prompt))return;
 stopLive(true);
 assistantJob={id:view,after:seq,model,port,task,lang,secret:key||"",args:{...plan.model,allowCloud:plan.engine==="cloud"},latest:"",text:"",
               active:true,busy:false,last:0,err:""};
 studioRender()
}
async function liveTick(){
 const a=assistantJob;
 if(!a?.active||a.busy)return;
 if(a.id!==view||job.id!==view||!connected){stopLive();return}
 const finished=!active();
 if(seq<=a.after){
  if(finished)stopLive();
  return
 }
 const wait=a.task==="summary"?18000:900;
 if(!finished&&Date.now()-a.last<wait)return;
 a.busy=true;a.last=Date.now();a.abort=new AbortController();
 try{
  const result=await api("live",{id:a.id,after:a.after,task:a.task,language:a.lang,previous:a.task==="summary"?a.latest:"",
          ...a.args},a.abort.signal);
  if(!a.active||assistantJob!==a)return;
  a.after=result.after;
  if(result.text){
   a.latest=result.text;a.end=result.end;
   if(a.task==="summary")a.text=result.text;
   else a.text+=(a.text?"\n\n":"")+"["+clock(result.start)+"] "+result.text
  }
  if(result.more)a.last=0;
  if(finished&&!result.more&&seq<=a.after)stopLive()
 }catch(e){
  if(a.active){a.err=e.message;stopLive()}
 }finally{
  a.busy=false;
  if(assistantJob===a)studioRender()
 }
}
function liveView(){
 const a=assistantJob;
 $("continuous").hidden=!(ongoing()&&session?.source==="mic");
 $("liveTask").disabled=$("liveLang").disabled=!!a?.active;
 set("liveToggle",a?.active?tr("Stop live assistance","Canlı asistanı durdur"):tr("Start live assistance","Canlı asistanı başlat"));
 $("assistStrip").hidden=!a;
 if(!a)return;
 const title=a.task==="summary"?tr("Live summary","Canlı özet"):tr("Live translation","Canlı çeviri");
 set("stripLabel",title+" · "+a.lang.toUpperCase()+" · "+(a.active?(a.busy?tr("Updating","Güncelleniyor"):a.model):tr("Stopped","Durdu")));
 const out=a.err||a.latest||tr("Waiting for new lines…","Yeni satırlar bekleniyor…");
 set("liveText",out);
 $("stripSave").disabled=!a.text;
 const tip=a.active?tr("Stop live assistance","Canlı asistanı durdur"):tr("Dismiss","Kapat");
 $("stripStop").title=tip;$("stripStop").setAttribute("aria-label",tip)
}
function saveLive(){
 const a=assistantJob;
 if(!a?.text)return;
 const box=dialog(tr("Save model notes","Model notlarını kaydet"));
 const name=field(box,tr("File name","Dosya adı"),session.title+" "+a.task+" "+a.lang);
 const folder=field(box,tr("Destination","Hedef klasör"),exportFolder());
 box.append(el("p",tr("Markdown snapshot. Your transcript will stay unchanged.",
      "Markdown kopyası kaydedilir. Transkriptin değişmez.")));
 button(box,tr("Save copy","Kopyayı kaydet"),async()=>{
   const saved=await api("export",{id:a.id,title:name.value,folder:folder.value,fmt:"md",
      report:"# "+name.value+"\n\n"+a.text});
   closeDialog();notify(saved.path)
 },"primary")
}

function modelDetails(){
 return {model:val("model").trim(),port:Number(val("port")),key:val("key"),embedding:val("embedding").trim()}
}
async function indexNote(){
 const id=view;
 const params=modelDetails();
 if(indexing||!id||ongoing())return;
 if(!params.embedding)throw Error(tr("Enter the embedding model ID.","Embedding modelinin kimliğini gir."));
 if(!confirm(tr("Send this transcript to the embedding model and store the resulting vectors locally? The server may forward text.",
   "Bu transkript embedding modeline gönderilip sonuçlar yerelde saklansın mı? Sunucu metni dışarı aktarabilir.")+
   "\n"+params.embedding+" · 127.0.0.1:"+params.port))return;
 indexing=true;studioRender();
 try{
  const r=await api("index",{id,embedding:params.embedding,port:params.port,key:params.key});
  if(view===id)await readPage();
  notify(r.parts+tr(" passages indexed"," bölüm dizine eklendi"))
 }finally{indexing=false;studioRender()}
}

function memoryDialog(){
 const box=dialog(tr("Ask history","Geçmişe sor"));
 const query=field(box,tr("Words or topic","Kelimeler veya konu"),val("query"));
 const kind=field(box,tr("Search method","Arama yöntemi"),"literal",
  [["literal",tr("Local keyword search","Yerel kelime araması")],["semantic",tr("Semantic · indexed sessions","Anlamsal · dizinli oturumlar")]]);
 const info=el("p");box.append(info);
 const emb=field(box,tr("Embedding model","Embedding modeli"),val("embedding")||session?.embedding||"");
 const refresh=()=>{
  const vector=kind.value==="semantic";
  emb.parentElement.hidden=!vector;
  info.textContent=vector?tr("Sends the query to your embedding server. Index notes under Assistant first. Port ",
    "Sorgu embedding sunucuna gider. Önce Asistan sekmesinden notları dizine ekle. Port ")+val("port"):
    tr("Search all saved text without a model.","Tüm kayıtları model kullanmadan ara.")
 };
 kind.onchange=refresh;refresh();
 const results=el("div",null,"matches");
 let ticket=0;
 const search=async()=>{
  const req=++ticket;
  results.replaceChildren(el("p",tr("Searching…","Aranıyor…")));
  const semantic=kind.value==="semantic",args={query:query.value,semantic};
  if(semantic)Object.assign(args,{port:Number(val("port")),embedding:emb.value,key:val("key")});
  try{
   const data=await api("search",args);
   if(req!==ticket)return;
   results.replaceChildren();
   if(!data.items.length){results.append(el("p",tr("No matches","Sonuç yok")));return}
   results.append(el("p",tr("Select up to six excerpts to ask the model. Open a timestamp to read the source.",
      "Modele sormak için en fazla altı alıntı seç. Kaynağı okumak için zamanına tıkla.")));
   const selected=[];
   data.items.forEach((item,i)=>{
     const card=el("div",null,"sourceCard");
     const pick=el("input");pick.type="checkbox";pick.setAttribute("aria-label","#"+(i+1));
     const top=el("div",null,"sourceHead");top.append(pick);
     const title=item.title+" · "+labelDate(item.created)+(item.source==="mic"?" · "+clock(item.start):"");
     button(top,title,async()=>{
       closeDialog();await openSession(item.id);following=false;$("follow").classList.remove("on");
       const line=$("rows").querySelector('[data-seq="'+item.seq+'"]');
       if(line){line.classList.add("targetLine");line.scrollIntoView({block:"center"})}
     },"");
     card.append(top,el("p",item.text));results.append(card);
     selected.push({pick,item})
   });
   const q=field(results,tr("Your question","Sorunu yaz"),query.value);
   const answer=el("div",null,"memoryAnswer");
   const ask=button(results,tr("Ask about selected text","Seçilen metinleri sor"),async()=>{
    const choices=selected.filter(s=>s.pick.checked).map(s=>s.item);
    const params=modelDetails();
    if(!choices.length||choices.length>6)throw Error(tr("Select 1–6 excerpts.","1–6 alıntı seç."));
    if(!params.model)throw Error(tr("Select a model under Assistant.","Asistan sekmesinden bir model seç."));
    if(!confirm(tr("Send the selected excerpts and question to ","Seçilen alıntılar ve soru gönderilsin mi? ")+params.model+" · 127.0.0.1:"+params.port))return;
    ask.disabled=true;
    answer.replaceChildren(el("p",tr("Waiting for model…","Yanıt bekleniyor…")));
    try{
      const data=await api("answer",{...params,question:q.value,refs:choices.map(r=>({id:r.id,seq:r.seq,offset:r.offset}))});
      answer.replaceChildren(el("pre",data.text));
      choices.forEach((r,i)=>answer.append(el("p","["+(i+1)+"] "+r.title+" · "+(r.source==="mic"?clock(r.start):labelDate(r.created)))));
      button(answer,tr("Copy answer","Yanıtı kopyala"),()=>clipboard(answer.innerText));
      answer.scrollIntoView({block:"nearest"})
    }catch(e){answer.textContent=e.message}
    finally{ask.disabled=false}
   },"outline full");
   results.append(answer)
  }catch(e){results.replaceChildren(el("p",e.message))}
 };
 button(box,tr("Search history","Geçmişte ara"),search,"primary");
 box.append(results);query.onkeydown=e=>{if(e.key==="Enter")search()};query.focus()
}

// Use the host launch command, even when viewing from another OS. The
// installed launcher stays stable across upgrades and Flatpak needs its ID.
function desktopCommand(op){
 const launch=setup.opencode1?.mcp?.["hex-helper"]?.command;
 const windows=setup.gpu?.platform==="windows";
 const args=Array.isArray(launch)&&launch.length>1&&launch.at(-1)==="mcp"
   ?launch.slice(0,-1):["hex-helper"];
 const quote=arg=>"'"+arg.replaceAll("'",windows?"''":"'\\''")+"'";
 return (windows?"& ":"")+args.map(quote).join(" ")+" "+op
}
function shortcutList(){
 const box=dialog(tr("Shortcuts","Kısayollar"));
 const platform=setup.gpu?.platform;
 box.append(el("p",tr("In the main window, outside text fields","Ana pencerede, metin alanlarının dışında")));
 for(const [key,name] of [
  ["C",tr("Captions","Altyazı")],["P",tr("Pause or resume","Duraklat veya sürdür")],
  ["M",tr("Bookmark","İşaretle")],["R",tr("Last moments","Son bölüm")],
  ["G",tr("Focus mode","Odak modu")],["S",tr("Stop and save","Bitir ve kaydet")]
 ]){
  const line=el("div",null,"shortcut");
  line.append(el("span",name),el("kbd",(platform==="macos"?"Option":"Alt")+" + "+key));box.append(line)
 }
 const hint=platform==="windows"
  ?tr("Copy a command to run in PowerShell on this PC.","Bu bilgisayarda PowerShell ile çalıştırmak için bir komut kopyala.")
  :platform==="macos"
   ?tr("Copy a command for Terminal or Run Shell Script in Shortcuts.","Terminal veya Kestirmeler’deki Kabuk Betiğini Çalıştır için bir komut kopyala.")
   :tr("Copy a command for your terminal or keyboard shortcut settings.","Terminal veya klavye kısayolu ayarları için bir komut kopyala.");
 box.append(el("hr"),el("p",hint));
 for(const op of ["toggle","mark","pause","resume","stop","excerpt 30 --save","clip 30"]){
    button(box,op+"  ⧉",()=>clipboard(desktopCommand(op)),"outline")
 }
}
function studioKeys(ev){
 if(!ev.altKey||ev.ctrlKey||ev.metaKey||ev.shiftKey||ev.repeat||$("modal").open||$("creator").open)return;
 if(ev.target?.isContentEditable||["INPUT","TEXTAREA","SELECT"].includes(ev.target?.tagName))return;
 const id={KeyC:"captions",KeyP:"pause",KeyM:"bookmark",KeyR:"backward",KeyG:"compact",KeyS:"record"}[ev.code];
 if(!id||$(id).hidden||$(id).disabled||id==="record"&&(!ongoing()||job.state==="importing"))return;
 ev.preventDefault();$(id).click()
}
function studioBind(){
 action("captionStyle",captionStyleDialog);action("captionTranslation",captionTranslationDialog);
 action("captions",toggleCaptions);action("shortcuts",shortcutList);
 action("backward",momentDialog);action("tail",momentDialog);
 action("memory",memoryDialog);action("liveToggle",startLive);
 action("stripStop",()=>{stopLive(!assistantJob?.active);studioRender()});
 action("stripSave",saveLive);
 action("indexNote",indexNote);
 action("removeIndex",async()=>{
  if(!session||!confirm(tr("Remove the local search vectors? The transcript stays.","Yerel arama dizini silinsin mi? Transkript kalır.")))return;
  await api("unindex",{id:view});await readPage();studioRender()
 });
 $("key").addEventListener("input",()=>stopLive());
 $("embedding").onchange=()=>{memorySettings.embedding=val("embedding").trim()};
 document.addEventListener("keydown",studioKeys);
 window.addEventListener("pagehide",()=>{stopLive();closeCaptions()})
}
function studioRender(){
 const mic=session?.source==="mic";
 $("backward").hidden=!mic||!ongoing();
 $("tail").hidden=!mic;
 const buffered=ongoing()&&job.buffer>0;
 const quiet=ongoing()&&job.state==="recording"&&job.silence>=7000;
 $("quiet").hidden=!quiet&&!buffered;
 const notices=[];
 if(quiet)notices.push(tr("Low input for ","Düşük ses seviyesi ")+Math.floor(job.silence/1000)+" s");
 if(buffered)notices.push(tr("Audio in memory ","Ses belleği ")+Math.floor(job.available/1000)+" / "+job.buffer+" s");
 set("quiet",notices.join("   ·   "));
 $("indexNote").disabled=!!indexing||!rows.length||ongoing();
 $("removeIndex").hidden=!session?.embedding||indexing;
 set("indexInfo",indexing?tr("Indexing…","Dizinleniyor…"):session?.embedding?tr("Indexed with ","Dizin modeli ")+session.embedding:"");
 if(!val("embedding")&&session?.embedding&&!memorySettings.embedding&&document.activeElement!==$("embedding"))$("embedding").value=session.embedding;
 liveView();captionDraw()
}
