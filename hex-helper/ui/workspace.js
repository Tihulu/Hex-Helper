// SPDX-License-Identifier: AGPL-3.0-only
// Authenticated desktop workflows. Explicitly selected local files only.
let workspaceBusy=false;
function populateModelPicker(selectId,inputId,entries){
 const select=$(selectId),input=$(inputId),prior=input.value;
 select.replaceChildren(new Option(tr("Choose a discovered model…","Bulunan modeli seç…"),""));
 for(const m of entries)select.add(new Option((m.label||m.id)+(m.embedding?" · embedding":""),m.id));
 select.hidden=!entries.length;
 select.value=entries.some(m=>m.id===prior)?prior:"";
 select.onchange=()=>{if(select.value){input.value=select.value;input.dispatchEvent(new Event("change"))}};
}
const profiles=[["auto","Automatic"],["light","Light"],["medium","Medium"],["performance","Performance"]];
const langs=[["en","English"],["tr","Türkçe"],["de","Deutsch"],["fr","Français"],["es","Español"],["it","Italiano"],["nl","Nederlands"],["pl","Polski"],["pt","Português"],["ru","Русский"],["ar","العربية"],["ja","日本語"],["ko","한국어"],["zh","中文"],["hi","हिन्दी"],["uk","Українська"],["sv","Svenska"],["da","Dansk"],["fi","Suomi"],["el","Ελληνικά"],["cs","Čeština"],["ro","Română"],["hu","Magyar"],["id","Indonesia"],["vi","Tiếng Việt"],["th","ไทย"]];
const engines=[["offline","Automatic · Offline"],["argos","Argos"],["nllb","NLLB 600M"],["madlad","MADLAD 400"],["local","Local chat model"]];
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
 const input=await api("prepare",{title,source:text,guidance:""});
 const r=await api("compose",{...input,...model,provider:model.model?"local":"offline",size:5,mode:"report",lang});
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
function openBatch(){
 if(workspaceBusy)return notify(tr("A workspace task is running.","Bir çalışma görevi sürüyor."));
 const box=dialog(tr("File queue","Dosya kuyruğu"));
 box.append(el("p",tr("Add audio or video files by their local paths, one per line. Each file is transcribed in sequence; original files stay untouched.","Ses veya video dosyalarının yerel yollarını satır satır ekle. Dosyalar sırayla yazıya dökülür; kaynaklar değişmez.")));
 const paths=textArea(box,tr("Files","Dosyalar"),"",6);
 button(box,tr("Add file","Dosya ekle"),async()=>{
  const prior=paths.value;
  await choose("file",setup.home,p=>{
   if(paths.isConnected){paths.value=[prior,p].filter(Boolean).join("\n");return;}
   openBatch();
   $("content").querySelector("textarea").value=[prior,p].filter(Boolean).join("\n")
  })
 });
 const mode=field(box,tr("Grouping","Gruplama"),"separate",[["separate",tr("One output per file","Her dosyaya ayrı çıktı")],["combined",tr("Combine all transcripts","Tüm metinleri birleştir")]]);
 const output=field(box,tr("Output","Çıktı"),"all",[["transcript",tr("Transcripts only","Yalnız metin")],["brief",tr("Summary (TXT)","Özet (TXT)")],["report","Word"],["slides","PowerPoint"],["web","HTML"],["all",tr("Summary + report + slides","Özet + rapor + sunum")]]);
 const target=field(box,tr("Output language","Çıktı dili"),cfg.documentLanguage||"en",langs.slice(0,5).concat([["auto","Original"]]));
 const folder=field(box,tr("Destination","Hedef"),val("folder"));
 const use=field(box,tr("Document model","Belge modeli"),val("model")?"local":"offline",[["offline",tr("Offline extractive summary","Çevrimdışı cümle seçkisi")],["local",val("model")||tr("Select a local model in Assistant","Asistan'da model seç")]]);
 const log=el("pre",null,"batchLog");log.setAttribute("role","status");box.append(log);
 let cancel=false;
 $("modal").addEventListener("close",()=>{cancel=true},{once:true});
 const notice=t=>{log.textContent+=t+"\n";log.scrollTop=log.scrollHeight};
 const stop=button(box,tr("Stop queue","Kuyruğu durdur"),()=>{cancel=true;stop.disabled=true});stop.disabled=true;
 const run=button(box,tr("Start queue","Kuyruğu başlat"),async()=>{
  if(workspaceBusy)return;
  const files=[...new Set(paths.value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean))];
  if(!files.length||files.length>100)throw Error(tr("Add 1–100 files.","1–100 dosya ekle."));
  const settings=preferences(),model=use.value==="local"?localArgs():{};
  if(use.value==="local"&&!model.model)throw Error(tr("Select a chat model first.","Önce sohbet modeli seç."));
  if(model.model&&output.value!=="transcript"&&!confirm(tr("Send the transcribed text to your local model? The server may relay it.","Metin seçili yerel modele gönderilsin mi? Sunucu veriyi aktarabilir.")))return;
  const grouping=mode.value,type=output.value,lang=target.value,dest=folder.value;
  workspaceBusy=true;run.disabled=true;stop.disabled=false;cancel=false;log.textContent="";
  const merged=[];
  try{
   for(let i=0;i<files.length&&!cancel;i++){
    const name=files[i].split(/[\\/]/).pop();notice((i+1)+"/"+files.length+" · "+name);
    try{
     const text=await importMedia(files[i],settings,()=>cancel);
     if(!text.trim())throw Error(tr("No speech detected.","Konuşma algılanmadı."));
     if(type==="transcript"){notice(tr("Saved transcript in History","Metin geçmişe kaydedildi"));continue}
     if(grouping==="combined")merged.push(name+"\n"+text);
     else await makeBatchDocument(text,name,settings,type,lang,dest,model,()=>cancel,notice);
    }catch(e){notice(tr("Error: ","Hata: ")+e.message)}
   }
   if(!cancel&&grouping==="combined"&&merged.length)await makeBatchDocument(merged.join("\n\n"),tr("Combined recordings","Birleşik kayıtlar"),settings,type,lang,dest,model,()=>cancel,notice);
   notice(cancel?tr("Queue stopped","Kuyruk durdu"):tr("Queue finished. Review individual results.","Kuyruk tamamlandı. Sonuçları kontrol et."));
  }finally{workspaceBusy=false;run.disabled=false;stop.disabled=true;await loadHistory()}
 },"primary");
}
function openTranslation(){
 if(workspaceBusy)return notify(tr("A workspace task is running.","Bir çalışma görevi sürüyor."));
 const box=dialog(tr("Translation studio","Çeviri stüdyosu"));
 const grid=el("div",null,"translationGrid");box.append(grid);
 const source=field(grid,tr("From","Kaynak"),"tr",[["auto",tr("Auto-detect","Otomatik algıla")],...langs]);
 const target=field(grid,tr("To","Hedef"),"en",langs);
 const engine=field(grid,tr("Engine","Motor"),cfg.captionTranslator==="whisper"?"offline":cfg.captionTranslator||"offline",engines);
 const input=textArea(box,tr("Text or transcript","Metin veya deşifre"),"",5);
 const result=textArea(box,tr("Translation","Çeviri"),"",5);
 result.readOnly=true;
 const status=el("p");status.setAttribute("role","status");box.append(status);
 const log=el("div",null,"conversationLog");box.append(log);
 let own="",running=false,stopping=false,confirmed=false;
 async function translateText(text,a,b){
  const local=engine.value==="local";
  if(local&&!confirmed){if(!confirm(tr("Send text to the selected local model? It may relay data.","Metin seçilen yerel modele gönderilsin mi? Sunucu veriyi aktarabilir.")))throw Error(tr("Cancelled","İptal edildi"));confirmed=true}
  const r=await api("translate-text",{...localArgs(),text,source:a,target:b,engine:engine.value,performance:val("performance")});
  result.value=r.text;status.textContent=r.engine+" · "+r.source+" → "+b;
  return r.text
 }
 async function task(fn){
  if(workspaceBusy||running)return;
  running=workspaceBusy=true;try{await fn()}catch(e){status.textContent=e.message;throw e}finally{running=workspaceBusy=false}
 }
 button(box,tr("Translate text","Metni çevir"),()=>task(()=>translateText(input.value,source.value,target.value)),"primary");
 button(box,tr("Swap languages","Dilleri değiştir"),()=>{if(source.value==="auto")return;const a=source.value;source.value=target.value;target.value=a});
 button(box,tr("Translate saved session","Kayıtlı oturumu çevir"),()=>task(async()=>{if(!view)throw Error(tr("Select a saved session first.","Önce geçmişten kayıt seç."));input.value=await transcript(view);await translateText(input.value,source.value,target.value)}));
 const file=field(box,tr("Audio / video file path","Ses / video dosya yolu"),"");
 button(box,tr("Transcribe and translate file","Dosyayı yazıya dök ve çevir"),()=>task(async()=>{input.value=await importMedia(file.value,preferences(),()=>stopping);await translateText(input.value,source.value,target.value)}));
 button(box,tr("Copy translation","Çeviriyi kopyala"),()=>clipboard(result.value));
 button(box,tr("Speak translation","Çeviriyi seslendir"),()=>{
  if(!("speechSynthesis" in window))throw Error(tr("Speech synthesis unavailable","Seslendirme kullanılamıyor"));
  const utter=new SpeechSynthesisUtterance(result.value);utter.lang=target.value;speechSynthesis.cancel();speechSynthesis.speak(utter)
 });
 box.append(el("h3",tr("Two-way conversation","Karşılıklı konuşma")),el("p",tr("Choose the speaker's language, record one turn, then stop to translate it. Both speakers' turns remain visible.","Konuşanın dilini seç, bir konuşma turunu kaydet, sonra durdurup çevir. İki konuşanın metinleri de ekranda kalır.")));
 async function begin(reverse){
  if(workspaceBusy||running||own)return;
  const a=reverse?target.value:source.value,b=reverse?source.value:target.value;
  if(a==="auto"||b==="auto")throw Error(tr("Choose both conversation languages explicitly.","İki konuşma dilini de seç."));
  if((await api("status")).busy)throw Error(tr("Stop the active recording first.","Önce açık kaydı durdur."));
  const j=await api("start",{ui:true,settings:{...preferences(),input:"mic",speech:"media",language:a,title:tr("Conversation","Konuşma")},buffer:0});
  own=j.id;workspaceBusy=true;status.textContent=tr("Recording ","Kaydediliyor ")+a+" → "+b;stop.disabled=false;
  stop.onclick=async()=>{
   if(!own||stopping)return;
   stopping=true;stop.disabled=true;
   try{await api("stop");const text=await awaitSession(own);input.value=text;const translated=await translateText(text,a,b);
    log.append(el("strong",a+" → "+b),el("p",text),el("p",translated))
   }catch(e){status.textContent=e.message}finally{own="";workspaceBusy=false;stopping=false;await loadHistory()}
  }
 }
 button(box,tr("Record A → B","A → B kaydet"),()=>begin(false));
 button(box,tr("Record B → A","B → A kaydet"),()=>begin(true));
 const stop=button(box,tr("Stop and translate","Durdur ve çevir"),()=>{},"primary");stop.disabled=true;
 $("modal").addEventListener("close",()=>{stopping=true;if(own){api("stop").catch(failure);own="";workspaceBusy=false}},{once:true});
}
