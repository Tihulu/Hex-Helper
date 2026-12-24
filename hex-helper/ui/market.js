// SPDX-License-Identifier: AGPL-3.0-only
// This script runs only in the authenticated desktop, never on a video page.
function nonEnglishSpeech(){return !["","auto","en"].includes(val("language"))}
function marketInstallPrompt(id,summary){
  if(id==="repair-argos"||id==="repair-neural"){
   const neural=id==="repair-neural";
   const libs=neural?"PyTorch · Transformers · SentencePiece":"CTranslate2 · SentencePiece";
   return libs+"\n\n"+tr("Install a fresh private runtime from PyPI? Only Hex Helper will switch to it after verification. Existing models and other environments stay in place.",
    "PyPI üzerinden yeni bir özel motor kurulsun mu? Doğrulamadan sonra yalnız Hex Helper bu motora geçer. Mevcut modeller ve diğer ortamlar korunur.")+
    (neural?"\n\n"+tr("Both NLLB and MADLAD use this runtime. The download can take several GB.","NLLB ve MADLAD aynı motoru kullanır. İndirme birkaç GB olabilir."):"")
  }
  const item=summary.items.find(m=>m.id===id),gpu=id==="gpu-runtime";
  const faster=id==="faster-whisper-runtime";
  const neural=["nllb","madlad","neural-runtime"].includes(id);
  const argos=id==="translation-runtime"||!!(item&&!item.speech);
  const runtime=argos&&!summary.localTranslation;
  const existingNeural=(summary.neural||[]).find(m=>m.id===id);
  const parts=[gpu?tr("Build a GPU backend from verified whisper.cpp sources? This takes several minutes and needs Make and C++. A temporary CMake will be downloaded if missing.","Doğrulanan whisper.cpp kaynaklarından GPU motoru derlensin mi? İşlem birkaç dakika sürebilir. Make ve C++ gerekir. CMake yoksa geçici olarak indirilir."):
   item&&!item.installed?tr("Download","İndir")+" · "+item.title+"  ("+item.mb+" MB)":""];
  if(faster)parts.push(tr("Reuse a compatible CUDA Faster-Whisper runtime or install only missing Python libraries. Existing speech model weights are not downloaded. NVIDIA CUDA libraries may be required.","Uyumlu CUDA Faster-Whisper motorunu kullan veya eksik Python kütüphanelerini kur. Mevcut model ağırlıkları indirilmez. NVIDIA CUDA kütüphaneleri gerekebilir."));
  if(runtime)parts.push(tr("Set up CTranslate2 and SentencePiece with Python in a private environment from PyPI. Existing language files will be reused.","CTranslate2 ve SentencePiece, PyPI üzerinden özel Python ortamına kurulacak. Mevcut dil dosyaları kullanılacak."));
  if(neural)parts.push(existingNeural?.path?
    tr("Enable the PyTorch/Transformers runtime if missing. The existing model weights will be reused.","Eksikse PyTorch/Transformers motorunu kur. Mevcut model ağırlıkları kullanılacak."):
    tr("Install the PyTorch/Transformers runtime and selected pinned model if missing? This may require several GB and take a long time.","Eksikse PyTorch/Transformers motoru ve seçili sabit model sürümü kurulsun mu? Birkaç GB gerekebilir, uzun sürebilir."));
  return parts.filter(Boolean).join("\n\n")||tr("Verify and enable the existing local model?","Mevcut yerel model doğrulanıp etkinleştirilsin mi?");
}
// Memory budgets are conservative suggestions for simultaneous live speech and translation.
function hardwareAdvice(gpu,media,direction,results){
 const memory=gpu?.memory||{},card=memory.cards?.[0],free=card?.free,ram=memory.available;
 const models=(media.models||[]).filter(m=>m.cpu||m.gpu),a=media.translation||{};
 const constrained=(ram!=null&&ram<4096)||(free!=null&&free<2048);
 const turbo=models.find(m=>m.kind==="ct2"&&m.gpu);
 const small=models.filter(m=>m.cpu&&/tiny|base|small/i.test(m.name))
  .sort((a,b)=>Number(/tiny/i.test(b.name))-Number(/tiny/i.test(a.name)))[0];
 const speech=(memory.unified&&models.find(m=>m.coreml&&m.gpu))||(constrained?small:(free>=6144&&turbo)||models.find(m=>m.gpu&&/small|base/i.test(m.name))||small);
 const usable=(id)=>{
  if(startupFailures.has(id))return false;

  const result=results.get(id);
  return !result||result.direction!==direction||result.ok||result.partial||
   (result.mode==="gpu"&&!result.repair)
 };
 const argos=a.pairs?.includes(direction)&&usable(direction);
 const neural=a.nllb&&usable("nllb")&&(ram==null||ram>=5120||free>=6144);
 const large=a.madlad&&usable("madlad")&&free>=12288&&(ram==null||ram>=12288);
 // One broken tokenizer must not disqualify another model sharing its runtime.
 const candidates=[["argos",argos],["nllb",neural],["madlad",large]].filter(([,ok])=>ok);
 const proven=candidates.find(([id])=>{
  const r=results.get(id==="argos"?direction:id);
  return r?.direction===direction&&(r.ok||r.partial)
 });
 const provider=proven?.[0]||candidates[0]?.[0]||"offline";
 const profile=constrained?"light":speech===turbo&&turbo?"performance":"auto";
 const compute=constrained&&speech?.cpu?"cpu":"auto";
 const chat=memory.unified?(memory.ram>=24576?"7–8B Q4":memory.ram>=16384?"3–4B Q4":memory.ram>=8192?"1–3B Q4":null):free>=12288?"7–8B Q4":free>=6144?"3–4B Q4":ram>=8192?"1–3B Q4 · CPU":null;
 return {card,memory,constrained,speech,compute,profile,provider,chat}
}

function storageWarning(storage){
 if(!storage?.available)return tr("Folder unavailable. Reconnect the drive and refresh, or restore the default folder.","Klasöre erişilemiyor. Diski yeniden bağlayıp yenile veya varsayılan klasöre dön.");
 if(!storage.writable)return tr("Read-only. You can use existing models. Choose a writable folder for downloads.","Salt okunur. Mevcut modelleri kullanabilirsin. İndirmeler için yazılabilir bir klasör seç.");
 return ""
}

function outputStorageWarning(state){
 if(!state.available)return tr("Output folder unavailable. Reconnect the drive and refresh, or restore the default folder.","Çıktı klasörüne erişilemiyor. Diski yeniden bağlayıp yenile veya varsayılan klasöre dön.");
 if(!state.writable)return tr("Choose a writable output folder.","Yazılabilir bir çıktı klasörü seç.");
 return ""
}

const storageSize=n=>n>=1073741824?(n/1073741824).toFixed(2)+" GiB":Math.ceil((n||0)/1048576)+" MiB";
function modelCopyControls(panel,request){
 let state;
 const local=el("div",null,"storageLocal"),count=el("strong"),result=el("small"),meter=el("progress");
 const copyActions=el("div",null,"storageActions");
 const copy=button(copyActions,tr("Copy local models","Yerel modelleri kopyala"),()=>{
  if(confirm(tr("Copy local Whisper and GGUF files to this folder? Originals will stay in place.","Yerel Whisper ve GGUF dosyaları bu klasöre kopyalansın mı? Orijinaller korunacak.")+"\n"+state.path+"\n"+storageSize(state.localBytes)))
   return request("copy")
 });
 const cancel=button(copyActions,tr("Cancel copy","Kopyalamayı iptal et"),()=>request("cancel"));
 meter.setAttribute("aria-label",tr("Copy progress","Kopyalama ilerlemesi"));meter.hidden=true;
 result.setAttribute("role","status");
 local.append(count,el("small",tr(
  "Copy Whisper and GGUF files downloaded by Hex Helper. Originals stay in the default folder.",
  "Hex Helper ile indirdiğin Whisper ve GGUF dosyalarını kopyala. Orijinaller varsayılan klasörde kalır.")),meter,result,copyActions);
 panel.append(local);
 return (next,disabled,pending)=>{
  state=next;
  local.hidden=!state?.path;
  if(!state)return;
  const job=state.copy||{};
  copy.hidden=!state.localCount||!!job.running;
  copy.disabled=!!disabled||!state.available||!state.writable;
  cancel.hidden=!job.running;cancel.disabled=pending||!!job.cancelled;
  count.textContent=tr("Local models","Yerel modeller")+" · "+state.localCount+" · "+storageSize(state.localBytes);
  meter.hidden=!job.running;meter.max=job.size||1;meter.value=job.received||0;
  result.classList.toggle("error",!!job.error);
  result.textContent=job.error||(job.running?tr("Copying","Kopyalanıyor")+" · "+storageSize(job.received)+" / "+storageSize(job.size):
   job.cancelled?tr("Copy cancelled.","Kopyalama iptal edildi."):
   job.copied||job.skipped?tr("Copied","Kopyalanan")+" · "+job.copied+"  /  "+tr("Skipped","Atlanan")+" · "+job.skipped:"");
  result.hidden=!result.textContent
 }
}

function storageFolderPanel(wrap,kind,refreshModels){
 const outputs=kind==="outputs",panel=el("section",null,outputs?"outputStorage":"modelStorage");
 const location=el("div",null,"storageLocation"),details=el("div"),title=el("strong"),path=el("small");
 const warning=el("small"),message=el("div",null,"marketNotice");
 message.setAttribute("role","status");message.hidden=true;
 details.append(title,path,warning);location.append(details);
 const reload=button(location,tr("Refresh","Yenile"),()=>request("status",true));
 const editor=el("div",null,"storageEditor");
 const folder=field(editor,outputs?tr("Output folder","Çıktı klasörü"):tr("Model folder","Model klasörü"),"");
 folder.autocomplete="off";folder.spellcheck=false;
 folder.placeholder=tr("Enter a full path or choose a folder","Tam yolu yaz veya klasör seç");
 const browse=button(editor,tr("Choose folder","Klasör seç"),()=>choose("directory",folder.value||setup.home,chosen=>{
  // The built-in browser temporarily replaces the market dialog on systems without a native picker.
  if(!wrap.isConnected)dialog("AI Market").append(wrap);
  folder.value=chosen;controls();save.focus()
 },true));
 const actions=el("div",null,"storageActions");
 const save=button(actions,tr("Use this folder","Bu klasörü kullan"),()=>request("set",true,folder.value),"primary");
 const restore=button(actions,tr("Restore default","Varsayılana dön"),()=>request("set",true,""));
 const same=outputs&&button(actions,tr("Fill with model folder","Model klasörünü getir"),()=>{
  folder.value=setup.media.market.storage.path;controls();save.focus()
 });
 panel.append(location,el("p",outputs?tr(
  "Save new transcripts, translations, documents and exports to a folder on a connected drive. Existing files, history and the model folder stay in place.",
  "Yeni transkriptleri, çevirileri, belgeleri ve dışa aktarımları bağlı bir diskteki klasöre kaydet. Mevcut dosyalar, geçmiş ve model klasörü yerinde kalır."):tr(
  "Choose an existing folder on a connected drive. Hex Helper will scan it for models and save new Whisper, GGUF and translation downloads there.",
  "Bağlı diskte bir klasör seç. Hex Helper bu klasördeki modelleri tarar ve yeni Whisper, GGUF ve çeviri modellerini buraya indirir.")),editor,actions,message);
 const updateCopy=outputs?null:modelCopyControls(panel,request);
 let state,locked=false,pending=false,timer;
 function controls(){
  const running=state?.copy?.running;
  const disabled=!state||pending||locked||running;
  folder.disabled=browse.disabled=!!disabled;
  reload.disabled=pending;
  save.disabled=!!disabled||!folder.value.trim()||folder.value===state.path;
  restore.disabled=!!disabled||!state.path&&state.available;
  if(same){
   const models=setup.media?.market?.storage;
   same.hidden=!models?.path||!models.available||!models.writable;
   same.disabled=!!disabled||folder.value===models?.path
  }
  updateCopy?.(state,disabled||folder.value!==state.path,pending)
 }
 function display(){
  const problem=outputs?outputStorageWarning(state):storageWarning(state);
  title.textContent=state.path?tr("Selected folder","Seçili klasör"):tr("Default folder","Varsayılan klasör");
  if(state.available&&Number.isFinite(state.freeBytes))title.textContent+=" · "+storageSize(state.freeBytes)+tr(" free"," boş");
  path.textContent=state.path||(outputs?state.folder:state.defaultPath);
  warning.textContent=state.path?problem:state.error||problem;warning.hidden=!warning.textContent;
  location.classList.toggle("unavailable",!!warning.textContent);
 }
 async function request(action,rescan=false,value){
  if(pending)return;
  clearTimeout(timer);
  pending=true;controls();message.hidden=true;
  const previous=state;
  try{
   state=await api(outputs?"output-storage":"model-storage",action==="set"?{action,path:value}:{action});
   if(outputs)updateOutputStorage(state);
   if(!previous||action==="set"||previous.path!==state.path)folder.value=state.path;
   display();
   if(action==="set"){
    message.textContent=!state.path?tr("Default folder restored.","Varsayılan klasöre dönüldü."):
     outputs?tr("Output folder saved.","Çıktı klasörü kaydedildi."):tr("Model folder saved.","Model klasörü kaydedildi.");
    message.classList.remove("error");message.hidden=false
   }
   if(!outputs&&(rescan||!state.copy?.running&&(previous?.copy?.running||action==="copy")))await refreshModels()
  }catch(e){
   message.textContent=e.message;message.classList.add("error");message.hidden=false
  }finally{
   pending=false;controls();
   if(state?.copy?.running)timer=setTimeout(()=>{if(wrap.isConnected&&$("modal").open)return request("status")},950)
  }
 }
 folder.oninput=controls;
 folder.onkeydown=e=>{if(e.key==="Enter"&&!save.disabled){e.preventDefault();save.click()}};
 panel.update=busy=>{locked=busy;controls()};
 panel.check=()=>request("status");
 return panel
}

const marketResults=new Map(),startupFailures=new Set();
async function openMarket(initial){
 let direction="en-tr",filter="all",progress="",speechOpen=false;
 const directions=["en-tr","tr-en","de-en","en-de","fr-en","en-fr"];
 let currentFields=[],pending=[],testing=false,stopTests=false,testMode="auto";
 const body=dialog("AI Market"),wrap=el("div",null,"aiMarket");
 body.append(wrap);
 const banner=el("div",null,"marketHeader"),tabs=el("div",null,"marketTabs");
 const notice=el("div",null,"marketNotice"),pane=el("div",null,"marketPane");
 notice.setAttribute("role","status");
 const transfer=el("div",null,"whisperTransfer");
 transfer.hidden=true;wrap.append(banner,tabs,notice,transfer,pane);
 let whisper,storage,outputPanel,storagePage=initial==="outputs"?"outputs":"models";
 let page="installed",inProgress=false,refreshing=false,issue=null,discovery=null;
 const installed=tr("Installed","Kurulu"),local=tr("Local models","Yerel modeller");
 const choices=[["installed",local],["download",tr("Get models","Model ekle")],["discover",tr("Find models","Model bul")],["hardware",tr("GPU & runtime","GPU ve motor")],["chat",tr("Chat models","Sohbet modelleri")]];
 const desktop=!globalThis.HexControl&&!globalThis.HexRemote;
 if(desktop)choices.push(["storage",tr("Storage","Depolama")]);
 function message(text,warning=false){
  notice.textContent=text;notice.classList.toggle("error",warning);notice.hidden=!text||page==="discover"
 }
 function row(parent,title,detail){
  const node=el("div",null,"modelRow"),col=el("div");
  col.append(el("strong",title),el("small",detail));node.append(col);parent.append(node);return node
 }
 function section(title){const e=el("div",title,"marketSection");pane.append(e)}
 function chip(parent,label,ready=true){const x=el("span",label,ready?"ok":"off");parent.append(x);return x}
 async function refresh(){
  if(refreshing)return;
  refreshing=true;
  try{
   Object.assign(setup,await api("media"));paintDevices();renderMarket()
  }finally{refreshing=false}
 }
 async function install(id,retest){
  if(inProgress)return;
  const gpu=id==="gpu-runtime";
  if(!confirm(marketInstallPrompt(id,setup.media.market)))return;
  inProgress=true;issue={id,text:tr("Preparing…","Hazırlanıyor…")};
  message(gpu?tr("Building the GPU backend…","GPU motoru derleniyor…"):tr("Preparing and verifying local files…","Yerel dosyalar hazırlanıp doğrulanıyor…"));
  renderMarket();
  try{
   const r=await api("market-install",{id});
   message(r.repaired?tr("Private runtime verified. Test the translation again.","Özel motor doğrulandı. Çeviriyi tekrar dene."):r.reused?tr("Existing model reused.","Mevcut model kullanıldı."):gpu?tr("Build complete. Run the GPU test now.","Derleme tamamlandı. Şimdi GPU testini çalıştır."):tr("Ready. Choose your model in Local models.","Hazır. Yerel modellerden seçebilirsin."));
   if(r.repaired||["translation-runtime","neural-runtime","madlad","nllb"].includes(id)){marketResults.clear();liveEngine=liveDevice="";liveResult=null;}
   if(r.repaired||["neural-runtime","madlad","nllb"].includes(id))startupFailures.clear();
   issue=null;await refresh();
   if(r.repaired&&retest&&wrap.isConnected){inProgress=false;await testTranslation(...retest)}
  }catch(e){issue={id,text:e.message};message(e.message,true)}
  finally{inProgress=false;renderMarket()}
 }
 async function testTranslation(id,source,target,engine){
  if(inProgress)return;
  const profile=currentFields[4]?.value||"auto";
  const modes=testMode==="compare"?["cpu","gpu"]:[testMode];
  const examples={tr:"Merhaba, bugün hava çok güzel.",en:"Hello, the weather is very nice today.",de:"Hallo, heute ist das Wetter sehr schön.",fr:"Bonjour, il fait très beau aujourd’hui."};
  const lines=[];
  inProgress=true;
  let repair=null,passed=0,translation="";
  try{
   for(const testDevice of modes){
    const label=testDevice.toUpperCase();
    issue={id,text:label+" · "+tr("Testing…","Deneniyor…"),lines:[...lines]};
    message(issue.text);renderMarket();
    try{
     const r=await api("translate-text",{source,target,engine,performance:profile,testDevice,text:examples[source]});
     if(!r.text?.trim())throw Error(tr("Empty translation","Boş çeviri"));
     const gpu=["cuda","mps"].includes(r.device);
     if((!gpu&&r.device!=="cpu")||(testDevice==="gpu"&&!gpu)||(testDevice==="cpu"&&gpu))
      throw Error(tr("Device not verified","Cihaz doğrulanamadı"));
     const parts=[r.device.toUpperCase()];
     if(r.gpu)parts.push(r.gpu);
     if(gpu){
      const metric=r.memoryKind==="shared"?tr("Shared","Paylaşımlı"):r.memoryKind==="peak"?tr("Peak tensor VRAM","Tepe tensör VRAM"):tr("Process VRAM","İşlem VRAM");
      parts.push(metric+" "+(Number.isFinite(r.memoryMiB)?r.memoryMiB+" MiB":"—"));
     }
     if(r.fallback)parts.push(tr("GPU fallback","GPU başarısız"));
     if(Number.isFinite(r.loadMs))parts.push(tr("Load ","Yükleme ")+r.loadMs+" ms");
     if(Number.isFinite(r.inferenceMs))parts.push(tr("Translate ","Çeviri ")+r.inferenceMs+" ms");
     if(Number.isFinite(r.totalMs))parts.push(tr("Total ","Toplam ")+r.totalMs+" ms");
     startupFailures.delete(id);translation=r.text;passed++;
     lines.push({text:parts.join(" · "),ok:true,device:gpu?"gpu":"cpu"})
    }catch(e){
     const files=engine==="argos"?setup.media.market.files?.[id]:setup.media.market.neural?.find(m=>m.id===engine)?.path;
     const fileError=/cannot open|tokenizer|weight|model files missing/i.test(e.message);
     if(/repair the neural runtime/i.test(e.message)||files&&!fileError&&!/GPU|device|memory|timed out|direction|token limit|signal: 9/i.test(e.message))
      repair=engine==="argos"?"repair-argos":"repair-neural";
     lines.push({text:label+" · "+e.message+(fileError?tr(" Verify model files before repairing libraries."," Önce model dosyalarını doğrula."):""),ok:false})
    }
   }
   const ok=passed===modes.length;
   issue={id,lines,ok,retest:[id,source,target,engine],failed:!ok,partial:!ok&&passed>0,repair,text:translation,mode:testMode,direction:source+"-"+target,time:new Date().toLocaleTimeString()};
   marketResults.set(id,issue);
   if(!testing&&!liveResult&&source+"-"+target===direction&&passed){liveEngine=engine;liveDevice=""}
   message(engine+" · "+(ok?translation:lines.find(x=>!x.ok).text),!ok)
  }finally{inProgress=false;renderMarket()}
 }
 function modelIssue(row,id){
  const result=marketResults.get(id);const item=issue?.id===id?issue:result;
  if(item?.mode&&(item.mode!==testMode||(["nllb","madlad"].includes(id)&&item.direction!==direction)))return;
  if(!item)return;
  if(item.direction)row.children[0].append(el("small",item.direction.toUpperCase().replace("-"," → ")+" · "+item.mode.toUpperCase(),"testMeta"));
  showResult(row,item)
 }
 function showResult(row,issue){
  const badge=row.querySelector(".ok");
  if(badge&&issue.failed){badge.textContent=tr("Test failed","Test başarısız");badge.className="off"}
  if(badge&&issue.partial)badge.textContent=tr("1 of 2 passed","2 testten 1’i geçti");
  for(const line of issue.lines||[])row.children[0].append(el("small",line.text,line.ok?"deviceResult":"modelIssue"));
  if(badge&&issue.ok)badge.textContent=tr("Test passed","Test başarılı");
  if(issue.text)row.children[0].append(el("small",(issue.time?issue.time+" · ":"")+issue.text,issue.ok||issue.partial||issue.diagnosed?"":"modelIssue"));
  const repair=issue.repair;
  if(repair)button(row,tr("Repair runtime","Motoru onar"),()=>install(repair,issue.retest)).disabled=inProgress||testing||active()
 }
 async function diagnose(name){
  if(inProgress||testing)return;
  inProgress=true;
  const text=tr("Checking Python, model libraries and tokenizer…","Python, model kitaplıkları ve tokenizer denetleniyor…");
  issue={id:name,text};message(text);renderMarket();
  try{
   const r=await api("neural-check",{kind:name});
   const result=(r.private?tr("Private runtime","Özel motor"):tr("Shared runtime","Paylaşılan motor"))+
    (r.cuda?" · CUDA":r.mps?" · Apple MPS":" · CPU")+" · "+tr("Imports and tokenizer passed. Use Test to check the weights.","Kitaplıklar ve tokenizer çalışıyor. Ağırlıklar için Dene’ye bas.");
   startupFailures.delete(name);issue={id:name,text:result,diagnosed:true};message(result)
  }catch(e){
   const repair=/model folder|files missing|tokenizer files/i.test(e.message)?null:"repair-neural";
   startupFailures.add(name);issue={id:name,text:e.message,failed:true,repair,retest:[name,...direction.split("-"),name]};
   message(e.message,true)
  }finally{inProgress=false;renderMarket()}
 }
 // A live check is deliberately separate from a one-off throughput test.
 // Three short cues share one process. No audio or user transcript is sent.
 const samples={
  en:["Good morning, everyone.","Let's open the first slide.","We will start in a minute."],
  tr:["Herkese günaydın.","İlk slaytı açalım.","Bir dakika içinde başlayacağız."],
  de:["Guten Morgen zusammen.","Öffnen wir die erste Folie.","Wir beginnen in einer Minute."],
  fr:["Bonjour à tous.","Ouvrons la première diapositive.","Nous commençons dans une minute."]
 };
 let liveEngine="",liveDevice="",liveResult=null;
 function livePanel(a,plan,lock){
  const area=el("div",null,"captionCheck");
  const [source,target]=direction.split("-");
  const engines=[["argos","Argos"],["nllb","NLLB 600M"],["madlad","MADLAD 400"]]
    .filter(([id])=>id==="argos"?a.pairs?.includes(direction):a[id]);
  const heading=el("div",null,"checkHeading");
  heading.append(el("strong",tr("Live caption check","Canlı altyazı testi")));
  if(cfg.captionPreset){
   const [src,to,id,device]=cfg.captionPreset.split("/");
   const reset=button(heading,tr("Clear preset","Ön ayarı sil")+" · "+(src+" → "+to+" · "+id+" · "+device).toUpperCase(),()=>savePreset(""));
   reset.disabled=lock
  }
  area.append(heading);
  const controls=el("div",null,"checkControls");
  const lang=field(controls,tr("Direction","Dil çifti"),direction,directions.map(v=>[v,v.toUpperCase().replace("-"," → ")]));
  lang.disabled=lock;
  lang.onchange=()=>{direction=lang.value;filter="all";liveEngine=liveDevice="";liveResult=null;renderMarket()};
  area.append(controls);pane.append(area);
  if(!engines.length){
   area.append(el("small",tr("Add a model for this pair in Get models.","Bu dil çifti için Model ekle bölümünden bir model kur.")));
   return
  }
  if(!engines.some(([id])=>id===liveEngine)){
   liveEngine=engines.find(([id])=>id===plan.provider)?.[0]||engines[0][0];
   liveDevice="";liveResult=null
  }
  const model=field(controls,tr("Text model","Metin modeli"),liveEngine,engines);
  const record=marketResults.get(liveEngine==="argos"?direction:liveEngine);
  const best=record?.direction===direction&&record.lines?.find(x=>x.ok&&x.device);
  if(!liveDevice)liveDevice=best?.device||(liveEngine!=="argos"&&plan.card?.free>=(liveEngine==="madlad"?10000:4096)?"gpu":"cpu");
  const device=field(controls,tr("Text device","Metin cihazı"),liveDevice,[["cpu","CPU"],["gpu","GPU"]]);
  model.disabled=device.disabled=lock;
  model.onchange=()=>{liveEngine=model.value;liveDevice="";liveResult=null;renderMarket()};
  device.onchange=()=>{liveDevice=device.value;liveResult=null;renderMarket()};
  const key=[source,target,liveEngine,liveDevice].join("/");
  const run=button(controls,tr("Check 3 lines","3 satırı dene"),async()=>{
   if(inProgress||testing||active())return;
   const liveSamples=samples[source],performance=currentFields[4]?.value||"auto";
   inProgress=true;liveResult={key,busy:true};renderMarket();
   try{
    const result=await api("translate-text",{engine:liveEngine,testDevice:liveDevice,source,target,performance,text:liveSamples[0],liveSamples});
    if(result.engine!==liveEngine||!(liveDevice==="cpu"?result.device==="cpu":["cuda","mps"].includes(result.device))||
       result.sampleMs?.length!==3||!result.sampleMs.every(Number.isFinite)||result.translations?.length!==3||!result.translations.every(v=>v?.trim()))
      throw Error(tr("The engine did not verify all three lines.","Motor üç satırın tamamını doğrulayamadı."));
    liveResult={key,result}
   }catch(e){liveResult={key,error:e.message}}
   finally{inProgress=false;renderMarket()}
  });
  run.disabled=lock||active();
  const report=el("div",null,"checkReport");
  report.setAttribute("role","status");area.append(report);
  if(liveResult?.key!==key){
   report.append(el("small",tr("Three sample captions on one worker. No microphone or speech model.","Tek motorda üç örnek altyazı. Mikrofon ve ses modeli kullanılmaz.")));return
  }
  if(liveResult.busy){report.append(el("small",tr("Loading model and translating…","Model yükleniyor ve çeviri yapılıyor…")));return}
  if(liveResult.error){
   report.append(el("small",liveResult.error,"checkError"));return
  }
  const r=liveResult.result,[first,b,c]=r.sampleMs;
  const line=el("div",null,"checkHeading");
  line.append(el("strong","3/3 · "+r.device.toUpperCase()+" · "+tr("First ","İlk ")+first+" ms · "+tr("Next two avg. ","Son iki ort. ")+Math.round((b+c)/2)+" ms"));
  const save=button(line,cfg.captionPreset===key?tr("Preset saved","Ön ayar kaydedildi"):tr("Save for browser","Tarayıcı için kaydet"),()=>savePreset(key));
  save.disabled=lock||cfg.captionPreset===key;
  report.append(line);
  const list=el("details");list.append(el("summary",r.translations[0]));
  r.translations.forEach((v,i)=>list.append(el("small",r.sampleMs[i]+" ms · "+samples[source][i]+" → "+v)));
  report.append(list,el("small",cfg.captionPreset===key?
    tr("Stop captions, reconnect the extension and choose AI Market to apply.","Altyazıyı durdur, eklentiyi yeniden bağla ve AI Market ön ayarını seç."):
    tr("First line includes startup. Check the translations before saving.","İlk süre açılışı içerir. Kaydetmeden önce çevirileri kontrol et.")))
 }
 async function savePreset(captionPreset){
  if(inProgress||testing)return;
  inProgress=true;renderMarket();
  try{
   await saveQueue.catch(()=>{});
   cfg=await api("preferences",{settings:{captionPreset}});
   message(captionPreset?tr("Preset saved. Reconnect in the browser to use it.","Ön ayar kaydedildi. Tarayıcıda tekrar bağlan."):tr("Preset cleared.","Ön ayar silindi."))
  }finally{inProgress=false;renderMarket()}
 }
 // Keep the search controls alive across rescans and tab switches.
 function whisperCatalog(){
  const panel=el("section",null,"whisperCatalog"),tools=el("div",null,"whisperTools");
  const search=field(tools,tr("Search Whisper","Whisper ara"),"");
  search.type="search";search.maxLength=96;search.placeholder=tr("Medium, large-v3, Q5, Turkish…","Medium, large-v3, Q5, Türkçe…");
  const scope=field(tools,tr("Filter","Filtre"),"multi",[
   ["all",tr("All models","Tüm modeller")],["multi",tr("Multilingual","Çok dilli")],
   ["tr",tr("Turkish speech","Türkçe konuşma")],
   ["english",tr("English only","Yalnızca İngilizce")],["translate",tr("Speech → English","Konuşma → İngilizce")],
   ["quant",tr("Quantized","Sıkıştırılmış")],["installed",installed]
  ]);
  const shortcuts=el("div",null,"whisperShortcuts"),hits=el("div"),count=el("small");
  count.setAttribute("role","status");
  const info=el("small",tr("Typing filters the catalog offline. Only Search Hugging Face sends your search terms online.",
   "Yazdıkça katalog çevrimdışı süzülür. Yalnızca Hugging Face’te ara düğmesi arama terimlerini internete gönderir."));
  panel.append(tools,info,shortcuts,count,hits);
  const apiWhisper=(action,args={})=>api("whisper-market",{action,...args});
  const size=n=>n>=1e9?(n/1e9).toFixed(2)+" GB":(n/1e6).toFixed(1)+" MB";
  const normalize=s=>s.toLowerCase().replace(/i\u0307/g,"i").replace(/ı/g,"i").replace(/[._-]/g," ").trim();
  const match=(m,item)=>m.key&&m.key===item.key||m.id===resolved.get(item.id);
  const resolved=new Map();
  let lock=false,expanded=false,remote=null,revision=0,searching=false,following=false;
  const online=button(tools,tr("Search Hugging Face","Hugging Face’te ara"),async()=>{
   const query=search.value.trim();
   if(!query)return message(tr("Enter a model name, language or owner/repository.","Model adı, dil veya sahip/depo gir."),true);
   const request=++revision;searching=true;online.disabled=true;
   message(tr("Checking Hugging Face for Whisper GGML files…","Hugging Face’te Whisper GGML dosyaları aranıyor…"));
   try{
    const result=await apiWhisper("search",{query,allowSearch:true});
    if(request!==revision)return;
    remote=result.items;scope.value="all";expanded=false;
    message(result.failed?result.failed+tr(" repositories unavailable."," depoya erişilemedi."):"",!!result.failed)
   }catch(e){if(request===revision)message(e.message,true)}
   finally{if(request===revision){searching=false;draw()}}
  });
  function offline(){
   ++revision;searching=false;remote=null;expanded=false;message("");draw()
  }
  search.oninput=()=>{
   if(scope.value==="multi"&&/\b(?:en|english|ingilizce)\b/.test(normalize(search.value)))scope.value="all";
   offline()
  };
  scope.onchange=()=>{
   if(scope.value==="tr"&&(remote||searching)){search.value="";offline();return}
   expanded=false;draw()
  };
  const back=button(shortcuts,tr("Back to catalog","Kataloğa dön"),()=>{search.value="";scope.value="multi";offline()});
  const turkish=button(shortcuts,tr("Turkish speech","Türkçe konuşma"),()=>{search.value="";scope.value="tr";offline()});
  const supportsTurkish=item=>!remote&&item.repo==="ggerganov/whisper.cpp"&&item.englishOnly===false;
  for(const name of ["Large v3","Turbo","Medium","Q5"]){
   button(shortcuts,name,()=>{search.value=name;if(scope.value!=="tr")scope.value="multi";offline()})
  }
  function draw(){
   online.disabled=searching||lock;
   back.hidden=!remote&&scope.value!=="tr";
   turkish.setAttribute("aria-pressed",String(scope.value==="tr"));
   hits.replaceChildren();
   const all=remote||(setup.media.market?.items||[]).filter(i=>i.speech);
   const models=setup.media.models||[];
   const terms=remote?[]:normalize(search.value).split(/\s+/).filter(Boolean);
   // A specific quantization ID should not also select its Turbo sibling.
   const exact=!remote&&terms.some(t=>/^q[458]$/.test(t))&&all.find(i=>normalize(i.id)===terms.join(" "));
   const found=all.filter(item=>{
    if(exact&&item!==exact)return false;
    const file=item.file||item.title;
    const valid={all:true,multi:!item.englishOnly,tr:supportsTurkish(item),english:item.englishOnly,translate:item.translate,
     quant:/q[458]/i.test(file),installed:item.installed||models.some(m=>match(m,item))};
    const lang=item.englishOnly?"english only ingilizce en":"multilingual çok dilli türkçe turkish tr deutsch german almanca de";
    const text=normalize(item.title+" "+file+" "+lang);
    return valid[scope.value]&&terms.every(word=>text.includes(word))
   });
   count.textContent=(remote?"Hugging Face":tr("Whisper catalog","Whisper kataloğu"))+" · "+found.length+" / "+all.length+
    (remote?tr(" · Community files. Check the publisher and license."," · Topluluk dosyaları. Yayıncıyı ve lisansı kontrol et."):
     scope.value==="tr"?tr(" · Using a model sets the spoken language to Turkish."," · Modeli kullandığında konuşma dili Türkçe olur."):
     tr(" · Q5 and Q8 use less space."," · Q5 ve Q8 daha az yer kaplar."));
   if(!found.length)hits.append(el("p",remote?
    tr("No compatible GGML files found. Try a different query or filter.","Uyumlu GGML dosyası bulunamadı. Başka bir arama veya filtre dene."):
    tr("No matches. Change the filter or search Hugging Face.","Eşleşme yok. Filtreyi değiştir veya Hugging Face’te ara.")));
   for(const item of expanded?found:found.slice(0,6)){
    const model=models.find(m=>match(m,item));
    const present=model||item.installed;
    const notes=[size(item.size||item.mb*1e6)];
    if(item.englishOnly)notes.push(nonEnglishSpeech()?tr("English only · Select English before use","Yalnızca İngilizce · Önce İngilizce seç"):tr("English only","Yalnızca İngilizce"));
    else if(item.turbo)notes.push(tr("Fast transcription · No direct English translation","Hızlı yazıya dökme · Doğrudan İngilizceye çevirmez"));
    else if(!remote)notes.push(/large-v3/.test(item.id)?tr("Accuracy · Higher memory use","Doğruluk · Daha fazla bellek"):/medium|small/.test(item.id)?tr("Balanced","Dengeli"):/tiny|base/.test(item.id)?tr("Lightweight","Hafif"):tr("Multilingual","Çok dilli"));
    if(item.translate&&!remote)notes.push(tr("Speech → English","Konuşma → İngilizce"));
    const node=row(hits,item.title,notes.join(" · "));
    if(remote){
     const card=el("a",item.repo);
     card.href="https://huggingface.co/"+item.repo;card.rel="noreferrer noopener";card.target="_blank";
     const line=el("small");line.append(card,el("span"," · "+(item.license||tr("See model card","Model kartına bak"))));node.children[0].append(line)
    }
    if(model&&model.id===val("mediaModel")&&val("speechEngine")==="media"&&(scope.value!=="tr"||val("language")==="tr")){
     chip(node,tr("Selected","Seçili"));continue
    }
    if(present)chip(node,installed);
    else button(node,tr("Download","İndir"),()=>start(item,false,false)).disabled=lock;
    button(node,present?tr("Use model","Modeli kullan"):tr("Download & use","İndir ve kullan"),
     ()=>start(item,true,!!present),"whisperUse").disabled=lock
   }
   if(found.length>6)button(hits,expanded?tr("Show fewer","Daha az göster"):tr("Show all","Tümünü göster")+" · "+found.length,
    ()=>{expanded=!expanded;draw()},"whisperMore")
  }
  const speechPrefs=()=>[val("mediaModel"),val("speechEngine"),val("language"),val("compute"),val("appleEncoder")].join("\n");
  function report(text,bad=false){
   if(wrap.isConnected&&$("modal").open&&page==="download")message(text,bad);
   else notify(text,bad)
  }
  async function select(item,result,original,setTurkish){
   const model=setup.media.models.find(m=>m.id===result.path||m.key&&m.key===result.key);
   if(!model||!(model.cpu||model.gpu))throw Error(tr("Model installed. Rescan and check the speech runtime.","Model kuruldu. Tekrar tara ve konuşma motorunu kontrol et."));
   if(active()||workspaceBusy||job.meetingActive||job.captionSessions>0||speechPrefs()!==original)
    return report(tr("Installed. Choose Use model when your session ends.","Kuruldu. Oturum bitince Modeli kullan’a bas."));
   const settings={speech:"media",mediaModel:model.id};
   if(setTurkish&&!item.englishOnly)settings.language="tr";
   const compute=val("compute"),encoder=val("appleEncoder");
   if(item.englishOnly&&nonEnglishSpeech())
    return report(tr("Installed. Select English as the spoken language first.","Kuruldu. Önce konuşma dili olarak İngilizce seç."),true);
   if((compute==="cpu"&&!model.cpu)||(compute==="gpu"&&!model.gpu))settings.compute="auto";
   if((settings.compute||compute)!=="cpu"&&encoder==="coreml"&&!model.coreml)settings.appleEncoder="auto";
   if((settings.compute||settings.appleEncoder)&&!confirm(tr("This model needs Automatic device or encoder selection. Switch the incompatible setting to Automatic?","Bu modelde cihaz veya kodlayıcı ayarının Otomatik olması gerekiyor. Uyumsuz ayar Otomatik yapılsın mı?")))
    return report(tr("Installed. Current settings kept.","Kuruldu. Mevcut ayarlar korundu."));
   saveQueue=saveQueue.catch(()=>{}).then(async()=>{
    cfg=await api("preferences",{settings});
    $("speechEngine").value="media";$("mediaModel").value=model.id;
    if(settings.language)$("language").value=settings.language;
    if(settings.compute)$("compute").value=settings.compute;
    if(settings.appleEncoder)$("appleEncoder").value=settings.appleEncoder;
    pending=[];currentFields=[];paintDevices();render()
   });
   await saveQueue;
   report(tr("Selected for the next session","Sonraki oturum için seçildi")+" · "+model.name+(settings.language?" · Türkçe":""))
  }
  const bar=el("div"),title=el("strong"),meter=el("progress"),bytes=el("small");
  bar.append(title,meter,bytes);transfer.append(bar);
  let currentTransfer="";
  const cancel=button(transfer,tr("Cancel","İptal"),async()=>{
   cancel.disabled=true;
   try{await apiWhisper("cancel",{transferId:currentTransfer})}catch(e){cancel.disabled=false;throw e}
  });
  function showTransfer(data){
   transfer.hidden=!data.running;
   if(!data.running)return;
   meter.max=data.size||1;meter.value=data.received||0;
   const stages={checking:tr("Checking local files","Yerel dosyalar kontrol ediliyor"),downloading:tr("Downloading","İndiriliyor"),verifying:tr("Verifying SHA-256","SHA-256 doğrulanıyor")};
   title.textContent=(stages[data.stage]||tr("Preparing","Hazırlanıyor"))+" · "+data.file;
   meter.setAttribute("aria-label",title.textContent);
   bytes.textContent=size(data.received||0)+" / "+size(data.size);
   if(currentTransfer!==data.transferId){
    currentTransfer=data.transferId;cancel.disabled=false;body.scrollTop=0
   }
  }
  async function follow(data,item,apply,original,setTurkish){
   const id=data.transferId;
   while(data.running){
    showTransfer(data);
    await new Promise(resolve=>setTimeout(resolve,950));
    data=await apiWhisper("status");
    if(data.transferId!==id)throw Error(tr("Download changed. Rescan to see installed files.","İndirme değişti. Kurulu dosyaları görmek için tekrar tara."))
   }
   showTransfer(data);
   Object.assign(setup,await api("media"));paintDevices();
   if(data.stage==="cancelled")return report(tr("Download cancelled.","İndirme iptal edildi."));
   if(data.error)throw Error(data.error);
   if(!data.result)return;
   resolved.set(data.id,data.result.path);
   if(apply)await select(item,data.result,original,setTurkish);
   else report(tr("Ready to use","Kullanıma hazır")+" · "+data.file)
  }
  async function start(item,apply,present){
   if(lock||following)return;
   if(apply&&item.englishOnly&&nonEnglishSpeech())
    return message(tr("Select English as the spoken language first, or use Download to save the model for later.","Önce konuşma dili olarak İngilizce seç veya İndir ile modeli daha sonra kullanmak üzere kaydet."),true);
   const original=speechPrefs();
   const setTurkish=apply&&scope.value==="tr"&&supportsTurkish(item);
   const action=present?tr("Verify and select this file?","Dosya doğrulanıp seçilsin mi?"):
    apply?tr("Download, verify and select this speech model?","Konuşma modeli indirilip doğrulansın ve seçilsin mi?"):tr("Download and verify this speech model?","Konuşma modeli indirilip doğrulansın mı?");
   const destination=!present&&desktop&&setup.media.market?.storage?.path;
   if(!confirm([action,setTurkish?tr("Spoken language will be set to Turkish.","Konuşma dili Türkçe olarak ayarlanacak."):"",item.repo||"ggerganov/whisper.cpp",item.file+" · "+size(item.size),destination,item.license,"SHA-256 "+item.sha].filter(Boolean).join("\n")))return;
   following=true;inProgress=true;message(tr("Preparing Whisper…","Whisper hazırlanıyor…"));renderMarket();
   try{
    const data=await apiWhisper("install",{id:item.id,allowInstall:true,reuseOnly:present});
    message("");await follow(data,item,apply,original,setTurkish)
   }catch(e){report(e.message,true)}
   finally{following=false;inProgress=false;transfer.hidden=true;renderMarket()}
  }
  function update(disabled){
   lock=disabled;draw();
   // A second view can observe or cancel a transfer, but only its initiator saves the choice.
   if(!following&&setup.media.market?.busy&&!inProgress){
    following=true;
    apiWhisper("status").then(async data=>{
     if(data.running)await follow(data);
     else Object.assign(setup,await api("media"))
    }).catch(e=>report(e.message,true)).finally(()=>{transfer.hidden=true;renderMarket();following=false})
   }
  }
  return {panel,update}
 }
 function showPage(key){
  page=key;body.scrollTop=0;if(!inProgress)message("");renderMarket();
  if(page==="storage")return (storagePage==="outputs"?outputPanel:storage).check()
 }
 function renderMarket(){
  // Speech/translation installs have a separate status from local text models.
  notice.hidden=page==="discover"||!notice.textContent;
  const m=setup.media||{},list=m.models||[],a=m.translation||{},summary=m.market||{items:[]};
  const known=Object.keys(summary.files||{}),pairs=[...new Set([...(a.pairs||[]),...known])];
  const lock=inProgress||testing||summary.busy;
  if(currentFields.length)pending=currentFields.map(x=>x.value);
  currentFields=[];
  const auto=tr("Automatic","Otomatik");
  const ready=list.filter(model=>model.gpu||model.cpu);
  banner.replaceChildren();
  const intro=el("div");
  if(page==="storage")intro.append(el("b",tr("Storage","Depolama")),el("small",tr("Local or external drive","Dahili veya harici disk")));
  else intro.append(el("b",page==="discover"?tr("Local text models","Yerel metin modelleri"):tr("Speech & translation","Konuşma ve çeviri")),
   el("small",page==="discover"?tr("GGUF files and running servers","GGUF dosyaları ve çalışan sunucular"):ready.length+tr(ready.length===1?" speech model":" speech models"," konuşma modeli")+"  ·  "+pairs.length+tr(pairs.length===1?" language pair":" language pairs"," dil çifti")));
  banner.append(intro);
  if(page==="discover")button(banner,tr("Search Whisper","Whisper ara"),()=>{
   page="download";body.scrollTop=0;message("");renderMarket();pane.querySelector(".whisperTools input")?.focus()
  },"outline");
  const scan=button(banner,tr("Rescan","Tekrar tara"),async()=>{message("");liveResult=null;liveEngine=liveDevice="";marketResults.clear();startupFailures.clear();issue=null;await refresh()});
  scan.disabled=inProgress||testing;scan.hidden=page==="discover"||page==="storage";
  tabs.replaceChildren();
  for(const [key,title] of choices){
   const b=button(tabs,title,()=>showPage(key),"");
   b.setAttribute("aria-pressed",String(page===key))
  }
  pane.replaceChildren();
  if(desktop&&summary.storage?.path&&["installed","download","discover"].includes(page)){
   const problem=storageWarning(summary.storage);
   if(problem||page!=="installed"){
    const bar=el("div",null,"storageSummary");
    const detail=el("small",problem||tr("Download folder","İndirme klasörü")+" · "+summary.storage.path);
    bar.classList.toggle("unavailable",!!problem);bar.append(detail);
    button(bar,tr("Storage settings","Depolama ayarları"),()=>showPage("storage"),"");pane.append(bar)
   }
  }
  if(page==="storage"){
   const selector=el("div",null,"formats storageTargets");pane.append(selector);
   for(const [key,label] of [["models",tr("Models","Modeller")],["outputs",tr("Outputs","Çıktılar")]]){
    const b=button(selector,label,()=>{storagePage=key;return showPage("storage")},storagePage===key?"on":"");
    b.setAttribute("aria-pressed",String(storagePage===key))
   }
   if(!storage)storage=storageFolderPanel(wrap,"models",async()=>{
    // Drop cached GGUF results and download destinations when the drive changes.
    discovery=null;liveResult=null;liveEngine=liveDevice="";marketResults.clear();startupFailures.clear();issue=null;
    await refresh()
   });
   if(!outputPanel)outputPanel=storageFolderPanel(wrap,"outputs");
   pane.append(storagePage==="outputs"?outputPanel:storage);
   storage.update(lock);outputPanel.update(false)
  }else if(page==="installed"){
   const plan=hardwareAdvice(setup.gpu,m,direction,marketResults);
   const checked=liveResult?.result;
   if(checked&&a[checked.engine])plan.provider=checked.engine;
   const card=el("div",null,"deviceAdvice");
   const mib=x=>(x/1024).toFixed(1)+" GiB";
   const specs=[];
   if(plan.card)specs.push(plan.card.name+" · "+mib(plan.card.free)+" / "+mib(plan.card.total)+" VRAM");
   else specs.push(setup.gpu?.description||tr("VRAM unknown","VRAM bilinmiyor"));
   if(plan.memory.ram)specs.push((plan.memory.available!=null?mib(plan.memory.available)+" / ":"")+mib(plan.memory.ram)+(plan.memory.unified?tr(" unified memory"," birleşik bellek"):" RAM"));
   if(plan.memory.threads)specs.push(plan.memory.threads+tr(" threads"," iş parçacığı"));
   const pairName=direction.toUpperCase().replace("-"," → ");
   const status=plan.constrained?tr("Low free memory","Boş bellek az"):tr("Hardware suggestions","Donanım önerileri");
   card.append(el("strong",status),el("small",(plan.memory.unified?"":tr("Free / total · ","Boş / toplam · "))+specs.join(" · ")));
   const speechName=(plan.speech?.name||tr("Auto","Otomatik"))+(plan.speech?.coreml?" · Core ML + Metal":"");
   const transName=({argos:"Argos",nllb:"NLLB 600M",madlad:"MADLAD 400"})[plan.provider];
   card.append(el("div",tr("Speech · ","Konuşma · ")+speechName+"  /  "+pairName+" · "+(transName||tr("Test an offline model","Çevrimdışı bir modeli dene"))));
   const why=checked?tr("Three lines completed on ","Üç satır çevrildi · ")+checked.device.toUpperCase()+".":
    plan.constrained?tr("Choose a small CPU model to free GPU memory.","GPU belleğini boşaltmak için küçük bir CPU modeli seç."):
    plan.provider==="argos"?tr("Use Argos on CPU for this pair to leave room for speech.","Konuşmaya yer bırakmak için bu dil çiftinde Argos’u CPU’da kullan."):
    transName?tr("Verify the suggested model with Test before a live session.","Canlı oturumdan önce önerilen modeli Dene ile doğrula."):
    tr("Check failed tests or add a language pair in Get models.","Hatalı testleri kontrol et veya Model ekle’den bir dil çifti indir.");
   card.append(el("small",why+(plan.chat?tr(" · Chat estimate when idle · "," · Boştayken tahmini sohbet modeli · ")+plan.chat:"")));
   pane.append(card);
   livePanel(a,plan,lock);
   const grid=el("div",null,"marketGrid");pane.append(grid);
   const models=(english,preferred)=>{
    const entries=[["",auto]];
    for(const model of ready.filter(m=>!english||m.english)){
     const same=list.filter(x=>x.name===model.name).length>1;
     entries.push([model.id,speechModelName(model)+(model.coreml?" · Core ML":"")+(same?" · "+model.id.split(/[\\/]/).slice(-3,-1).join("/"):"")])
    }
    if(preferred&&!entries.some(([v])=>v===preferred))entries.push([preferred,tr("Unavailable · reselect","Bulunamadı · tekrar seç")]);
    return entries
   };
   const engine=field(grid,tr("Speech model","Konuşma modeli"),val("mediaModel"),models(false,val("mediaModel")));
   const compute=field(grid,tr("Speech device","Konuşma cihazı"),val("compute"),[["auto",auto],["gpu",tr("GPU only","Sadece GPU")],["cpu",tr("CPU only","Sadece CPU")]]);
   const provider=field(grid,tr("Subtitle translation","Altyazı çevirisi"),cfg.captionTranslator||"offline",
     [["offline",auto+" · "+tr("Offline","Çevrimdışı")],["whisper","Whisper → EN"],["argos","Argos"],["nllb","NLLB 600M"],["madlad","MADLAD 400"],["local",tr("Desktop API · local server","Masaüstü API · yerel sunucu")]]);
   const english=field(grid,tr("Whisper → English","Whisper → İngilizce"),cfg.englishModel||"",models(true,cfg.englishModel));
   const hint=el("p");pane.append(hint);
   function explain(){
    const tag=provider.value;
    hint.textContent=tag==="local"?tr("Uses the server in your desktop settings. It may forward subtitle text.","Masaüstünde seçtiğin sunucuyu kullanır. Sunucu metni aktarabilir."):
      tag==="whisper"?tr("Multilingual Whisper translates speech to English only.","Çok dilli Whisper konuşmayı yalnızca İngilizceye çevirir."):
      tag!=="offline"&&!a[tag]?tr("Missing model or runtime. Check Get models.","Model veya motor eksik. Model ekle bölümünü kontrol et."):
      tr("These are the extension defaults. You can override them per browser in AI · Sync.","Bunlar eklentinin varsayılanları. Tarayıcıda AI · Senk. ile farklı bir model seçebilirsin.")
   }
   explain();provider.onchange=explain;
   const preset=field(grid,tr("Model profile","Model profili"),cfg.performance||"auto",profiles);
   const apple=plan.memory.unified?field(grid,tr("Apple speech encoder","Apple ses kodlayıcı"),val("appleEncoder"),
    [["auto",auto],["coreml","Core ML + Metal"],["metal",tr("Metal only","Yalnız Metal")]]):null;
   currentFields=[engine,compute,provider,english,preset,...(apple?[apple]:[])];
   currentFields.forEach((f,i)=>{if(pending[i]!=null&&Array.from(f.options||[]).some(x=>x.value===pending[i]))f.value=pending[i];f.disabled=lock});
   explain();
   preset.onchange=()=>{engine.value="";english.value=""};
   button(card,tr("Fill suggested settings","Önerilen ayarları doldur"),()=>{
    if(apple)apple.value="auto";
    engine.value=plan.speech?.id||"";compute.value=plan.compute;
    provider.value=plan.provider;preset.value=plan.profile;english.value="";
    explain();
    message(tr("Review and click Use selected models to save. Brave text device is separate.","Kontrol edip Seçili modelleri kullan ile kaydet. Brave metin cihazı ayrı ayarlanır."))
   }).disabled=lock||(!plan.speech&&!transName);
   const save=button(pane,tr("Use selected models","Seçili modelleri kullan"),async()=>{
    const chosen=ready.find(m=>m.id===engine.value);
    if(chosen&&/\.en[.-]/i.test(chosen.name)&&nonEnglishSpeech())return message(tr("Select English as the spoken language or choose a multilingual model.","Konuşma dili olarak İngilizce veya çok dilli bir model seç."),true);
    if(engine.value&&!chosen)return message(tr("Rescan and select an available speech model.","Tekrar tara ve kullanılabilir bir konuşma modeli seç."),true);
    if(compute.value!=="auto"&&!(chosen?[chosen]:ready).some(m=>m[compute.value]))return message(tr("Choose a compatible device or install a runtime.","Uyumlu bir cihaz seç veya motor kur."),true);
    if(english.value&&!ready.some(m=>m.english&&m.id===english.value))return message(tr("Select multilingual Whisper.","Çok dilli Whisper seç."),true);
    if(["argos","nllb","madlad"].includes(provider.value)&&!a[provider.value])return message(tr("Translation model unavailable.","Çeviri modeli kullanılamıyor."),true);
    if(provider.value==="local"&&!val("model").trim())return message(tr("Choose a model in your local server settings first.","Önce yerel sunucu ayarlarından bir model seç."),true);
    if(apple?.value==="coreml"&&compute.value!=="cpu"&&(!ready.some(m=>m.coreml)||chosen&&!chosen.coreml||english.value&&!ready.some(m=>m.id===english.value&&m.coreml)))
     return message(tr("Select a model marked Core ML or use Auto.","Core ML işaretli model veya Otomatik seç."),true);
    if(apple)$("appleEncoder").value=apple.value;
    $("mediaModel").value=engine.value;$("compute").value=compute.value;$("performance").value=preset.value;
    if(ready.length)$("speechEngine").value="media";
    await saveQueue.catch(()=>{});
    cfg=await api("preferences",{settings:{...preferences(),englishModel:english.value,captionTranslator:provider.value}});
    paintDevices();render();message(tr("Saved for the next caption session.","Sonraki altyazı oturumu için kaydedildi."))
   },"primary");
   save.disabled=lock;
   const speech=el("details",null,"marketSpeech");
   speech.open=speechOpen;
   speech.ontoggle=()=>{if(speech.isConnected)speechOpen=speech.open};
   speech.append(el("summary",tr("Speech models on disk","Bilgisayardaki konuşma modelleri")+" · "+list.length));
   pane.append(speech);
   if(!list.length)speech.append(el("p",tr("No local Whisper models yet.","Henüz yerel Whisper modeli yok.")));
   for(const model of list){
    const r=row(speech,model.name,model.id.replace(setup.home,"~"));
    const kinds=[model.cpu&&"CPU",model.gpu&&tr("GPU candidate","GPU adayı")].filter(Boolean);
    if(!kinds.length&&model.kind==="ct2"){
     chip(r,tr("Runtime missing","Motor eksik"),false);
     button(r,tr("Enable","Etkinleştir"),()=>install("faster-whisper-runtime")).disabled=lock
    }else chip(r,kinds.join(" / ")||tr("Runtime missing","Motor eksik"),!!kinds.length);
    modelIssue(r,"faster-whisper-runtime")
   }
   section(tr("Translation diagnostics","Çeviri tanılama"));
   const tests=pairs.filter(k=>a.pairs?.includes(k)&&/^(en|tr|fr|de)-/.test(k)).map(k=>[k,...k.split("-"),"argos"]);
   for(const name of ["nllb","madlad"])if(a[name])tests.push([name,...direction.split("-"),name]);
   const outcome=id=>{
    const item=marketResults.get(id);
    return item&&(!["nllb","madlad"].includes(id)||item.direction===direction)&&item.mode===testMode?item:null
   };
   const passed=tests.filter(([id])=>outcome(id)?.ok).length;
   const failed=tests.filter(([id])=>outcome(id)?.failed);
   const counts=el("div",null,"testCounts");
   for(const [id,title,n] of [["all",tr("Available","Mevcut"),tests.length],["ok",tr("Passed","Başarılı"),passed],["failed",tr("Needs attention","Kontrol et"),failed.length],["new",tr("Untested","Denenmedi"),tests.length-passed-failed.length]]){
    const b=button(counts,title+" · "+n,()=>{filter=id;renderMarket()},"outline");
    b.setAttribute("aria-pressed",String(filter===id));b.disabled=lock
   }
   pane.append(counts);
   const visible=id=>filter==="all"||filter==="new"&&!outcome(id)||!!outcome(id)?.[filter];
   const tools=el("div",null,"testTools");pane.append(tools);
   const mode=field(tools,tr("Test mode","Deneme modu"),testMode,[["auto",tr("Auto","Otomatik")],["cpu",tr("CPU only","Sadece CPU")],["gpu",tr("GPU only","Sadece GPU")],["compare",tr("Compare CPU vs GPU","CPU ve GPU karşılaştır")]]);
   mode.onchange=()=>{testMode=mode.value;filter="all";renderMarket()};mode.disabled=lock;
   const pair=field(tools,"NLLB · MADLAD",direction,directions.map(v=>[v,v.toUpperCase().replace("-"," → ")]));
   pair.disabled=lock;pair.onchange=()=>{direction=pair.value;filter="all";liveEngine=liveDevice="";liveResult=null;renderMarket()};
   button(tools,testing?tr("Stop after this test","Bu testten sonra dur"):(filter==="failed"?tr("Retry failed","Hatalıları dene")+" · "+failed.length:tr("Test all","Tümünü dene")+" · "+tests.length),async()=>{
    if(testing){stopTests=true;return}
    const batch=filter==="failed"?failed:tests;
    testing=true;stopTests=false;filter="all";
    try{for(const [i,t] of batch.entries()){
     if(stopTests||active()||!wrap.isConnected)break;
     progress=(i+1)+" / "+batch.length+" · "+t[0].toUpperCase();
     await testTranslation(...t)
    }}
    finally{testing=false;progress="";renderMarket()}
   },"outline").disabled=!testing&&(!(filter==="failed"?failed:tests).length||lock||active());
   button(tools,tr("Old runtimes","Eski motorlar"),async()=>{
    const r=await api("market-install",{id:"inspect-repairs"});
    if(!r.count)return message(tr("No retired runtimes.","Eski motor yok."));
    if(confirm(r.count+" · "+Math.ceil(r.bytes/1048576)+" MiB — "+tr("Delete unused private repairs?","Kullanılmayan özel onarımlar silinsin mi?"))){
     await api("market-install",{id:"clean-repairs",confirmed:true});message(tr("Cleaned.","Temizlendi."))
    }
   }).disabled=lock||active();
   pane.append(el("small",tr("Tests only. Total includes startup and model loading. — means unavailable.","Yalnız testler için. Toplam süre açılışı ve model yüklemeyi içerir. — ölçüm alınamadığını gösterir.")));
   if(progress)pane.append(el("div",progress,"testProgress"));
   if(filter!=="all"&&!tests.some(([id])=>visible(id)))pane.append(el("p",tr("No matching tests.","Bu filtrede sonuç yok.")));
   if(filter==="all"&&a.whisperEnglish)chip(row(pane,"Whisper → EN",tr("Uses multilingual speech weights","Çok dilli ses modelini paylaşır")),installed);
   for(const key of pairs){
    if(!visible(key)||filter!=="all"&&!tests.some(t=>t[0]===key))continue;
    const good=a.pairs?.includes(key);
    const r=row(pane,"Argos · "+key.toUpperCase().replace("-"," → "),summary.files[key]?.replace(setup.home,"~")||"Media Center");
    if(good){chip(r,tr("Detected","Bulundu"));const [source,target]=key.split("-");if(["tr","en","de","fr"].includes(source))button(r,tr("Test","Dene"),()=>testTranslation(key,source,target,"argos")).disabled=lock||active()}else button(r,tr("Enable","Etkinleştir"),()=>install("translation-runtime")).disabled=lock;
    modelIssue(r,good?key:"translation-runtime")
   }
   for(const name of ["nllb","madlad"]){
    if(!visible(name)||filter!=="all"&&!a[name])continue;
    const model=(summary.neural||[]).find(x=>x.id===name);
    const r=row(pane,name==="nllb"?"NLLB 600M":"MADLAD 400",model?.path||tr("Not downloaded","İndirilmedi"));
    if(a[name]){chip(r,tr("Detected","Bulundu"));button(r,tr("Test","Dene"),()=>testTranslation(name,...direction.split("-"),name)).disabled=lock||active()}else button(r,model?.path?tr("Enable","Etkinleştir"):tr("Download","İndir"),()=>install(name)).disabled=lock;
    if(model?.path)button(r,tr("Diagnose","Tanıla"),()=>diagnose(name)).disabled=lock||active();
    modelIssue(r,name)
   }
   if(!pairs.length&&!a.whisperEnglish&&!a.nllb&&!a.madlad)pane.append(el("p",tr("Choose a language pair in Get models.","Model ekle bölümünden dil çifti seç.")))
  }else if(page==="download"){
   if(!whisper)whisper=whisperCatalog();
   pane.append(whisper.panel);whisper.update(lock);
   section(tr("Offline translation · Argos","Çevrimdışı çeviri · Argos"));
   for(const item of summary.items.filter(i=>!i.speech)){
    const r=row(pane,item.title,item.installed?tr("Found locally","Bilgisayarda bulundu"):item.mb+" MB · Argos Open Tech");
    if(item.installed&&item.ready)chip(r,installed);
    else button(r,item.installed?tr("Enable","Etkinleştir"):tr("Download","İndir"),()=>install(item.id)).disabled=lock
   }
   pane.append(el("p",tr("First-time Argos setup also installs a private Python runtime for translation. German and Turkish can translate via English when both pairs are available.","İlk Argos kurulumunda çeviri için özel Python ortamı da hazırlanır. Gerekli iki çift kuruluysa Türkçe ve Almanca arasında İngilizce üzerinden çeviri yapılır.")))
  }else if(page==="discover"){
   if(!discovery)discovery=modelDiscoveryPanel(row,chip);
   pane.append(discovery);discovery.resume()
  }else if(page==="chat"){
   section(tr("Connected cloud models","Bağlı bulut modelleri"));
   if(!workspaceCloudModels.length)pane.append(el("p",tr("Connect an account or API key. Available models can be selected in Assistant, File Queue, Translation and Creation Studio.","Hesap veya API anahtarı bağla. Kullanılabilir modeller Asistan, Dosya kuyruğu, Çeviri ve Üretim stüdyosunda seçilebilir.")));
   for(const model of workspaceCloudModels){
    const r=row(pane,model.label,tr("Available this desktop session","Bu masaüstü oturumunda kullanılabilir"));
    button(r,tr("Use in Assistant","Asistanda kullan"),()=>{refreshAssistantModels("cloud:"+model.id);message(model.label)});
    button(r,tr("Remove","Kaldır"),()=>{removeWorkspaceCloud(model.id);renderMarket()})
   }
   button(pane,tr("Connect cloud model","Bulut modeli bağla"),()=>openCloudConnector(id=>{
    if(id)refreshAssistantModels("cloud:"+id);renderMarket()
   }),"outline");
   section(tr("Local model server","Yerel model sunucusu"));
   const port=field(pane,tr("Port","Port"),val("port"));
   const key=field(pane,tr("API key (optional)","API anahtarı (isteğe bağlı)"),val("key"));key.type="password";
   const list=el("div");pane.append(list);
   button(pane,tr("Discover all models","Tüm modelleri tara"),async()=>{
    list.replaceChildren();let models=await api("catalog",{provider:"local",port:Number(port.value),key:key.value});
    message(models.length+tr(" models returned by the server."," model sunucudan döndü."));
    for(const m of models){
     const r=row(list,m.label,m.id);
     button(r,m.embedding?tr("Embedding model","Embedding modeli"):tr("Use","Kullan"),async()=>{
      if(m.embedding){$("embedding").value=m.id;return message(tr("Embedding model selected.","Embedding modeli seçildi."))}
      $("port").value=port.value;$("key").value=key.value;$("model").value=m.id;
      populateModelPicker("modelChoices","model",models);refreshAssistantModels("local");await persist();message(m.id)
     })
    }
   },"primary");
  }else{
   section(tr("Detected hardware","Algılanan donanım"));
   const kinds=[...new Set([...(m.cudaWorker?["CUDA · Faster Whisper"]:[]),...(m.accelerators||[]).map(k=>k==="Auto"?"Whisper CLI":k)])];
   row(pane,setup.gpu?.description||tr("No GPU identified","GPU algılanmadı"),tr("Device scan","Donanım taraması"));
   row(pane,kinds.join(" / ")||tr("No GPU runtime found","GPU motoru bulunamadı"),tr("Installed speech backends","Kurulu konuşma motorları"));
   if(setup.gpu?.memory?.unified){
    const paired=ready.filter(model=>model.coreml).map(model=>model.name);
    row(pane,"Core ML + Metal",paired.length?paired.join(" · ")+" — "+tr("macOS chooses Neural Engine or CPU for encoding. Metal handles decoding. First use may take longer.","Ses kodlamada Neural Engine veya CPU seçimini macOS yapar. Çözümleme Metal ile yapılır. İlk başlatma uzun sürebilir."):tr("No matching encoder. Auto will try Metal.","Eşleşen kodlayıcı yok. Otomatik mod Metal’i dener."));
    row(pane,"NLLB · MADLAD",tr("Use GPU only in translation tests to verify PyTorch MPS on this Mac.","Bu Mac’te PyTorch MPS desteğini doğrulamak için çeviri testlerinde Sadece GPU seç."));
   }
   section(tr("Verify speech acceleration","Konuşma hızlandırmasını doğrula"));
   const pick=val("mediaModel");
   const verify=(english)=>{
    const selected=english?(cfg.englishModel||ready.find(m=>m.id===pick&&m.english)?.id||""):pick;
    const model=ready.find(m=>m.id===selected);
    const title=english?tr("English captions","İngilizce altyazı"):tr("Speech recognition","Konuşma tanıma");
    const detail=english?tr("Turkish → English · 3-second caption settings","Türkçe → İngilizce · 3 saniyelik altyazı ayarları"):tr("Synthetic audio · No microphone","Yapay ses · Mikrofon kullanılmaz");
    const r=row(pane,title+" · "+(model?.name||auto),detail);
    const test=button(r,english?tr("Test EN","EN dene"):tr("Test GPU","GPU’yu dene"),async()=>{
     if(inProgress)return;
     inProgress=true;message(tr("Testing ","Deneniyor · ")+title+"…");renderMarket();
     try{
      const result=await api("test-gpu",{settings:preferences(),english});
      if(!result.gpu_verified&&!result.cuda_tested)throw Error(tr("No verified GPU","GPU doğrulanamadı"));
      message(title+" · "+(result.backend||result.accelerator||"CUDA")+tr(" confirmed on test audio."," test sesiyle doğrulandı."))
     }catch(e){message(e.message,true)}
     finally{inProgress=false;renderMarket()}
    });
    test.disabled=lock||!ready.some(m=>m.gpu&&(!english||m.english)&&(!selected||m.id===selected));
    if(test.disabled&&!lock)r.querySelector("small").textContent=english?tr("Select multilingual Whisper and install a GPU backend.","Çok dilli Whisper seç ve GPU motoru kur."):tr("Install a GPU backend or select a compatible model.","GPU motoru kur veya uyumlu model seç.")
   };
   verify(false);verify(true);
   if(summary.gpuBuild){
    const build=row(pane,tr("Linux GPU backend","Linux GPU motoru"),tr("Tries installed CUDA tools, then Vulkan. Keeps existing models and drivers.","Önce kurulu CUDA araçlarını, sonra Vulkan’ı dener. Model ve sürücüleri korur."));
    button(build,tr("Build","Derle"),()=>install("gpu-runtime")).disabled=lock
   }
   pane.append(el("p",tr("Automatic falls back to CPU. GPU only reports a failure if the model cannot use an accelerator. Brave has a separate text translation device.","Otomatik mod gerekirse CPU’ya geçer. Sadece GPU seçildiğinde hızlandırma başarısız olursa hata gösterilir. Brave’de metin çevirisinin cihazı ayrı seçilir.")))
  }
 }
 message("");
 if(desktop&&initial==="outputs")return showPage("storage");
 renderMarket();
 // Refresh free memory on open without delaying the initial render.
 if(wrap.isConnected)refresh().catch(()=>message(tr("Hardware scan failed. Rescan to retry.","Donanım taranamadı. Tekrar tara ile yeniden dene."),true))
}
