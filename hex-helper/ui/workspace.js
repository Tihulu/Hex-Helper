// SPDX-License-Identifier: AGPL-3.0-only
// Authenticated desktop workflows. Explicitly selected local files only.
let workspaceBusy=false;
const workspaceCloudModels=[];
let assistantSelection="local",workspaceModelSerial=0,localWorkspaceCatalog={port:0,items:[]};
function registerWorkspaceCloud(args){
 const p=args.provider;
 const prior=workspaceCloudModels.find(x=>x.args.provider===p&&x.args.model===args.model&&x.args.profile===args.profile&&x.args.project===args.project);
 const entry={id:prior?.id||String(++workspaceModelSerial),args:{...args},label:remoteHosts[p]+" · "+args.model};
 if(prior)workspaceCloudModels.splice(workspaceCloudModels.indexOf(prior),1,entry);else workspaceCloudModels.push(entry)
 refreshAssistantModels();return entry.id
}
function removeWorkspaceCloud(id){
 const i=workspaceCloudModels.findIndex(x=>x.id===id);if(i>=0){workspaceCloudModels.splice(i,1);refreshAssistantModels()}
}
function forgetWorkspaceAccount(provider,profile){
 for(const entry of [...workspaceCloudModels])if(entry.args.provider===provider&&(provider!=="chatgpt"||entry.args.profile===profile))removeWorkspaceCloud(entry.id)
}
function refreshAssistantModels(selected){
 const node=$("assistantModel");if(!node)return;
 const prior=selected||node.value||"local";
 const items=[["local",tr("Local server · selected below","Yerel sunucu · aşağıda seçili")],
  ...workspaceCloudModels.map(m=>["cloud:"+m.id,tr("Cloud · ","Bulut · ")+m.label]),
  ["connect",tr("Cloud model · Connect / choose…","Bulut modeli · Bağla / seç…")]];
 node.replaceChildren(...items.map(([id,label])=>new Option(label,id)));
 node.value=assistantSelection=items.some(([id])=>id===prior)&&prior!=="connect"?prior:"local";
 modelTarget()
}
function assistantModelPlan(){
 const v=val("assistantModel");
 if(v.startsWith("cloud:")){
  const item=workspaceCloudModels.find(x=>x.id===v.slice(6));
  if(!item)throw Error(tr("Reconnect the selected cloud model.","Seçilen bulut modelini yeniden bağla."));
  return {engine:"cloud",model:{...item.args},label:item.label}
 }
 const model=localArgs();
 if(!model.model.trim()||!Number.isInteger(model.port)||model.port<1||model.port>65535)throw Error(tr("Choose a local model and port.","Yerel model ve port seç."));
 return {engine:"local",model,label:model.model+" · 127.0.0.1:"+model.port}
}
function bindAssistantModels(){
 const node=$("assistantModel");refreshAssistantModels();
 node.onchange=async()=>{
  if(node.value!=="connect"){assistantSelection=node.value;modelTarget();return}
  node.value=assistantSelection;const prior=assistantSelection;
  try{await openCloudConnector(id=>refreshAssistantModels(id?"cloud:"+id:prior))}catch(e){failure(e)}
 }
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
function workspaceModelActions(parent,pickers,primary=pickers[0]){
 const row=el("div",null,"workspaceActions");parent.append(row);
 const status=el("p");status.setAttribute("role","status");parent.append(status);
 const updateStatus=()=>{
  const n=workspaceCloudModels.length;
  status.textContent=n?n+tr(" cloud model(s) available · choose one in the model list."," bulut modeli kullanılabilir · model listesinden seç."):
   tr("No cloud model connected. Choose Cloud model to connect an account or API key.","Bağlı bulut modeli yok. Hesap veya API anahtarı bağlamak için Bulut modeli seç.");
 };
 const statuses=pickers[0].statusUpdates??=new Set();statuses.add(updateStatus);
 const updateStatuses=()=>statuses.forEach(fn=>fn());
 const refresh=()=>{pickers.forEach(p=>p.refresh());updateStatuses()};
 for(const p of pickers)p.refreshPeers=()=>{pickers.filter(other=>other!==p).forEach(other=>other.refresh());updateStatuses()};

 updateStatus();
 button(row,tr("Connect cloud model","Bulut modeli bağla"),()=>openCloudConnector(id=>{
  if(id){primary.refresh("cloud:"+id);primary.refreshPeers?.()}else refresh()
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
const batchOutputs=[["brief","Summary · TXT","Özet · TXT"],["report","Report · Word","Rapor · Word"],["slides","Presentation · PowerPoint","Sunum · PowerPoint"],["web","Interactive site · HTML","İnteraktif site · HTML"],["markdown","Study notes · Markdown","Çalışma notları · Markdown"],["draft","Editable studio draft · JSON","Düzenlenebilir taslak · JSON"]];
const batchTasks=[["tasks","Action items · TXT","Görevler · TXT"],["clean","Clean transcript · TXT","Düzeltilmiş metin · TXT"],["ask","Answer a question · TXT","Soruya yanıt · TXT"]];
const writingStyles=[["general","Brief and report","Özet ve rapor"],["research","Research and lab","Araştırma ve laboratuvar"],["class","Lesson and study notes","Ders ve çalışma notları"],["decision","Decisions and tasks","Kararlar ve görevler"],["engineering","Engineering and OpenCode","Yazılım ve OpenCode"]];
const enhancementLabels={evidence:["Evidence & citations","Kanıt ve kaynakça"],examples:["Examples & explanations","Örnekler ve açıklamalar"],compare:["Comparisons & uncertainty","Karşılaştırmalar ve belirsizlik"],slides:["Presentation speaker notes","Sunum anlatım notları"],interactive:["Interactive learning & quiz","İnteraktif öğrenme ve quiz"],visuals:["Charts, diagrams & animated exploration","Grafikler, diagramlar ve animasyonlu keşif"]};
function checkedGroup(parent,title,choices,selected,allLabel,onChange=()=>{}){
 const box=el("fieldset",null,"batchChecks");box.append(el("legend",title));parent.append(box);
 const nodes=new Map();
 function checkbox(value,label,checked){
  const row=el("label",null,"batchCheck"),check=el("input");check.type="checkbox";check.checked=checked;check.value=value;
  row.append(check,el("span",label));box.append(row);return check
 }
 const all=checkbox("all",allLabel,false);
 for(const [id,en,tu] of choices)nodes.set(id,checkbox(id,tr(en,tu),selected.includes(id)));
 const active=()=>[...nodes].filter(([,n])=>!n.disabled),values=()=>active().filter(([,n])=>n.checked).map(([id])=>id);
 const update=()=>{const n=values().length,total=active().length;all.checked=total>0&&n===total;all.indeterminate=n>0&&n<total;all.disabled=!total;onChange()};
 all.onchange=()=>{for(const [,node] of active())node.checked=all.checked;update()};
 for(const node of nodes.values())node.onchange=update;
 const setEnabled=(id,enabled)=>{const n=nodes.get(id);if(!n)return;n.disabled=!enabled;if(!enabled)n.checked=false};
 update();
 return {box,all,nodes,values,update,setEnabled}
}
function batchResearchPanel(parent,modelGetter,langGetter,initial={},cancel=()=>false){
 const panel=el("div",null,"batchResearchPanel");parent.append(panel);
 const sourceChoices=researchOptions.map(([,id,label])=>[id,label,label]);
 const choices=checkedGroup(panel,tr("Search sources","Araştırma kaynakları"),sourceChoices,initial.engines||["wiki","crossref"],tr("All available sources","Tüm kullanılabilir kaynaklar"));
 const query=field(panel,tr("Research topic / search terms","Araştırma konusu / arama sorgusu"),initial.query||"");query.maxLength=350;
 const actions=el("div",null,"workspaceActions");panel.append(actions);
 const state=el("p");state.setAttribute("role","status");panel.append(state);
 const results=el("div",null,"batchResearchResults");panel.append(results);
 let items=(initial.items||[]).map(x=>({item:x.item,on:!!x.on})),busy=false;
 const selected=()=>items.filter(x=>x.on).map(x=>x.item);
 const refresh=()=>{
  let model={};try{model=modelGetter()}catch{}
  choices.setEnabled("openai",canUseNativeSearch(model));
  choices.update();suggest.disabled=busy||!model.model;search.disabled=busy;
 };
 function paint(){
  results.replaceChildren();
  if(!items.length)return;
  const summary=el("div",null,"workspaceActions");
  button(summary,tr("Select all results","Tüm sonuçları seç"),()=>{items.forEach(x=>x.on=true);paint()});
  button(summary,tr("Clear selection","Seçimi temizle"),()=>{items.forEach(x=>x.on=false);paint()});
  summary.append(el("small",selected().length+" / "+items.length));results.append(summary);
  for(const [i,x] of items.entries()){
   const row=el("section",null,"batchSource"),label=el("label",null,"batchCheck"),check=el("input");check.type="checkbox";check.checked=x.on;
   check.onchange=()=>{x.on=check.checked;paint()};
   label.append(check,el("span",x.item.title));
   row.append(label,sourceLink(x.item,i+1),el("small",x.item.engine||""),el("p",x.item.text));results.append(row)
  }
 }
 const suggest=button(actions,tr("AI suggest query","AI sorgu öner"),async()=>{
  if(busy||cancel())return;const model=modelGetter(),topic=query.value.trim();
  if(!topic||!model.model)throw Error(tr("Enter a topic and choose a text model.","Konu gir ve metin modeli seç."));
  if(!confirm(tr("Send only this topic to the chosen model for a query suggestion?","Sorgu önerisi için yalnız bu konu seçilen modele gönderilsin mi?")+"\n\n"+topic))return;
  busy=true;refresh();try{const r=await suggestSearch(model,topic);if(!cancel())query.value=r.query}
  finally{busy=false;refresh()}
 });
 const search=button(actions,tr("Search & review","Ara ve incele"),async()=>{
  if(busy||cancel())return;
  const topic=query.value.trim(),engines=choices.values();
  if(!topic||!engines.length)throw Error(tr("Enter search terms and choose sources.","Sorgu yaz ve kaynak seç."));
  if(!confirm(tr("Send only these search terms to ","Yalnız bu sorgu şuraya gönderilsin mi? ")+engines.join(", ")+"?\n\n"+topic+
    (engines.includes("openai")?"\n"+tr("Web search may consume plan credits or incur API charges.","Web araması plan kredisi kullanabilir veya ücret doğurabilir."):"")))return;
  busy=true;refresh();state.textContent=tr("Searching…","Aranıyor…");
  try{
   const model=engines.includes("openai")?modelGetter():{};
   const r=await api("research",researchRequest(model,topic,engines,langGetter()));if(cancel())return;
   const prior=items.filter(x=>x.on);items=prior.slice(0,16);
   for(const item of r.items||[])if(items.length<16&&!items.some(x=>x.item.url===item.url))items.push({item,on:false});
   paint();state.textContent=tr("Review and check sources to include.","Kullanılacak kaynakları inceleyip işaretle.")+
    (r.errors?.length?" · "+r.errors.map(e=>e.engine+": "+e.message).join(" · "):"");
  }catch(e){state.textContent=e.message;throw e}finally{busy=false;refresh()}
 },"primary");
 panel.append(el("p",tr("Search sends only the reviewed query; the transcript is not sent to search engines. Native OpenAI search requires a model that supports it. AI suggestions are not evidence.","Aramada yalnız onaylı sorgu gönderilir; deşifre arama motorlarına gönderilmez. OpenAI araması destekleyen model gerektirir. AI önerileri kanıt değildir.")));
 refresh();paint();
 return {panel,refresh,choices,query,selected,automatic:on=>{query.parentElement.hidden=actions.hidden=state.hidden=results.hidden=on},isBusy:()=>busy,snapshot:()=>({engines:choices.values(),query:query.value,items})}
}
async function makeBatchDocument(text,title,options,model,cancel,notice){
 if(!text.trim())throw Error(tr("No speech detected.","Konuşma algılanmadı."));
 const designSlides=options.formats.includes("slides"),designWeb=options.formats.includes("web");
 const visualDesign=designSlides||designWeb||options.enhancements.includes("visuals");
 const goals=[...new Set([...options.enhancements,...(designSlides?["slides"]:[]),...(designWeb?["interactive"]:[]),...(visualDesign?["visuals"]:[])])];
 const input=await api("prepare",{title:Array.from(title).slice(0,150).join(""),source:text,guidance:options.guidance,output:options.intent,enhancements:goals,web:options.web,mask:options.mask});
 if(cancel())return;
 notice(tr("Generating · ","Üretiliyor · ")+options.intent+" · "+(model.model||"Offline"));
 const r=await api("compose",{...input,...model,allowCloud:model.provider in remoteHosts,size:options.size,mode:options.style,lang:options.lang,illustrate:options.illustrate,...options.images,visualDesign,designSlides,designWeb,researchDuring:options.researchDuring,allowResearchDuring:options.researchDuring,researchEngines:options.researchEngines});
 let phase="";
 for(;;){
  if(cancel()){await api("production",{...r,cancel:true});throw Error(tr("Cancelled","İptal edildi"))}
  const s=await api("production",r);
  if(s.state==="error")throw Error(s.message);
  if(s.state==="running"&&s.phase!==phase){phase=s.phase;if(phase)notice(({design:tr("Designing diagrams and interactions","Şemalar ve etkileşimler tasarlanıyor"),generateImage:tr("Generating an illustration","Görsel üretiliyor"),illustrate:tr("Finding photos","Görseller aranıyor"),plan:tr("Finding evidence gaps","Kanıt eksikleri aranıyor"),search:tr("Researching during creation","Üretim sırasında araştırılıyor"),refine:tr("Enhancing draft","Taslak geliştiriliyor")})[phase]||phase)}
  if(s.state==="ready"){
   finishDrawings(s);
   for(const warning of s.warnings||[])notice(warning);
   for(const topic of s.researchQueries||[])notice(tr("Search · ","Arama · ")+topic.query);
   for(const term of s.photoQueries||[])notice(term);
   if(s.designReport)notice(updateDesignReceipt(s));
   for(const id of s.researchReview||[])if(s.draft?.web?.[id-1])notice(tr("Uncited · review ","Atıfsız · incele ")+s.draft.web[id-1].url);
   const draft=await draftFromProduction(s,input,options.lang);
   if(s.unstructured)notice(tr("Model returned plain text; review the exported sections.","Model düz metin döndürdü; dışa aktarılan bölümleri incele."));
   for(const format of options.formats){
    if(cancel())break;
    const saved=await api("publish-file",{draft,folder:options.folder,name:input.title,format,evidence:options.enhancements.includes("evidence"),theme:options.theme});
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
 const target=field(grid,tr("Document language","Belge dili"),saved.target||cfg.documentLanguage||"en",langs.slice(0,5).concat([["auto",tr("Original","Kaynak dili")]]));
 const folder=field(docs,tr("Destination","Hedef"),saved.folder||outputFolder());
 button(docs,tr("Choose output folder","Çıktı klasörü seç"),()=>choose("directory",folder.value||setup.home,p=>{
  if(folder.isConnected)folder.value=p;
  else openBatch({...snapshot(),folder:p})
 },true));
 const documentModel=modelPicker(docs,tr("Document model","Belge modeli"),"document",saved.documentModel);
 workspaceModelActions(translateBox,[translator,documentModel],translator);
 workspaceModelActions(docs,[translator,documentModel],documentModel);
 const explanation=el("p");docs.append(explanation);
 const styleBox=workspaceSection(box,tr("Assistant · document settings","Asistan · belge ayarları"),tr("Use the same writing and export controls as Creation Studio.","Creation Studio ile aynı yazım ve dışa aktarma ayarlarını kullan."));
 let update=()=>{};
 const initialFormats=saved.formats||(saved.output==="transcript"?[]:saved.output&&saved.output!=="all"?[saved.output]:["brief","report","slides","web"]);
 const output=checkedGroup(styleBox,tr("Outputs · none = transcript only","Çıktılar · hiçbiri = yalnız deşifre"),batchOutputs,initialFormats,tr("All document outputs","Tüm belge çıktıları"),()=>update?.());
 const styleGrid=el("div",null,"workspaceGrid");styleBox.append(styleGrid);
 const intent=field(styleGrid,tr("Primary output","Öncelikli çıktı"),saved.intent||"report",batchOutputs.slice(0,4).map(([id,en,tu])=>[id,tr(en,tu)]));
 const style=field(styleGrid,tr("Writing style","Yazım biçimi"),saved.style||"general",writingStyles.map(([id,en,tu])=>[id,tr(en,tu)]));
 const size=field(styleGrid,tr("Sections","Bölümler"),String(saved.size||5));size.type="number";size.min=1;size.max=12;
 const theme=field(styleGrid,tr("Presentation theme","Sunum teması"),saved.theme||"ink",studioThemes());
 const guidance=textArea(styleBox,tr("Audience and instructions","Hedef kitle ve özel istekler"),saved.guidance||"",3);guidance.maxLength=1200;
 const enhancement=checkedGroup(styleBox,tr("Enhance draft","Taslağı zenginleştir"),enhancementOptions.map(([,id])=>[id,...enhancementLabels[id]]),saved.enhancements||["evidence","slides","interactive","visuals"],tr("All enhancements","Tüm geliştirmeler"));
 const tasks=checkedGroup(styleBox,tr("Additional assistant actions","Ek asistan işlemleri"),batchTasks,saved.tasks||[],tr("All actions","Tüm işlemler"),()=>update());
 const question=textArea(styleBox,tr("Question for the transcript","Deşifreye sorulacak soru"),saved.question||"",2);question.maxLength=1500;
 const masking=checkedGroup(styleBox,tr("Privacy","Gizlilik"),[["mask","Mask sensitive details before document generation","Belge üretiminden önce hassas bilgileri maskele"]],saved.mask?["mask"]:[],tr("Apply privacy options","Gizlilik seçeneklerini uygula"));
 const researchBox=workspaceSection(box,tr("Research and add online sources","İnternetten araştır ve kaynak ekle"));
 const researchMode=field(researchBox,tr("Research workflow","Araştırma akışı"),saved.researchMode||"off",[
  ["off",tr("No text research","Metin araştırması yok")],
  ["shared",tr("Review shared sources before starting","Başlamadan ortak kaynakları incele")],
  ["per-file",tr("Review sources for each document during queue","Kuyrukta her belge için kaynakları incele")],
  ["auto",tr("AI researches each transcript before creation","AI üretimden önce transkripti araştırır")],["during",tr("AI researches and refines during creation","AI üretim sırasında araştırır ve geliştirir")],["both",tr("Research before and during creation","Üretimden önce ve üretim sırasında araştır")]]);
 const photoLabel=el("label",null,"batchCheck"),photos=el("input");photos.type="checkbox";photos.checked=!!saved.illustrate;
 photoLabel.append(photos,el("span",tr("Search for images or generate with AI","Görsel ara veya AI ile üret")));researchBox.append(photoLabel);
 const imagePanel=imageSettings(researchBox);
 photos.onchange=()=>{if(!photos.checked)imagePanel.clear();update()};
 const modelForResearch=()=>documentModel.resolve().model;
 const research=batchResearchPanel(researchBox,modelForResearch,()=>target.value,saved.research||{});
 const researchNote=el("p");researchBox.append(researchNote);
 update=()=>{
  translationTarget.disabled=translator.select.value==="none";
  const only=!output.values().length&&!tasks.values().length;
  question.disabled=!tasks.values().includes("ask");
  mode.disabled=target.disabled=documentModel.select.disabled=only;
  for(const field of [intent,style,size,theme,guidance])field.disabled=only;
  enhancement.box.disabled=masking.box.disabled=only;researchMode.disabled=!output.values().length;
  photos.disabled=documentModel.select.value==="offline"||!output.values().some(x=>["slides","web","draft"].includes(x));
  imagePanel.wrap.hidden=!photos.checked||photos.disabled;
  researchBox.hidden=!output.values().length;research.panel.hidden=!["shared","auto","during","both"].includes(researchMode.value);research.automatic(["auto","during","both"].includes(researchMode.value));
  researchNote.textContent=["during","both"].includes(researchMode.value)?tr("The AI creates a draft, searches evidence gaps and revises using results. Before and during mode also performs the original transcript research. Up to four queries per stage.","AI taslağı oluşturur, eksikleri araştırır ve sonuçlarla geliştirir. Her iki aşama modunda önce transkript de araştırılır. Aşama başına en fazla dört sorgu."):researchMode.value==="auto"?tr("The selected model analyzes each transcript, searches up to four topics and adds evidence. The queue runs without review pauses.","Seçilen model her transkripti analiz eder, en fazla dört konuyu araştırır ve kaynak ekler. Kuyruk inceleme molası olmadan ilerler."):researchMode.value==="per-file"?tr("The queue pauses after transcription so you can review search terms and choose sources for that document.","Kuyruk deşifreden sonra durur; sorguları ve belgeye eklenecek kaynakları seçebilirsin."):
   researchMode.value==="shared"?tr("Only checked sources will be included in every generated document.","Yalnız işaretlenen kaynaklar üretilen tüm belgelerde kullanılır."):"";
  explanation.textContent=only?tr("Original transcript is always saved; translation is optional.","Asıl deşifre her zaman kaydedilir; çeviri isteğe bağlıdır."):
  documentModel.select.value==="offline"?tr("Offline documents extract existing sentences. Connect a model for AI synthesis, language changes and enhancements.","Çevrimdışı belgeler var olan cümleleri seçer. AI sentezi, dil değişimi ve geliştirmeler için model bağla."):
  tr("The document model receives only the selected transcript text, instructions and reviewed sources, not audio.","Belge modeli yalnız deşifre metnini, istekleri ve onaylı kaynakları alır; ses almaz.");
  research.refresh()
 };
 translator.onUpdate=documentModel.onUpdate=researchMode.onchange=update;update();
 const snapshot=()=>({paths:paths.value,speech:speech.settings(),translator:translator.select.value,translationTarget:translationTarget.value,mode:mode.value,formats:output.values(),tasks:tasks.values(),question:question.value,target:target.value,folder:folder.value,documentModel:documentModel.select.value,intent:intent.value,style:style.value,size:size.value,theme:theme.value,guidance:guidance.value,enhancements:enhancement.values(),mask:masking.values().includes("mask"),researchMode:researchMode.value,illustrate:photos.checked,research:research.snapshot()});
 button(filesBox,tr("Add file","Dosya ekle"),async()=>{
  const prior=snapshot();
  await choose("file",setup.home,p=>{
   if(paths.isConnected){paths.value=[prior.paths,p].filter(Boolean).join("\n");return}
   openBatch({...prior,paths:[prior.paths,p].filter(Boolean).join("\n")})
  },true)
 });
 const log=el("pre",null,"batchLog");log.setAttribute("role","status");root.append(log);
 const review=el("div",null,"batchReview");review.hidden=true;root.append(review);
 let cancel=false,finishReview=null;
 const stopReview=()=>{imagePanel.clear();cancel=true;finishReview?.([])};
 $("modal").addEventListener("close",stopReview,{once:true});
 const notice=t=>{log.textContent+=t+"\n";log.scrollTop=log.scrollHeight};
 const actions=el("div",null,"workspaceFooter");root.append(actions);
 const stop=button(actions,tr("Stop queue","Kuyruğu durdur"),()=>{stopReview();stop.disabled=true});stop.disabled=true;
 function perDocumentReview(title,text,plan,options){
  return new Promise(resolve=>{
   review.replaceChildren();review.hidden=false;
   const section=workspaceSection(review,tr("Research review · ","Araştırmayı incele · ")+title,
    tr("Choose a topic, search, then select sources for this document. The excerpt is local only.","Konuyu seç, ara ve bu belge için kaynakları işaretle. Alıntı yalnız yereldedir."));
   const excerpt=el("details");excerpt.append(el("summary",tr("Preview transcript","Deşifreyi önizle")),el("p",Array.from(text).slice(0,1600).join("")));section.append(excerpt);
   const panel=batchResearchPanel(section,()=>plan.model,()=>options.lang,{query:Array.from(title).slice(0,300).join(""),engines:options.researchEngines},()=>cancel);
   const row=el("div",null,"workspaceActions");section.append(row);
   let done=false;finishReview=web=>{if(done)return;done=true;review.hidden=true;finishReview=null;resolve(web)};
   button(row,tr("Skip research","Araştırmayı atla"),()=>{if(panel.isBusy())throw Error(tr("Wait for the active search or stop the queue.","Aramanın bitmesini bekle veya kuyruğu durdur."));finishReview([])});
   button(row,tr("Continue with checked sources","Seçili kaynaklarla devam et"),()=>{if(panel.isBusy())throw Error(tr("Wait for the active search.","Aramanın bitmesini bekle."));finishReview(panel.selected())},"primary");
   review.scrollIntoView({block:"start"})
  })
 }
 const run=button(actions,tr("Start queue","Kuyruğu başlat"),async()=>{
  if(workspaceBusy)return;
  const files=[...new Set(paths.value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean))];
  if(!files.length||files.length>100)throw Error(tr("Add 1–100 files.","1–100 dosya ekle."));
  const grouping=mode.value,formats=output.values(),extra=tasks.values(),lang=target.value,dest=folder.value.trim();
  const translation=translator.resolve(),document=(formats.length||extra.length)?documentModel.resolve():{engine:"offline",model:{provider:"offline"}};
  const translationLang=translationTarget.value,sectionCount=Number(size.value);
  const scope=formats.length?researchMode.value:"off";
  if(extra.length&&document.engine==="offline")throw Error(tr("Choose a connected text model for assistant actions.","Asistan işlemleri için bağlı metin modeli seç."));
  if(extra.includes("ask")&&!question.value.trim())throw Error(tr("Enter a question for the transcript.","Deşifre için soru gir."));
  if(formats.length&&(!Number.isInteger(sectionCount)||sectionCount<1||sectionCount>12))throw Error(tr("Choose 1–12 sections.","1–12 bölüm seç."));
  if(!dest)throw Error(tr("Select an output folder.","Çıktı klasörü seç."));
  if(research.isBusy())throw Error(tr("Wait for the active research search.","Araştırma aramasının bitmesini bekle."));
  const options={formats,extra,illustrate:!photos.disabled&&photos.checked,question:question.value,lang,folder:dest,intent:intent.value,style:style.value,size:sectionCount,theme:theme.value,guidance:guidance.value,enhancements:enhancement.values(),mask:masking.values().includes("mask"),researchEngines:research.choices.values(),researchDuring:["during","both"].includes(scope),web:scope==="shared"?research.selected():[]};
  if(options.illustrate){
   options.images=imagePanel.approve(grouping==="combined"?1:files.length,"",document.model);
   if(!options.images)return;
  }
  if(["auto","during","both"].includes(scope)){
   if(document.engine==="offline"||!options.researchEngines.length)throw Error(tr("Connect a text model and select research sources for automatic research.","Otomatik araştırma için metin modeli bağla ve kaynak seç."));
   if(!confirm(tr("For each document, send reviewed transcript passages to the selected model and up to four generated queries per enabled research stage to the chosen search providers? One additional model request can check citations. Charges may apply. Mask sensitive content first.","Her belge için transkript bölümleri seçilen modele, her araştırma aşamasında en fazla dört sorgu seçili arama sağlayıcılarına gönderilsin mi? Atıf kontrolü için bir ek model isteği yapılabilir. Ücret alınabilir. Önce hassas içerikleri maskele.")))return;
  }
  if(scope==="shared"&&!options.web.length&&!confirm(tr("No sources checked. Continue without online sources?","İşaretli kaynak yok. Çevrimiçi kaynak olmadan devam edilsin mi?")))return;
  const settings={...preferences(),...speech.settings(),folder:dest};
  if(!approveWorkspace([translation,document],tr("the selected files","seçilen dosyalar")))return;
  workspaceBusy=true;box.disabled=true;run.disabled=true;stop.disabled=false;cancel=false;log.textContent="";
  const merged=[];
  const produce=async(text,title)=>{
   let web=options.web;
   if(scope==="per-file"){notice(tr("Waiting for research review · ","Araştırma incelemesi bekleniyor · ")+title);web=await perDocumentReview(title,text,document,options)}
   if(["auto","both"].includes(scope)&&!cancel){
    let safe=text;
    if(options.mask){const prepared=await api("prepare",{title:Array.from(title).slice(0,150).join(""),source:text,mask:true});safe=prepared.source}
    if(cancel)return;
    const r=await autoResearchPlan(document.model,safe,title,options.intent,options.researchEngines,options.lang,()=>cancel,q=>notice(tr("Research · ","Araştırma · ")+q));
    web=scope==="both"?r.items.slice(0,12):r.items;notice(tr("External sources: ","Dış kaynak: ")+web.length);
    for(const error of r.errors)notice(error)
   }
   if(!cancel&&options.formats.length)await makeBatchDocument(text,title,{...options,web},document.model,()=>cancel,notice);
   for(const task of options.extra){
    if(cancel)break;
    notice(tr("Assistant · ","Asistan · ")+task);
    let source=text;
    if(options.mask){const safe=await api("prepare",{title:Array.from(title).slice(0,150).join(""),source,mask:true});source=safe.source}
    if(cancel)break;
    const r=await api("assist-text",{...document.model,allowCloud:document.engine==="cloud",task,text:source,question:options.question,language:options.lang});
    if(cancel)break;
    const saved=await api("save-workspace-text",{title,folder:options.folder,kind:task,text:r.text});notice(saved.path)
   }
  };
  try{
   let failed=0;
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
     if(!formats.length&&!extra.length)continue;
     if(grouping==="combined")merged.push(name+"\n"+text);
     else await produce(text,name);
    }catch(e){if(!cancel){failed++;notice(tr("Error: ","Hata: ")+e.message)}}
   }
   if(!cancel&&(formats.length||extra.length)&&grouping==="combined"&&merged.length)try{await produce(merged.join("\n\n"),tr("Combined recordings","Birleşik kayıtlar"))}catch(e){if(!cancel){failed++;notice(tr("Error: ","Hata: ")+e.message)}}
   notice(cancel?tr("Queue stopped","Kuyruk durdu"):failed?tr("Queue finished with errors · ","Kuyruk hatalarla tamamlandı · ")+failed:tr("Queue finished · Review individual results.","Kuyruk tamamlandı · Sonuçları kontrol et."));
  }finally{finishReview?.([]);workspaceBusy=false;box.disabled=false;run.disabled=false;stop.disabled=true;await loadHistory()}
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
  input.value=await importMedia(file.value,{...preferences(),...speech.settings(),folder:outputFolder(),language:a},()=>stopping);
  await translateText(input.value,a,b,plan,true)
 }));
 button(box,tr("Copy translation","Çeviriyi kopyala"),()=>clipboard(result.value));
 button(box,tr("Save translation","Çeviriyi kaydet"),()=>task(async()=>{
  if(!result.value.trim()||!lastTarget)throw Error(tr("Translate something first.","Önce bir metin çevir."));
  const saved=await api("save-translation",{title:tr("Translation","Çeviri"),folder:outputFolder(),target:lastTarget,text:result.value});status.textContent=saved.path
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
  const j=await api("start",{ui:true,settings:{...preferences(),...speech.settings(),folder:outputFolder(),input:"mic",language:a,title:tr("Conversation","Konuşma")},buffer:0});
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
