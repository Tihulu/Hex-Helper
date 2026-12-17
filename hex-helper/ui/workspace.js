// SPDX-License-Identifier: AGPL-3.0-only
// Authenticated desktop workflows. Explicitly selected local files only.
let workspaceBusy=false;
const workspaceCloudModels=[];
let workspaceModelSerial=0,localWorkspaceCatalog={port:0,items:[]};
function registerWorkspaceCloud(args){
 const p=args.provider;
 const prior=workspaceCloudModels.find(x=>x.args.provider===p&&x.args.model===args.model&&x.args.profile===args.profile&&x.args.project===args.project);
 const entry={id:prior?.id||String(++workspaceModelSerial),args:{...args},label:remoteHosts[p]+" · "+args.model};
 if(prior)workspaceCloudModels.splice(workspaceCloudModels.indexOf(prior),1,entry);else workspaceCloudModels.push(entry)
 return entry.id
}
function removeWorkspaceCloud(id){
 const i=workspaceCloudModels.findIndex(x=>x.id===id);if(i>=0)workspaceCloudModels.splice(i,1)
}
function forgetWorkspaceAccount(provider,profile){
 for(const entry of [...workspaceCloudModels])if(entry.args.provider===provider&&(provider!=="chatgpt"||entry.args.profile===profile))removeWorkspaceCloud(entry.id)
}
function populateModelPicker(selectId,inputId,entries){
 const select=$(selectId),input=$(inputId),prior=input.value;
 if(selectId==="modelChoices")localWorkspaceCatalog={port:Number(val("port")),items:entries.filter(m=>!m.embedding)};
 select.replaceChildren(new Option(tr("Choose a discovered model…","Bulunan modeli seç…"),""));
 for(const m of entries)select.add(new Option((m.label||m.id)+(m.embedding?" · embedding":""),m.id));
 select.hidden=!entries.length;
 select.value=entries.some(m=>m.id===prior)?prior:"";
 select.onchange=()=>{if(select.value){input.value=select.value;input.dispatchEvent(new Event("change"))}};
}
const profiles=[["auto","Automatic"],["light","Light"],["medium","Medium"],["performance","Performance"]];
const langs=[["en","English"],["tr","Türkçe"],["de","Deutsch"],["fr","Français"],["es","Español"],["it","Italiano"],["nl","Nederlands"],["pl","Polski"],["pt","Português"],["ru","Русский"],["ar","العربية"],["ja","日本語"],["ko","한국어"],["zh","中文"],["hi","हिन्दी"],["uk","Українська"],["sv","Svenska"],["da","Dansk"],["fi","Suomi"],["el","Ελληνικά"],["cs","Čeština"],["ro","Română"],["hu","Magyar"],["id","Indonesia"],["vi","Tiếng Việt"],["th","ไทย"],["sk","Slovenčina"],["bg","Български"],["hr","Hrvatski"],["sr","Српски"],["ca","Català"],["he","עברית"]];
const engines=[["offline","Automatic · Offline"],["argos","Argos"],["nllb","NLLB 600M"],["madlad","MADLAD 400"]];
const speechCodes="en tr de fr es it nl pl pt ru uk ar ja ko zh hi sv da fi el cs ro hu sk bg hr sr ca he id vi th ms ta no ur lt la mi ml cy te fa lv bn az sl kn et mk br eu is hy ne mn bs kk sq sw gl mr pa si km sn yo so af oc ka be tg sd gu am yi lo uz fo ht ps tk nn mt sa lb my bo tl mg as tt haw ln ha ba jw su yue".split(" ");
function languageChoices(){
 const names=new Intl.DisplayNames([language],{type:"language"});
 return [["auto",tr("Auto-detect","Otomatik algıla")],...speechCodes.map(code=>[code,langs.find(([id])=>id===code)?.[1]||names.of(code)||code])]
}
function workspaceSection(parent,title,hint=""){
 const box=el("section",null,"workspaceSection");box.append(el("h3",title));if(hint)box.append(el("p",hint));parent.append(box);return box
}
function speechFields(parent,initial={},includeLanguage=true){
 const grid=el("div",null,"workspaceGrid");parent.append(grid);
 const source=includeLanguage?field(grid,tr("Spoken language","Konuşma dili"),initial.language||val("language")||"auto",languageChoices()):null;
 const modelOptions=()=>[["",tr("Automatic · installed models","Otomatik · kurulu modeller")],...(setup.media?.models||[]).map(m=>[m.id,m.name+" · "+([m.gpu&&"GPU",m.cpu&&"CPU"].filter(Boolean).join(" / ")||tr("Runtime missing","Motor eksik"))])];
 const selected=initial.mediaModel??val("mediaModel"),choices=modelOptions();
 if(selected&&!choices.some(([id])=>id===selected))choices.push([selected,tr("Unavailable","Kullanılamıyor")]);
 const model=field(grid,tr("Whisper model","Whisper modeli"),selected,choices);
 const performance=field(grid,tr("Model profile","Model profili"),initial.performance||val("performance")||"auto",profiles);
 const compute=field(grid,tr("Compute","İşlemci"),initial.compute||val("compute")||"auto",[["auto",tr("Automatic","Otomatik")],["gpu",tr("GPU only","Sadece GPU")],["cpu",tr("CPU only","Sadece CPU")]]);
 button(parent,tr("Refresh installed Whisper models","Kurulu Whisper modellerini yenile"),async()=>{
  const fresh=await api("media");setup.media=fresh.media;setup.gpu=fresh.gpu;
  const prior=model.value,opts=modelOptions();model.replaceChildren(...opts.map(([id,label])=>new Option(label,id)));
  if(prior&&!opts.some(([id])=>id===prior))model.add(new Option(tr("Unavailable","Kullanılamıyor"),prior));
  model.value=prior
 });
 performance.onchange=()=>{model.value=""};
 return {source,model,performance,compute,settings:()=>({language:source?.value||"auto",mediaModel:model.value,performance:performance.value,compute:compute.value,speech:"media"})}
}
function localOptions(){
 const current=val("model").trim(),items=localWorkspaceCatalog.port===Number(val("port"))?localWorkspaceCatalog.items:[];
 const out=[];
 if(current)out.push(["local:"+current,tr("Local · ","Yerel · ")+current]);
 for(const m of items)if(!out.some(([id])=>id==="local:"+m.id))out.push(["local:"+m.id,tr("Local · ","Yerel · ")+(m.label||m.id)]);
 return out
}
function modelPicker(parent,label,kind,initial){
 const fallback=kind==="document"?[["offline",tr("Offline extractive summary","Çevrimdışı cümle seçkisi")]]:kind==="batchTranslation"?[["none",tr("No translation","Çeviri yok")],...engines]:engines;
 const connectValue="cloud-connect";
 const options=()=>[...fallback,[connectValue,tr("Cloud model · Connect / choose…","Bulut modeli · Bağla / seç…")],
  ...workspaceCloudModels.map(m=>["cloud:"+m.id,tr("Cloud · ","Bulut · ")+m.label]),...localOptions()];
 const preferred=initial||(kind==="document"&&val("model")?"local:"+val("model"):(kind==="batchTranslation"?"none":"offline"));
 const valid=(v,list)=>v!==connectValue&&list.some(([id])=>id===v);
 const select=field(parent,label,valid(preferred,options())?preferred:fallback[0][0],options());
 let committed=select.value;
 const refresh=(selected=select.value)=>{
  const list=options();select.replaceChildren(...list.map(([id,label])=>new Option(label,id)));
  select.value=committed=valid(selected,list)?selected:fallback[0][0];picker.onUpdate?.()
 };
 const picker={select,refresh,resolve:()=>{
  const v=select.value;
  if(!valid(v,options()))throw Error(tr("Choose an available model first.","Önce kullanılabilir bir model seç."));
  if(v.startsWith("cloud:")){
   const m=workspaceCloudModels.find(m=>m.id===v.slice(6));if(!m)throw Error(tr("Connect a cloud model first.","Önce bulut modeli bağla."));
   return {engine:"cloud",model:{...m.args},label:m.label}
  }
  if(v.startsWith("local:")){
   const model={...localArgs(),model:v.slice(6)};if(!model.model)throw Error(tr("Select a local chat model.","Yerel sohbet modeli seç."));
   return {engine:"local",model,label:"Local · "+model.model}
  }
  return {engine:v,model:{provider:"offline"},label:v}
 }};
 select.onchange=async()=>{
  if(select.value!==connectValue){committed=select.value;picker.onUpdate?.();return}
  // A connector action is not a model: keep the current selection on dismissal.
  const prior=committed;
  select.value=prior;
  try{await openCloudConnector(id=>{
   refresh(id?"cloud:"+id:prior);picker.refreshPeers?.()
  })}catch(e){failure(e)}
 };
 return picker
}
function workspaceModelActions(parent,pickers){
 const row=el("div",null,"workspaceActions");parent.append(row);
 const status=el("p");status.setAttribute("role","status");parent.append(status);
 const updateStatus=()=>{
  const n=workspaceCloudModels.length;
  status.textContent=n?n+tr(" cloud model(s) available · choose one in the model list."," bulut modeli kullanılabilir · model listesinden seç."):
   tr("No cloud model connected. Choose Cloud model to connect an account or API key.","Bağlı bulut modeli yok. Hesap veya API anahtarı bağlamak için Bulut modeli seç.");
 };
 const refresh=()=>{pickers.forEach(p=>p.refresh());updateStatus()};
 for(const p of pickers)p.refreshPeers=()=>{pickers.filter(other=>other!==p).forEach(other=>other.refresh());updateStatus()};
 updateStatus();
 button(row,tr("Connect cloud model","Bulut modeli bağla"),()=>openCloudConnector(id=>{
  if(id&&pickers.length===1){pickers[0].refresh("cloud:"+id);updateStatus()}else refresh()
 }));
 button(row,tr("Discover local models","Yerel modelleri tara"),async()=>{
  const args=localArgs(),items=await api("catalog",args);
  localWorkspaceCatalog={port:args.port,items:items.filter(m=>!m.embedding)};refresh();
  notify(localWorkspaceCatalog.items.length+tr(" text models found"," metin modeli bulundu"))
 });
}
function approveWorkspace(plans,scope){
 const chosen=plans.filter(p=>p&&["cloud","local"].includes(p.engine));
 if(!chosen.length)return true;
 return confirm(tr("Send transcribed/text content for ","Metni şu iş için gönder: ")+scope+"?\n\n"+chosen.map(p=>p.label).join("\n")+"\n\n"+tr("Audio remains local. Cloud providers may store text and charge; local servers may relay it. No other source is sent.","Ses yerelde kalır. Bulut sağlayıcıları metni saklayabilir ve ücret alabilir; yerel sunucu metni aktarabilir. Başka kaynak gönderilmez."))
}
function textChunks(text,limit=4000){
 const points=Array.from(text),out=[];
 for(let i=0;i<points.length;){
  let end=Math.min(i+limit,points.length);
  if(end<points.length){
   const boundary=points.lastIndexOf("\n",end-1);
   if(boundary>i+limit/2)end=boundary+1;
   else for(let j=end-1;j>i+limit/2;j--)if(/\s/.test(points[j])){end=j+1;break}
  }
  out.push(points.slice(i,end).join(""));i=end
 }
 return out
}
async function translateWorkspace(text,source,target,plan,performance,cancel=()=>false){
 if(!text.trim())throw Error(tr("No text to translate.","Çevrilecek metin yok."));
 const chunks=textChunks(text,plan.engine==="cloud"||plan.engine==="local"?4000:20000),results=[];
 let last;
 for(const chunk of chunks){
  if(cancel())throw Error(tr("Cancelled","İptal edildi"));
  if(!chunk.trim())continue;
  last=await api("translate-text",{...plan.model,allowCloud:plan.engine==="cloud",text:chunk,source,target,engine:plan.engine,performance});
  results.push(last.text)
 }
 if(cancel())throw Error(tr("Cancelled","İptal edildi"));
 return {text:results.join("\n"),engine:last?.engine||plan.engine,source:last?.source||source}
}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
function textArea(parent,label,value="",rows=5){
 const wrap=el("label",label),node=el("textarea");node.rows=rows;node.value=value;wrap.append(node);parent.append(wrap);return node
}
async function transcript(id){
 let after=0, lines=[];
 for(let i=0;i<1000;i++){
  const result=await api("read",{id,after});
  for(const r of result.rows||[]){after=r.seq;if(r.kind==="speech")lines.push(r.text)}
  if(!result.more)return lines.join("\n");
 }
 throw Error(tr("Transcript exceeds the batch limit.","Metin kuyruk sınırını aştı."))
}
async function awaitSession(id,cancel=()=>false){
 let stopped=false;
 for(;;){
  if(cancel()&&!stopped){stopped=true;await api("stop");}
  const job=await api("status");
  if(job.id!==id)throw Error(tr("Session changed.","Oturum değişti."));
  if(["done","error","interrupted"].includes(job.state)){
   if(job.state!=="done"||stopped)throw Error(job.error||tr("Session stopped or failed.","Oturum durdu veya başarısız oldu."));
   return transcript(id)
  }
  await wait(400)
 }
}
async function importMedia(path,settings,cancel){
 if((await api("status")).busy)throw Error(tr("Stop the active session before importing.","İçe aktarmadan önce etkin oturumu durdur."));
 const job=await api("start",{ui:true,file:path,settings:{...settings,title:"",fmt:"txt",speech:"media"},buffer:0});
 return await awaitSession(job.id,cancel)
}
function localArgs(){return {provider:"local",port:Number(val("port")),model:val("model"),key:val("key")}}
async function makeBatchDocument(text,title,settings,output,lang,folder,model,cancel,notice){
 if(!text.trim())throw Error(tr("No speech detected.","Konuşma algılanmadı."));
 const intent=output==="all"?"report":output;
 const input=await api("prepare",{title,source:text,guidance:"",output:intent,enhancements:output==="all"?["slides","interactive"]:output==="slides"?["slides"]:output==="web"?["interactive"]:[]});
 const r=await api("compose",{...input,...model,allowCloud:model.provider in remoteHosts,size:5,mode:"general",lang});
 for(;;){
  if(cancel()){await api("production",{...r,cancel:true});throw Error(tr("Cancelled","İptal edildi"))}
  const s=await api("production",r);
  if(s.state==="error")throw Error(s.message);
  if(s.state==="ready"){
   if(!s.draft)throw Error(tr("Model returned unstructured text. Open saved transcript in Creation studio.","Model yapılandırılmış çıktı vermedi. Kaydedilen metni üretim stüdyosunda aç."));
   for(const format of output==="all"?["brief","report","slides"]:[output]){
    if(cancel())break;
    const saved=await api("publish-file",{draft:s.draft,folder,name:title,format,evidence:true,theme:"ink"});
    notice(saved.path)
   }
   return
  }
  await wait(650)
 }
}
function openBatch(saved={}){
 if(workspaceBusy)return notify(tr("A workspace task is running.","Bir çalışma görevi sürüyor."));
 const root=dialog(tr("File queue","Dosya kuyruğu"));
 const box=el("fieldset",null,"workspaceForm");root.append(box);
 const filesBox=workspaceSection(box,tr("Files","Dosyalar"),tr("Add local audio or video files, one path per line. Files are processed sequentially; originals are untouched.","Yerel ses veya video dosyalarını satır başına bir yol olarak ekle. Dosyalar sırayla işlenir; kaynak dosyalar değişmez."));
 const paths=textArea(filesBox,tr("File paths","Dosya yolları"),saved.paths||"",4);
 const speech= speechFields(workspaceSection(box,tr("Transcription · local Whisper","Deşifre · yerel Whisper"),tr("Automatic language detection or force the spoken language. Audio stays on this device.","Otomatik dil algılama veya konuşma dilini elle seç. Ses cihazda kalır.")),saved.speech||{});
 const translateBox=workspaceSection(box,tr("Translation · optional","Çeviri · isteğe bağlı"),tr("Save a translated copy and use it as document source. The original transcript remains in History.","Çevrilmiş kopyayı kaydet ve belge kaynağı olarak kullan. Asıl deşifre geçmişte kalır."));
 const translator=modelPicker(translateBox,tr("Translation engine / model","Çeviri motoru / modeli"),"batchTranslation",saved.translator);
 const translationTarget=field(translateBox,tr("Translation target","Çeviri hedefi"),saved.translationTarget||"en",langs);
 const docs=workspaceSection(box,tr("Documents","Belgeler"));
 const grid=el("div",null,"workspaceGrid");docs.append(grid);
 const mode=field(grid,tr("Grouping","Gruplama"),saved.mode||"separate",[["separate",tr("One output per file","Her dosyaya ayrı çıktı")],["combined",tr("Combine all transcripts","Tüm metinleri birleştir")]]);
 const output=field(grid,tr("Output","Çıktı"),saved.output||"all",[["transcript",tr("Transcripts only","Yalnız metin")],["brief",tr("Summary (TXT)","Özet (TXT)")],["report","Word"],["slides","PowerPoint"],["web","HTML"],["all",tr("Summary + report + slides","Özet + rapor + sunum")]]);
 const target=field(grid,tr("Document language","Belge dili"),saved.target||cfg.documentLanguage||"en",langs.slice(0,5).concat([["auto",tr("Original","Kaynak dili")]]));
 const folder=field(docs,tr("Destination","Hedef"),saved.folder||val("folder"));
 const documentModel=modelPicker(docs,tr("Document model","Belge modeli"),"document",saved.documentModel);
 workspaceModelActions(translateBox,[translator,documentModel]);
 const explanation=el("p");docs.append(explanation);
 const update=()=>{
  translationTarget.disabled=translator.select.value==="none";
  const only=output.value==="transcript";mode.disabled=target.disabled=documentModel.select.disabled=only;
  explanation.textContent=only?tr("Original transcript is always saved; translation is optional.","Asıl deşifre her zaman kaydedilir; çeviri isteğe bağlıdır."):
  documentModel.select.value==="offline"?tr("Offline documents extract existing sentences, not generate a new translation. Select a translation engine above or a document model to change language.","Çevrimdışı belgeler var olan cümleleri seçer, yeni çeviri yapmaz. Dil değiştirmek için yukarıdan çeviri motoru veya belge modeli seç."):
  tr("The document model receives only the selected transcript text, not audio.","Belge modeli yalnız seçilen deşifre metnini alır, ses almaz.")
 };
 translator.onUpdate=documentModel.onUpdate=output.onchange=update;update();
 const snapshot=()=>({paths:paths.value,speech:speech.settings(),translator:translator.select.value,translationTarget:translationTarget.value,mode:mode.value,output:output.value,target:target.value,folder:folder.value,documentModel:documentModel.select.value});
 button(filesBox,tr("Add file","Dosya ekle"),async()=>{
  const prior=snapshot();
  await choose("file",setup.home,p=>{
   if(paths.isConnected){paths.value=[prior.paths,p].filter(Boolean).join("\n");return}
   openBatch({...prior,paths:[prior.paths,p].filter(Boolean).join("\n")})
  },true)
 });
 const log=el("pre",null,"batchLog");log.setAttribute("role","status");root.append(log);
 let cancel=false;
 $("modal").addEventListener("close",()=>{cancel=true},{once:true});
 const notice=t=>{log.textContent+=t+"\n";log.scrollTop=log.scrollHeight};
 const actions=el("div",null,"workspaceFooter");root.append(actions);
 const stop=button(actions,tr("Stop queue","Kuyruğu durdur"),()=>{cancel=true;stop.disabled=true});stop.disabled=true;
 const run=button(actions,tr("Start queue","Kuyruğu başlat"),async()=>{
  if(workspaceBusy)return;
  const files=[...new Set(paths.value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean))];
  if(!files.length||files.length>100)throw Error(tr("Add 1–100 files.","1–100 dosya ekle."));
  const grouping=mode.value,type=output.value,lang=target.value,dest=folder.value.trim();
  const translation=translator.resolve(),document=type==="transcript"?{engine:"offline",model:{provider:"offline"}}:documentModel.resolve();
  const translationLang=translationTarget.value;
  const settings={...preferences(),...speech.settings(),folder:dest};
  if(!approveWorkspace([translation,document],tr("the selected files","seçilen dosyalar")))return;
  workspaceBusy=true;box.disabled=true;run.disabled=true;stop.disabled=false;cancel=false;log.textContent="";
  const merged=[];
  try{
   for(let i=0;i<files.length&&!cancel;i++){
    const name=files[i].split(/[\\/]/).pop();notice((i+1)+"/"+files.length+" · "+name);
    try{
     let text=await importMedia(files[i],settings,()=>cancel);
     if(!text.trim())throw Error(tr("No speech detected.","Konuşma algılanmadı."));
     notice(tr("Original transcript saved","Asıl deşifre kaydedildi"));
     if(cancel)break;
     if(translation.engine!=="none"){
      notice(tr("Translating · ","Çevriliyor · ")+translation.label);
      const translated=await translateWorkspace(text,settings.language,translationLang,translation,settings.performance,()=>cancel);
      if(cancel)break;
      const saved=await api("save-translation",{title:name,folder:dest,target:translationLang,text:translated.text});
      notice(saved.path);text=translated.text
     }
     if(type==="transcript")continue;
     if(grouping==="combined")merged.push(name+"\n"+text);
     else await makeBatchDocument(text,name,settings,type,lang,dest,document.model,()=>cancel,notice);
    }catch(e){if(!cancel)notice(tr("Error: ","Hata: ")+e.message)}
   }
   if(!cancel&&type!=="transcript"&&grouping==="combined"&&merged.length)await makeBatchDocument(merged.join("\n\n"),tr("Combined recordings","Birleşik kayıtlar"),settings,type,lang,dest,document.model,()=>cancel,notice);
   notice(cancel?tr("Queue stopped","Kuyruk durdu"):tr("Queue finished. Review individual results.","Kuyruk tamamlandı. Sonuçları kontrol et."));
  }finally{workspaceBusy=false;box.disabled=false;run.disabled=false;stop.disabled=true;await loadHistory()}
 },"primary");
}
function openTranslation(){
 if(workspaceBusy)return notify(tr("A workspace task is running.","Bir çalışma görevi sürüyor."));
 const box=dialog(tr("Translation studio","Çeviri stüdyosu"));
 const languageBox=workspaceSection(box,tr("Languages and model","Diller ve model"));
 const grid=el("div",null,"translationGrid");languageBox.append(grid);
 const source=field(grid,tr("From","Kaynak"),"auto",languageChoices());
 const target=field(grid,tr("To","Hedef"),"en",langs);
 const initial=cfg.captionTranslator==="local"&&val("model")?"local:"+val("model"):cfg.captionTranslator==="whisper"?"offline":cfg.captionTranslator||"offline";
 const engine=modelPicker(languageBox,tr("Translation engine / model","Çeviri motoru / modeli"),"translation",initial);
 workspaceModelActions(languageBox,[engine]);
 const speech=speechFields(workspaceSection(box,tr("Local speech recognition · files and conversation","Yerel konuşma tanıma · dosya ve konuşma")),{},false);
 const input=textArea(box,tr("Text or transcript","Metin veya deşifre"),"",5);
 const result=textArea(box,tr("Translation","Çeviri"),"",5);
 result.readOnly=true;
 const status=el("p");status.setAttribute("role","status");box.append(status);
 const log=el("div",null,"conversationLog");box.append(log);
 let own="",running=false,stopping=false,lastTarget="";
 async function translateText(text,a,b,plan=engine.resolve(),approved=false){
  if(!approved&&!approveWorkspace([plan],tr("translation","çeviri")))throw Error(tr("Cancelled","İptal edildi"));
  const r=await translateWorkspace(text,a,b,plan,speech.performance.value,()=>stopping);
  result.value=r.text;lastTarget=b;status.textContent=r.engine+" · "+r.source+" → "+b;
  return r.text
 }
 async function task(fn){
  if(workspaceBusy||running)return;
  running=workspaceBusy=true;stopping=false;try{await fn()}catch(e){status.textContent=e.message;throw e}finally{running=workspaceBusy=false}
 }
 button(box,tr("Translate text","Metni çevir"),()=>task(()=>translateText(input.value,source.value,target.value)),"primary");
 button(box,tr("Swap languages","Dilleri değiştir"),()=>{if(source.value==="auto"||!langs.some(([id])=>id===source.value))return;const a=source.value;source.value=target.value;target.value=a});
 button(box,tr("Translate saved session","Kayıtlı oturumu çevir"),()=>task(async()=>{if(!view)throw Error(tr("Select a saved session first.","Önce geçmişten kayıt seç."));input.value=await transcript(view);await translateText(input.value,source.value,target.value)}));
 const file=field(box,tr("Audio / video file path","Ses / video dosya yolu"),"");
 button(box,tr("Transcribe and translate file","Dosyayı yazıya dök ve çevir"),()=>task(async()=>{
  const plan=engine.resolve(),a=source.value,b=target.value;
  if(!approveWorkspace([plan],tr("file translation","dosya çevirisi")))return;
  input.value=await importMedia(file.value,{...preferences(),...speech.settings(),language:a},()=>stopping);
  await translateText(input.value,a,b,plan,true)
 }));
 button(box,tr("Copy translation","Çeviriyi kopyala"),()=>clipboard(result.value));
 button(box,tr("Save translation","Çeviriyi kaydet"),()=>task(async()=>{
  if(!result.value.trim()||!lastTarget)throw Error(tr("Translate something first.","Önce bir metin çevir."));
  const saved=await api("save-translation",{title:tr("Translation","Çeviri"),folder:val("folder"),target:lastTarget,text:result.value});status.textContent=saved.path
 }));
 button(box,tr("Speak translation","Çeviriyi seslendir"),()=>{
  if(!("speechSynthesis" in window))throw Error(tr("Speech synthesis unavailable","Seslendirme kullanılamıyor"));
  const utter=new SpeechSynthesisUtterance(result.value);utter.lang=target.value;speechSynthesis.cancel();speechSynthesis.speak(utter)
 });
 box.append(el("h3",tr("Two-way conversation","Karşılıklı konuşma")),el("p",tr("Choose the speaker's language, record one turn, then stop to translate it. Both speakers' turns remain visible.","Konuşanın dilini seç, bir konuşma turunu kaydet, sonra durdurup çevir. İki konuşanın metinleri de ekranda kalır.")));
 async function begin(reverse){
  if(workspaceBusy||running||own)return;
  const a=reverse?target.value:source.value,b=reverse?source.value:target.value;
  if(a==="auto"||b==="auto"||!langs.some(([id])=>id===b))throw Error(tr("Choose both conversation languages explicitly.","İki konuşma dilini de seç."));
  if((await api("status")).busy)throw Error(tr("Stop the active recording first.","Önce açık kaydı durdur."));
  const plan=engine.resolve();if(!approveWorkspace([plan],tr("this conversation turn","bu konuşma turu")))return;
  const j=await api("start",{ui:true,settings:{...preferences(),...speech.settings(),input:"mic",language:a,title:tr("Conversation","Konuşma")},buffer:0});
  own=j.id;workspaceBusy=true;status.textContent=tr("Recording ","Kaydediliyor ")+a+" → "+b;stop.disabled=false;
  stop.onclick=async()=>{
   if(!own||stopping)return;
   const id=own;stopping=true;stop.disabled=true;
   try{await api("stop");const text=await awaitSession(id);if(own!==id)return;input.value=text;stopping=false;const translated=await translateText(text,a,b,plan,true);
    log.append(el("strong",a+" → "+b),el("p",text),el("p",translated))
   }catch(e){status.textContent=e.message}finally{own="";workspaceBusy=false;stopping=false;await loadHistory()}
  }
 }
 button(box,tr("Record A → B","A → B kaydet"),()=>begin(false));
 button(box,tr("Record B → A","B → A kaydet"),()=>begin(true));
 const stop=button(box,tr("Stop and translate","Durdur ve çevir"),()=>{},"primary");stop.disabled=true;
 $("modal").addEventListener("close",()=>{stopping=true;if(own){api("stop").catch(failure);own="";workspaceBusy=false}},{once:true});
}
