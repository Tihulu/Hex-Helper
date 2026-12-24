// SPDX-License-Identifier: AGPL-3.0-only
// Only an explicit generation request may send studio text to a model.
"use strict";
const maker={draft:null,bound:undefined,tab:"source",page:0,theme:"ink",ticket:null,busy:false,
             sources:[],researchBusy:false,intent:"",hub:null,serial:0,pollTimer:null,files:[],review:false,ready:false};
const ports={jan:1337,ollama:11434,lm:1234,local:0};
const remoteHosts={chatgpt:"OpenAI · ChatGPT",openai:"OpenAI API",gemini:"Google Gemini API",
  "google-account":"Google Cloud · Gemini",claude:"Claude API","claude-account":"Claude Console",
  deepseek:"DeepSeek API",router:"OpenRouter","router-account":"OpenRouter"};
const loginTypes=["chatgpt","google-account","claude-account","router-account"];
function makeStatus(msg="",error=false){
 const n=$(maker.connecting?"connectorStatus":"makeStatus");n.hidden=!msg;n.textContent=msg;n.className=error?"bad":""
}
function showStudioResult(text,warnings=[]){
 makeStatus(text);
 if(!warnings.length)return;
 const list=el("details"),unique=[...new Set(warnings)];
 const noMatch=/no (matching|usable|titled)|no cited evidence/i;
 const empty=unique.filter(w=>noMatch.test(w)&&!/HTTP|rejected|failed|connect/i.test(w));
 const errors=unique.filter(w=>!empty.includes(w));
 const counts=[];
 if(empty.length)counts.push(tr("No matches","Eşleşme yok")+" · "+empty.length);
 if(errors.length)counts.push(tr("Warnings","Uyarılar")+" · "+errors.length);
 list.append(el("summary",counts.join("  /  ")));
 for(const w of [...errors,...empty])list.append(el("div",w));
 $("makeStatus").append(list)
}
function protect(fn){
 return async(...args)=>{try{return await fn(...args)}catch(e){makeStatus(e.message||String(e),true)}}
}
function hook(id,fn){$(id).onclick=protect(fn)}
function controlButton(parent,label,fn,cls="outline"){
 return button(parent,label,protect(fn),cls)
}
function modelKind(){return val("makeProvider")}
function providerArgs(){
 const p=modelKind();
 const args={provider:p in ports?"local":p,model:val("makeModel").trim()};
 if(p==="managed")args.port=maker.hub?.runtime?.port||0;
 if(p in ports)args.port=Number(val("makePort"));
 if(p==="chatgpt")args.profile=val("profile");
 if(p==="google-account")args.project=val("googleProject").trim();
 if(p in ports||p in remoteHosts&&!loginTypes.includes(p))args.key=val("makeKey").trim();
 return args
}
function refreshCount(){
 const text=val("docSource");
 set("sourceMeta",text.length.toLocaleString()+" / 90 000 "+tr("characters","karakter")+
    (text.length>90000?tr(" · shorten this selection"," · seçimi kısalt"):""));
 $("createDoc").disabled=maker.busy||maker.researchBusy||!text.trim()||text.length>90000;
}
function replaceSource(source,title){
 if(maker.draft)$("reviewScript").value=source;$("docSource").value=source;$("docTitle").value=title||"";refreshCount();showPanel("source")
}
function snapshotText(){
 return visibleRows().map(r=>(session?.source==="mic"?"["+clock(r.start)+"] ":"")+
           (r.kind==="mark"?"★ ":"")+r.text).join("\n")
}
function sourceArgs(){
 return {title:val("docTitle"),source:val("docSource"),web:maker.sources.filter(x=>x.on).map(x=>x.item),guidance:modelKind()==="offline"?"":val("instructions"),enhancements:enhancementOptions.filter(([id])=>$(id).checked).map(([,value])=>value),output:maker.intent||"brief"}
}
function resetModel(){
 maker.serial++;maker.autoCatalogScope="";$("makeModel").value="";$("catalog").replaceChildren();$("makeChoices").hidden=true;
 $("modelScan").disabled=false;
}
function showAccess(){
 const p=modelKind(),a=maker.hub?.accounts,r=maker.hub?.runtime;
 if(!a||!r)return;
 const useAccount=loginTypes.includes(p);
 $("accountLine").hidden=!useAccount;
 $("accountSelect").hidden=$("usageLink").hidden=p!=="chatgpt";
 $("routerLink").hidden=p!=="router-account";
 $("googleSetup").hidden=p!=="google-account";
 $("claudeSetup").hidden=p!=="claude-account";
 $("projectLine").hidden=p!=="google-account";
 if(useAccount){
  const profile=a.profiles.find(user=>user.id===val("profile"));
  const waiting=a.pending.includes(p),linked=p==="chatgpt"?profile?.active:p==="router-account"?a.router:a.cli.includes(p);
  const tool=p==="google-account"?"gcloud":p==="claude-account"?"ant":"";
  const missing=tool&&!a.tools[p];
  set("connectAccount",p==="chatgpt"?"Continue with ChatGPT":linked?tr("Reconnect","Yeniden bağlan"):tr("Connect account","Hesabı bağla"));
  $("connectAccount").disabled=waiting||!!missing;
  $("disconnectAccount").hidden=!linked;
  const state=missing?tr("Install ","Önce şu aracı kur ")+tool+tr(" or use an API key."," veya API anahtarı kullan."):
      waiting?tr("Complete sign-in in your browser.","Tarayıcıdaki girişi tamamla."):
      a.errors[p]||(linked?(p==="chatgpt"&&!profile.plan?tr("Grant plan usage to continue.","Devam etmek için plan kullanımına izin ver."):
                 tr("Connected","Bağlandı")):tr("Disconnected","Bağlı değil"));
  set("accountStatus",state)
 }
 $("modelRunner").hidden=p!=="managed";
 if(p==="managed"){
  if(r.running)$("runner").value=r.kind;
  else if(r.bundled&&!r.installed.ollama)$("runner").value="gguf";
  $("runner").disabled=r.running;
  $("ggufField").hidden=r.running||val("runner")!=="gguf";
  set("runModel",r.running?tr("Stop managed server","Sunucuyu durdur"):tr("Start local server","Yerel sunucuyu başlat"));
  $("runModel").disabled=!r.running&&!r.installed[val("runner")];
  const exe=val("runner")==="gguf"?"llama-server":"ollama";
  const selected=r.kind==="gguf"&&r.path&&val("makeModel")==="hex-helper";
  set("providerHint",selected?r.path.split("/").pop().replace(/^[a-f0-9]{16}-/i,"")+" · 127.0.0.1:"+r.port:
    r.running?tr("Started on 127.0.0.1:","127.0.0.1 üzerinde başlatıldı · ")+r.port+
    tr(". List models after loading finishes.",". Yükleme bitince modelleri listele."):
    r.bundled&&val("runner")==="gguf"?tr("Choose a trusted GGUF for local text chat. Hex Helper includes llama.cpp.","Yerel metin sohbeti için güvendiğin bir GGUF seç. llama.cpp Hex Helper’a dahildir."):
    !r.installed[val("runner")]?tr("Missing executable · ","Kurulu değil · ")+exe:
    tr("Starts your installed runtime on loopback. Use trusted model files only.","Kurulu çalıştırıcıyı yerelde başlatır. Yalnız güvendiğin model dosyalarını kullan."))
 }
}
async function loadAccess(){
 const old=maker.hub?.accounts, next=await api("connections");
 maker.hub=next;
 const a=next.accounts;
 let profile=val("profile");
 if(old?.pending.includes("chatgpt")&&!a.pending.includes("chatgpt")&&!a.errors.chatgpt){
   profile=a.profiles.find(x=>!old.profiles.some(y=>y.id===x.id))?.id||profile;
   if(modelKind()==="chatgpt")resetModel()
 }
 if(!old||profile&&!a.profiles.some(x=>x.id===profile)||!profile&&!old.profiles.length)profile=a.profiles.find(x=>x.active)?.id||a.profiles[0]?.id||"";
 $("profile").replaceChildren(...a.profiles.map(x=>new Option(x.label,x.id)),
    new Option(tr("Add account","Hesap ekle"),""));
 $("profile").value=profile;
 showAccess();clearTimeout(maker.pollTimer);
 if(a.pending.length&&$("creator").open)maker.pollTimer=setTimeout(protect(loadAccess),1500);
 await discoverConnectedModel()
}
function canDiscoverConnectedModel(){
 const p=modelKind(),a=maker.hub?.accounts;
 if(!a||a.pending.includes(p)||p==="google-account")return false;
 if(p==="chatgpt")return a.profiles.some(x=>x.id===val("profile")&&x.active&&x.plan);
 if(p==="router-account")return !!a.router;
 return p==="claude-account"&&a.cli.includes(p)
}
async function discoverConnectedModel(){
 if(!$("creator").open||!canDiscoverConnectedModel()||val("makeModel").trim())return;
 const scope=modelKind()+":"+val("profile");
 if(maker.autoCatalogScope===scope)return;
 maker.autoCatalogScope=scope;
 try{await scanCatalog(true)}catch(e){
  makeStatus(tr("Account connected, but model discovery failed. Retry List models or enter an accessible model ID. ","Hesap bağlı, ancak model taraması başarısız. Modelleri yeniden listele veya erişebildiğin model kimliğini gir. ")+e.message,true)
 }
}
function setProvider(initial=false){
 const p=modelKind(),remote=p in remoteHosts,offline=p==="offline",account=loginTypes.includes(p);
 $("apiSwitch").hidden=!["openai","chatgpt"].includes(p);
 set("apiSwitch",p==="openai"?tr("Use ChatGPT login","ChatGPT ile giriş yap"):tr("Use an OpenAI API key","OpenAI API anahtarı kullan"));
 resetModel();$("makeKey").value="";
 $("portLine").hidden=!(p in ports);
 $("keyLine").hidden=offline||account||p==="managed";
 $("modelLine").hidden=offline;
 $("modelScan").hidden=p==="google-account";
 $("instructionsLine").hidden=offline;
 $("makeMode").disabled=offline;
 if(p in ports){
  $("makePort").value=ports[p]||Number(val("port"));
  if(initial&&Number(val("makePort"))===Number(val("port")))$("makeModel").value=val("model")
 }
 $("cloudBadge").classList.toggle("remote",remote);
 set("cloudBadge",remote?tr("External","Harici"):offline?tr("Offline","Çevrimdışı"):tr("Local","Yerel"));
 const hints={
  offline:tr("Keeps original sentences. Language sets output labels. Connect a model to translate.","Özgün cümleleri korur. Dil, çıktı başlıklarını belirler. Çeviri için bir model bağla."),
  chatgpt:tr("Eligible requests use your ChatGPT plan or credits.","Uygun istekler ChatGPT planını veya kredilerini kullanır."),
  "google-account":tr("Uses gcloud OAuth with a billed Vertex AI project and a model available globally.",
     "gcloud OAuth kullanır. Faturalandırması açık Vertex AI projesi ve global bölgede kullanılabilir model gerekir."),
  "claude-account":tr("Uses the Anthropic ant CLI and your Claude Console workspace billing.",
     "Anthropic ant aracıyla Claude Console çalışma alanını ve onun faturalandırmasını kullanır."),
  "router-account":tr("OpenRouter OAuth creates a key. Pick a model such as deepseek/… . OpenRouter and its provider receive the text and OpenRouter bills you.",
     "OpenRouter OAuth bir anahtar oluşturur. deepseek/… gibi bir model seç. Metin OpenRouter ve model sağlayıcısına gider. Ücreti OpenRouter alır."),
  router:tr("OpenRouter routes the text to the selected provider.","OpenRouter metni seçilen sağlayıcıya aktarır.")
 };
 set("providerHint",hints[p]||(remote?tr("API calls may incur charges. The key is held in memory; add the model to reuse it in this app session.",
  "API istekleri ücretli olabilir. Anahtar bellekte tutulur; bu oturumda yeniden kullanmak için modeli ekle."):
  tr("Key optional. Check whether your server relays data.","Anahtar isteğe bağlı. Sunucunun verileri dışarı aktarıp aktarmadığını kontrol et.")));
 set("sendInfo",offline?tr("The original text stays on this computer.","Kaynak metin bu bilgisayarda kalır."):
  tr("Review your source before sending. Only the title, visible source, instructions and writing options are used. No audio.",
  "Göndermeden önce metni incele. Yalnızca başlık, bu alandaki metin, istekler ve yazım ayarları kullanılır. Ses gönderilmez."));
 showAccess();syncResearch();syncWorkspaceConnection()
}
function preferredTextModel(entries){
 // Work exclusively from IDs the provider actually returned. Exclude known
 // non-generation endpoints even when a provider omits its capability flags.
 const text=entries.filter(m=>!m.embedding&&!m.nonText);
 return text.find(m=>m.recommended)||text.find(m=>/^(gpt-|claude-|gemini-|deepseek-)/i.test(m.id)&&!/preview|experimental|deprecated/i.test(m.id))||text[0]
}
async function scanCatalog(automatic=false){
 const rev=++maker.serial,prior=val("makeModel");
 $("modelScan").disabled=true;$("saveWorkspaceModel").disabled=true;
 makeStatus(tr("Looking for available text models…","Kullanılabilir metin modelleri aranıyor…"));
 try{
  const result=(await api("catalog",providerArgs())).filter(m=>!m.embedding&&!m.nonText);
  if(rev!==maker.serial)return;
  populateModelPicker("makeChoices","makeModel",result);
  $("catalog").replaceChildren(...result.map(m=>new Option(m.label,m.id)));
  // A manually entered model can be valid even when omitted from a catalog.
  const selected=result.find(m=>m.id===val("makeModel"))||(!val("makeModel").trim()?preferredTextModel(result):null);
  if(selected)$("makeModel").value=selected.id;
  else if(prior&&!val("makeModel").trim())$("makeModel").value=prior;
  $("makeChoices").value=result.some(m=>m.id===val("makeModel"))?val("makeModel"):"";
  syncResearch();
  makeStatus(result.length?result.length+tr(" text models available. Choose a model, then add it to the workspace."," metin modeli kullanılabilir. Modeli seç ve çalışma alanına ekle."):
   tr("No text models returned. Enter a supported model ID or use another connection.","Metin modeli bulunamadı. Desteklenen model kimliğini gir veya başka bağlantı kullan."),!result.length);
  if(automatic!==true&&result.length)$("makeChoices").focus();
  return result
 }finally{if(rev===maker.serial){$("modelScan").disabled=false;syncWorkspaceConnection()}}
}
async function connectAccount(){
 const p=modelKind();
 if(!confirm(tr("Open the sign-in flow and save this connection on this device for ","Girişi açıp bağlantıyı bu bilgisayara kaydetmek istiyor musun?\n")+
            remoteHosts[p]+"?"))return;
 await api("link",{provider:p,profile:p==="chatgpt"?val("profile"):""});
 resetModel();await loadAccess()
}
async function endAccount(){
 const p=modelKind();
 if(!confirm(tr("Sign out of this Hex Helper connection?","Bu Hex Helper bağlantısından çıkış yapılsın mı?")))return;
 const result=await api("unlink",{provider:p,profile:val("profile")});
 forgetWorkspaceAccount(p,val("profile"));
 resetModel();await loadAccess();
 if(!result.revoked)makeStatus(tr("Disconnected in the app. Revoke the grant or key in your provider settings.",
   "Uygulamadaki bağlantı kesildi. Sağlayıcı ayarlarından anahtarı veya izni de iptal et."),true)
}
async function runModel(){
 const r=maker.hub.runtime;
 if(r.running){
  if(!confirm(tr("Stop the server started by Hex Helper?","Hex Helper’ın başlattığı sunucu durdurulsun mu?")))return;
  await api("runtime-stop",{port:r.port});resetModel()
 }else{
  resetModel();
  await api("runtime-start",{kind:val("runner"),path:val("modelFile"),compute:val("modelCompute")});
  if(val("runner")==="gguf")$("makeModel").value="hex-helper"
 }
 await loadAccess()
}
function saveSourceComments(){
 const remote=modelKind() in remoteHosts;
 return remote?tr("Your provider may store data and charge for these calls.","Sağlayıcı verileri saklayabilir ve ücret alabilir."):
   tr("The local server may forward data.","Yerel sunucu veriyi dışarı aktarabilir.")
}
function lockMaker(value){
 maker.busy=value;$("makeFields").disabled=value;
 $("reviewDock").disabled=value;$("makeTabs").inert=value;$("draftView").inert=value;$("visualExample").disabled=value;
 $("createDoc").hidden=value;$("cancelDoc").hidden=!value;
 for(const id of ["searchWeb","researchQuery","researchSuggest","researchTranscript","researchAuto","researchDuring","makeIntent","docSource","docTitle","instructions","useRows","appendNote","useDemo","loadDoc","redact"])$(id).disabled=value;
 $("researchChoices").disabled=value;$("enhancementChoices").disabled=value;paintSources();syncResearch();refreshCount()
}
async function draftFromProduction(state,src,lang){
 if(state.draft)return state.draft;
 if(!state.unstructured)throw Error(tr("No usable draft returned.","Kullanılabilir taslak dönmedi."));
 const raw=Array.from(state.unstructured);
 const chunks=[];for(let i=0;i<raw.length&&chunks.length<14;i+=3600)chunks.push(raw.slice(i,i+3600).join("").trim());
 const sections=chunks.filter(Boolean).map((body,i)=>({title:tr("Section ","Bölüm ")+(i+1),body,points:[],notes:"",refs:[]}));
 // Preserve selected sources, but never invent references for unstructured text.
 return api("draft",{draft:{title:src.title||tr("Model notes","Model notları"),summary:raw.slice(0,800).join(""),sections,web:src.web||[],lang,actions:[],sources:src.source.split("\n")}})
}
function canUseNativeSearch(model){
 return !!model?.model&&(model.provider==="chatgpt"&&!!model.profile||model.provider==="openai"&&!!model.key)
}
function researchRequest(model,query,engines,lang){
 return {...(engines.includes("openai")?model:{}),query:query.trim(),engines,lang:lang==="auto"?language:lang,allowSearch:true}
}
async function suggestSearch(model,query){
 return api("research-plan",{...model,query:query.trim(),allowCloud:model.provider in remoteHosts})
}
// The selected model plans from actual transcript passages, then only its
// bounded public queries are sent to expressly enabled search sources.
async function autoResearchPlan(model,source,title,output,engines,lang,cancel=()=>false,progress=()=>{},follow=false,request=""){
 if(!model.model||model.provider==="offline")throw Error(tr("Choose a connected model for transcript research.","Transkript araştırması için bağlı model seç."));
 if(!engines.length)throw Error(tr("Choose at least one research source.","En az bir araştırma kaynağı seç."));
 const chars=Array.from(source),sampled=chars.length>90000;
 const reviewed=sampled?[0,1,2,3].map(i=>{const start=Math.floor((chars.length-20000)*i/3);return chars.slice(start,start+20000).join("")}).join("\n\n[... omitted passages ...]\n\n"):source;
 const args={...model,source:reviewed,title,output,request,allowPlan:true,allowCloud:model.provider in remoteHosts};
 const plan=await api("research-transcript-plan",args);
 plan.sampled=plan.sampled||sampled;
 const items=[],problems=new Map(),paused=new Set(),seen=new Set(),searched=[];
 const search=async topic=>{
  const active=engines.filter(x=>!paused.has(x));
  if(cancel()||!active.length||searched.length>=4||!topic.query||searched.some(x=>x.query.toLowerCase()===topic.query.toLowerCase()))return;
  searched.push(topic);progress(topic.query);
  try{
   const r=await api("research",researchRequest(model,topic.query,active,lang));
   if(cancel())return;
   let added=0;
   for(const item of r.items||[]){
    const key=item.url.replace(/\/+$/,"");if(seen.has(key))continue;
    seen.add(key);items.push(item);if(++added===4||items.length===16)break
   }
   for(const id of active)if(r.items?.some(x=>x.engine===id))problems.delete(id);
   for(const err of r.errors||[]){
    if(items.some(x=>x.engine===err.engine)&&/no (matching|usable|titled)/i.test(err.message))continue;
    const name=researchOptions.find(([,e])=>e===err.engine)?.[2]||err.engine;
    problems.set(err.engine,err.message.startsWith(name)?err.message:name+" · "+err.message);
    // One rejected/billable request is enough for this research run.
    if(err.engine==="openai"||/HTTP (401|403|429)/.test(err.message))paused.add(err.engine)
   }
  }catch(e){problems.set("network",e.message)}
 };
 const topics=plan.queries||[];
 for(const topic of topics.slice(0,follow?3:4))await search(topic);
 if(follow&&!cancel()&&searched.length&&engines.some(e=>!paused.has(e))){
  try{
   progress(tr("Reviewing evidence","Kanıtlar inceleniyor"));
   const next=await api("research-transcript-plan",{...args,followUp:true,searched:searched.map(t=>t.query),evidence:items});
   if(next.queries?.length)await search(next.queries[0]);
   else if(!items.length&&topics.length>3)await search(topics[3])
  }catch(e){problems.set("follow",e.message)}
 }
 // Automatic research only. Keep the four-query ceiling, avoid
 // extra paid searches and use only already approved public terms.
 if(!items.length&&searched.length&&searched.length<4&&!cancel()){
  const shorter=searched[0].query.trim().split(/\s+/);
  const retry=engines.filter(x=>["wiki","openaire"].includes(x)&&/no (matching|usable)/i.test(problems.get(x)||""));
  if(shorter.length>2&&retry.length){
   for(const id of engines)if(!retry.includes(id))paused.add(id);
   await search({query:shorter.slice(0,2).join(" ")})
  }
 }
 plan.queries=searched;
 return {plan,items,errors:[...new Set(problems.values())]}

}
async function researchTranscript(automatic=false){
 if(maker.busy||maker.researchBusy)return false;
 const model=providerArgs(),source=val("docSource"),title=val("docTitle");
 const choices=researchOptions.filter(([id])=>$(id).checked&&!$(id).disabled);
 const follow=$("researchFollow").checked;
 const key=JSON.stringify([source,title,{...model,key:undefined},maker.intent,val("makeLang"),follow,choices.map(x=>x[1])]);
 if(automatic&&maker.researchKey===key)return true;
 if(!source.trim()||!model.model||modelKind()==="offline"||!choices.length)throw Error(tr("Add a transcript, select a connected model and choose research sources.","Transkript ekle, bağlı model ve araştırma kaynakları seç."));
 if(!confirm(tr("Analyze the reviewed transcript with the selected model, then automatically send up to four model-generated search queries to the selected sources? Review results before sharing. Private details may be exposed if present; mask sensitive information first. Provider charges may apply.","İncelenen transkript seçilen modelle analiz edilsin, ardından modelin oluşturduğu en fazla dört sorgu seçili kaynaklara otomatik gönderilsin mi? Paylaşmadan sonuçları denetle. Özel bilgiler açığa çıkabilir; önce hassas bilgileri maskele. Sağlayıcı ücret alabilir.")+"\n"+choices.map(([, ,name])=>name).join(", ")+(follow?tr("\nThe model may review these results in a second request.","\nModel sonuçları ikinci bir istekte inceleyebilir."):"")))return false;
 maker.researchBusy=true;syncResearch();refreshCount();
 const initial=maker.sources;
 const changed=()=>!$("creator").open||maker.sources!==initial||val("docSource")!==source||val("docTitle")!==title||JSON.stringify(providerArgs())!==JSON.stringify(model);
 try{
  makeStatus(tr("Inspecting transcript for evidence gaps…","Transkriptte araştırma gerektiren konular inceleniyor…"));
  const r=await autoResearchPlan(model,source,title,maker.intent||"brief",choices.map(([,e])=>e),val("makeLang"),changed,q=>makeStatus(tr("Researching · ","Araştırılıyor · ")+q),follow);
  if(changed())return false;
  const panel=$("researchPlanTopics");panel.replaceChildren();panel.hidden=false;
  if(r.plan.sampled)panel.append(el("small",tr("Long transcript: representative passages were analyzed.","Uzun transkript: temsili bölümler incelendi.")));
  for(const topic of r.plan.queries||[]){
   const row=el("div",null,"researchTopic");row.append(el("strong",topic.query),el("small",topic.reason));panel.append(row)
  }
  if(!(r.plan.queries||[]).length)panel.append(el("small",tr("The model found no useful external research topics.","Model yararlı bir dış araştırma konusu bulmadı.")));
  maker.sources=initial.filter(x=>x.on);
  for(const item of r.items)if(maker.sources.length<($("researchDuring").checked?12:16)&&!maker.sources.some(x=>x.item.url===item.url))maker.sources.push({item,on:true});
  maker.researchKey=r.items.length?key:"";paintSources();
  const selected=maker.sources.filter(x=>x.on).length;
  makeStatus(tr("Sources found ","Bulunan kaynak ")+r.items.length+tr(" · selected "," · seçilen ")+selected+
   (r.errors.length?" · "+r.errors.join(" · "):""),!selected&&!!r.errors.length);
  return true
 }finally{maker.researchBusy=false;syncResearch();refreshCount()}
}
async function generate(refine=false,forceResearch=false,request=""){
 if(maker.busy||maker.researchBusy)return;
 if(!refine&&maker.tab!=="source"){showPanel("source");makeStatus(tr("Review the source and generate again.","Kaynağı kontrol et, sonra yeniden oluştur."));return}
 const kind=modelKind(),opts=providerArgs();
 if(kind!=="offline"&&!opts.model)throw Error(tr("Choose a model first.","Önce bir model seç."));
 if(!refine&&maker.draft&&!confirm(tr("Replace the current draft when ready?","Yeni sonuç hazır olduğunda mevcut taslak değiştirilsin mi?")))return;
 if(!refine&&$("researchAuto")?.checked&&kind!=="offline"){
  if(!await researchTranscript(true))return;
 }
 if(refine&&kind==="offline")throw Error(tr("Connect a model to enhance the existing draft.","Mevcut taslağı geliştirmek için model bağla."));
 const previous=refine?selectedEvidence(maker.draft,sourceArgs().web):null;
 const during=kind!=="offline"&&(forceResearch||$("researchDuring").checked);
 const illustrate=kind!=="offline"&&$("illustrate").checked;
 const images=illustrate?maker.images.approve(1):{};
 if(!images)return;
 const designSlides=maker.intent==="slides",designWeb=maker.intent==="web";
 const visualDesign=$("enhanceVisuals").checked;
 const engines=researchOptions.filter(([id])=>$(id).checked&&!$(id).disabled).map(([,value])=>value);
 if(during&&!engines.length)throw Error(tr("Select a research source first.","Önce araştırma kaynağı seç."));
 if(during&&(!confirm(tr("Allow the model to research gaps during creation? Up to four automatic public search queries will be sent to selected providers; review sensitive details first. An extra model request may verify citations. Charges may apply.","Model üretim sırasında eksikleri araştırsın mı? Seçili sağlayıcılara en fazla dört otomatik arama sorgusu gönderilir; önce hassas bilgileri denetle. Atıflar için bir ek model isteği yapılabilir. Ücret oluşabilir.")+"\n"+engines.join(", "))))return;
 const input=sourceArgs(),original=JSON.stringify(input);
 if(request)input.guidance=[input.guidance,request].filter(Boolean).join("\n");
 const src=refine?{...input,source:previous.sources.join("\n"),web:[...(previous.web||[]),...input.web.filter(x=>!(previous.web||[]).some(w=>w.url===x.url))].slice(0,16),calls:1}:await api("prepare",input);
 if(kind!==modelKind()||original!==JSON.stringify(sourceArgs())||
    JSON.stringify(opts)!==JSON.stringify(providerArgs())||maker.busy||!$("creator").open)return;
 const remote=kind in remoteHosts;
 const total=src.source.length+(src.web||[]).reduce((n,x)=>n+x.title.length+x.text.length,0);
 const target=globalThis.HexRemote?location.host:remote?remoteHosts[kind]:"127.0.0.1:"+opts.port;
 if(kind!=="offline"&&!confirm((refine?tr("Send the current draft and cited excerpts for enhancement to ","Mevcut taslak ve alıntılar geliştirilmek üzere şuraya gönderilsin mi?\n"):tr("Send the reviewed text to ","İncelenen metin şuraya gönderilsin mi?\n"))+
   target+" · "+opts.model+"\n"+total+tr(" source characters · "," kaynak karakteri · ")+
   (src.calls+(during?(refine?2:3):0)+(illustrate?1:0)+(visualDesign?Math.ceil((previous?.sections.length||Number(val("makeSize"))||5)/4)+(refine?0:1):0))+tr(" model requests (estimate)\n"," model isteği (tahmini)\n")+saveSourceComments()))return;
 lockMaker(true);makeStatus(tr("Preparing…","Hazırlanıyor…"));
 try{
  const state=await studioJob({...opts,...src,size:Number(val("makeSize")),lang:val("makeLang"),
     mode:val("makeMode"),allowCloud:remote,refine:previous,illustrate,...images,visualDesign,designSlides,designWeb,researchDuring:during,allowResearchDuring:during,researchEngines:engines},kind);
  if(state){
    maker.previous=maker.draft;
    maker.researchReceipt=[...(state.researchQueries||[]).map(x=>x.query),...(state.photoQueries||[])];
    maker.designReceipt=updateDesignReceipt(state);maker.reviewIds=state.researchReview||[];
    if(state.unstructured){
      maker.draft=await draftFromProduction(state,src,val("makeLang"));
      maker.raw=state.unstructured;
      makeStatus(tr("The model returned plain text. Review and edit the sections. The full response is available below.",
        "Model düz metin döndürdü. Bölümleri gözden geçir ve düzenle. Tam yanıt aşağıda."),true)
    }else{
     maker.draft=state.draft;maker.raw="";
     if(during||refine||maker.draft.web?.length){maker.sources=(maker.draft.web||[]).map(item=>({item,on:true}));paintSources()}
     makeStatus(kind==="offline"?tr("Sentence selection ready. Edit before sharing.","Cümle seçkisi hazır. Paylaşmadan önce düzenleyebilirsin."):
        tr("Draft ready. Verify the claims against source excerpts.","Taslak hazır. İddiaları kaynak satırlarıyla karşılaştır."))
    }
    if(!refine)resetReview();else rememberEdition();maker.theme=maker.draft.theme||"ink";
    maker.page=0;maker.files=[];showPanel(maker.intent||"brief");
    if(state.warnings?.length)showStudioResult($("makeStatus").textContent,state.warnings);
  }
 }finally{maker.ticket=null;lockMaker(false)}
}
async function studioJob(args,kind){
  maker.cancelReview=false;
  const result=await api("compose",args);
  if(maker.cancelReview){await api("production",{...result,cancel:true});return}
  maker.ticket=result.ticket;
  while(maker.ticket===result.ticket){
   await new Promise(resolve=>setTimeout(resolve,kind==="offline"?75:650));
   if(maker.ticket!==result.ticket)return;
   const state=await api("production",result);
   if(maker.ticket!==result.ticket)return;
   if(state.state==="running"){
    const phases={finishDeck:tr("Reviewing the full project","Tüm çalışma inceleniyor"),review:tr("Checking changes","Değişiklikler denetleniyor"),design:tr("Designing diagrams and interactions","Şemalar ve etkileşimler tasarlanıyor"),generateImage:tr("Generating an illustration","Görsel üretiliyor"),illustrate:tr("Finding photos","Görseller aranıyor"),plan:tr("Finding evidence gaps","Kanıt eksikleri aranıyor"),search:tr("Researching during creation","Üretim sırasında araştırılıyor"),refine:tr("Enhancing draft","Taslak geliştiriliyor")};
    makeStatus((phases[state.phase]||tr("Preparing draft","Taslak hazırlanıyor"))+" · "+Math.max(1,state.step)+" / "+state.total);
    continue
   }
   if(state.state==="error")throw Error(state.message);
   if(state.state==="ready")return finishDrawings(state);
   return null
  }
  return null
}
async function stopGeneration(){
 const ticket=maker.ticket;
 if(!ticket){
  maker.cancelReview=true;
  makeStatus(tr("Stopping after the current request…","Güncel istekten sonra durduruluyor…"));
  return
 }
 maker.ticket=null;
 await api("production",{ticket,cancel:true});
 makeStatus(tr("No further requests will be made. A running request may still complete.",
  "Yeni istek gönderilmeyecek. Başlamış istek yine de tamamlanabilir."))
}

function showPanel(name){
 if(globalThis.HexRemote)$("creator").scrollTop=0;
 if(name!==maker.tab){maker.slideOnly=false;if(["slides","web","brief","report"].includes(name)){maker.scope=null;maker.scopeLost=false}}
 switchEdition(name);
 const d=maker.draft;
 if(!d)name="source";
 maker.tab=name;refreshReview();
 for(const n of ["source","brief","report","slides","web","edit","save"]){
  const btn=$(n+"Tab");btn.disabled=n!=="source"&&!d;
  btn.classList.toggle("on",n===name);
  btn.setAttribute("aria-pressed",n===name?"true":"false")
 }
 $("sourceView").hidden=name!=="source";$("draftView").hidden=name==="source";
 $("makeBody").scrollTop=0;
 const body=$("draftView");body.replaceChildren();
 if(name==="source")return;
 if(name==="edit"){editDraft(body,d);return}
 if(["brief","report","slides","web"].includes(name)){
  const bar=el("div",null,"enhanceToolbar");
  controlButton(bar,tr("Refine with cited excerpts","Atıflarla düzenle"),async()=>{maker.intent=maker.output=name; $("makeIntent").value=name;if(name==="slides"||name==="web")$("enhanceVisuals").checked=true;showPanel("source");syncResearch();await generate(true)},"outline");
  controlButton(bar,tr("Research & enhance","Araştır ve zenginleştir"),async()=>{maker.intent=maker.output=name;$("makeIntent").value=name;if(name==="slides"||name==="web")$("enhanceVisuals").checked=true;showPanel("source");$("researchBox").open=true;syncResearch();await generate(true,true)},"outline");
  if(!globalThis.HexRemote)body.append(bar);
  if(maker.designReceipt)body.append(el("small",maker.designReceipt,"designReceipt"));
  if(maker.reviewIds?.length){
   const review=el("details",null,"researchReceipt");
   review.append(el("summary",tr("For review · not cited","İncelenecek · atıf yapılmadı")+" · "+maker.reviewIds.length));
   for(const id of maker.reviewIds){
    const item=d.web?.[id-1];if(!item)continue;
    const block=el("section");block.append(sourceLink(item,id),el("p",item.text));review.append(block)
   }
   controlButton(review,tr("Review source selection","Kaynak seçimini incele"),()=>{showPanel("source");$("researchBox").open=true;$("researchBox").scrollIntoView()});
   body.append(review)
  }
  if(maker.researchReceipt?.length){
   const log=el("details",null,"researchReceipt");log.append(el("summary",tr("Searches during creation","Üretim sırasındaki aramalar")+" · "+maker.researchReceipt.length));
   for(const q of maker.researchReceipt)log.append(el("p",q));
   body.append(log)
  }
 }
 if(name==="slides"){deckPreview(body,d);return}
 if(name==="web"){interactivePreview(body,d);return}
 if(name==="save"){savePanel(body,d);return}
 const paper=el("article",null,"reportPage");
 paper.append(el("small",name==="report"?tr("REPORT","RAPOR"):tr("BRIEF","ÖZET")),
  el("h1",d.title),el("p",d.summary,"lead"));
 if(name==="report")for(const [i,s] of d.sections.entries()){
  paper.append(el("h2",String(i+1).padStart(2,"0")+"   "+s.title));
  if(s.body)paper.append(el("p",s.body));
  const bullets=el("ul");
  for(const item of s.points)if(!s.body.includes(item.replace(/…$/,"")))bullets.append(el("li",item));
  if(bullets.childElementCount)paper.append(bullets);
  if(s.refs.length){
   const list=el("details",null,"citations");
   list.append(el("summary",tr("Source passages","Kaynak satırları")+"   "+s.refs.map(i=>"["+i+"]").join(" ")));
   for(const id of s.refs)list.append(el("p","["+id+"] "+d.sources[id-1]));
   paper.append(list)
  }
  for(const id of s.webRefs||[])if(d.web?.[id-1])paper.append(sourceLink(d.web[id-1],id))
 }
 if(d.web?.length){
  paper.append(el("h2",tr("Web sources","İnternet kaynakları")));
  d.web.forEach((v,i)=>paper.append(sourceLink(v,i+1)))
 }
 if(d.actions.length){
  paper.append(el("h2",tr("Next steps","Sonraki adımlar")));
  const tasks=el("ul",null,"checkList");
  for(const a of d.actions)tasks.append(el("li",a));
  paper.append(tasks)
 }
 if(maker.raw){
  const more=el("details");more.append(el("summary",tr("Full response","Tam yanıt")),el("pre",maker.raw));paper.append(more)
 }
 if(name==="brief"){
  const row=el("div",null,"flexLine rowActions");
  controlButton(row,tr("Copy brief","Özeti kopyala"),()=>clipboard(d.summary),"outline");
  controlButton(row,tr("View report","Raporu gör"),()=>showPanel("report"),"outline");
  controlButton(row,tr("Present","Sunumu aç"),()=>showPanel("slides"),"primary");
  paper.append(row)
 }
 body.append(paper)
}
function chapters(d){
 const pages=[{cover:true,title:d.title,body:d.summary,points:[],notes:"",refs:[]}];
 const parts=d.sections.map((s,i)=>({...s,origin:i+1}));
 if(d.actions.length)parts.push({actions:true,title:tr("Next steps","Sonraki adımlar"),points:d.actions,notes:"",refs:[]});
 if(d.web?.length)parts.push({reference:true,title:tr("References","Kaynaklar"),points:d.web.map((w,i)=>"[W"+(i+1)+"] "+w.title+" · "+w.url),notes:"",refs:[]});
 for(const s of parts){
  const lines=s.points.length?s.points:[s.body];
  const step=["concept","comparison"].includes(s.visual?.kind)?lines.length:4;
  const split=lines.length>step||!!(s.visual&&s.photo);
  for(let n=0;n<lines.length;n+=step){
   pages.push({...s,split,offset:n,visual:n?null:s.visual,photo:n||s.visual?null:s.photo,points:lines.slice(n,n+step),
    title:s.title+(lines.length>step&&n?" · "+(1+n/step):"")});
   if(!n&&s.visual&&s.photo)pages.push({...s,split,photoOnly:true,visual:null,points:[s.photo.alt||s.body]})
  }
 }
 return pages
}
function deckPreview(body,d){
 const deck=chapters(d);
 maker.page=Math.min(maker.page,deck.length-1);
 const viewer=el("div",null,"deckViewer");
 const frame=el("div",null,"previewFrame"),toolbar=el("div",null,"flexLine deckControls"),
   label=el("b"),notes=el("div",null,"talkingPoints");
 const go=dir=>{maker.page=Math.max(0,Math.min(deck.length-1,maker.page+dir));drawSlide()};
 const prev=controlButton(toolbar,"←",()=>go(-1));toolbar.append(label);
 const next=controlButton(toolbar,"→",()=>go(1));
 toolbar.append(el("div",null,"spacer"));
 const theme=el("select");theme.setAttribute("aria-label",tr("Theme","Tema"));
 for(const [id,name] of studioThemes())theme.add(new Option(name,id));
 theme.value=maker.theme;theme.onchange=()=>{d.theme=maker.theme=theme.value;drawSlide()};toolbar.append(theme);
 controlButton(toolbar,tr("Full screen","Tam ekran"),async()=>{
  if(document.fullscreenElement)await document.exitFullscreen();
  else if(viewer.requestFullscreen)await viewer.requestFullscreen();
  else throw Error(tr("Use browser full screen.","Tarayıcı tam ekranını kullan."))
 },"primary");
 function drawSlide(){
   const p=deck[maker.page],cover=!maker.page;
   if(p.reference)maker.slideOnly=false;
   paintScope();
   label.textContent=(maker.page+1)+" / "+deck.length;
   prev.disabled=cover;next.disabled=maker.page===deck.length-1;
   frame.className="previewFrame "+maker.theme+(cover?" cover":"")+(p.visual?" hasVisual":"")+(p.photo?" hasPhoto":"");
   const head=el("div",null,"previewHead");
   head.append(el("b","HEX HELPER     /     JARVIS"),el("span",label.textContent));
   const pageTitle=el("h1",p.title);
   frame.replaceChildren(head,pageTitle);
   if(cover){
    const abstract=el("p",p.body);
    const wave=el("div",null,"soundGlyph");
    for(let i=0;i<27;i++)wave.append(el("b",null,"meter"+(1+Math.round(8*Math.abs(Math.sin(i*1.1))*Math.sin(i*Math.PI/26)))));
    frame.append(abstract,wave)
   }else{
    const list=el("ol");
    p.points.forEach((v,i)=>{const li=el("li");li.append(el("b",String(i+1).padStart(2,"0")),el("span",v));list.append(li)});
    frame.append(list);if(p.photo)frame.append(draftPhoto(p.photo));if(p.visual){const visual=studioVisual(p.visual,d.lang,false);if(visual)frame.append(visual)}
   }
   frame.append(el("small",[...p.refs.map(n=>"["+n+"]"),...(p.webRefs||[]).map(n=>"[W"+n+"]")].join(" ")));
   notes.replaceChildren(el("h2",tr("Speaker notes","Konuşmacı notları")),
      el("p",p.notes||p.body||p.points.join("\n")))
 }
 viewer.tabIndex=0;
 viewer.onkeydown=ev=>{
  if(ev.target===theme)return;
  if(["ArrowLeft","ArrowRight"].includes(ev.key)){ev.preventDefault();go(ev.key==="ArrowLeft"?-1:1)}
 };
 viewer.append(frame,toolbar);body.append(viewer,notes,
    el("p",tr("Slide preview. Visuals export as editable PowerPoint shapes. Full text remains in speaker notes.",
      "Slayt önizlemesi. Grafikler düzenlenebilir PowerPoint şekilleri olarak dışa aktarılır. Tam metin konuşmacı notlarında kalır."),"fineprint"));
 drawSlide();viewer.focus()
}
function editorField(parent,title,value,fn,lines,limit){
 const label=el("label",title),input=el(lines?"textarea":"input");
 input.value=value;if(lines)input.rows=lines;input.maxLength=limit;
 input.oninput=()=>fn(input.value);
 label.append(input);parent.append(label);return input
}
function editDraft(body,d){
 const wrap=el("div",null,"editor");
 const many=t=>t.split("\n").map(x=>x.trim()).filter(Boolean);
 editorField(wrap,tr("Title","Başlık"),d.title,v=>d.title=v,0,180);
 editorField(wrap,tr("Brief","Özet"),d.summary,v=>d.summary=v,4,4000);
 for(const [i,s] of d.sections.entries()){
  const block=el("section",null,"editBlock"),head=el("div",null,"flexLine");
  head.append(el("b",tr("Section ","Bölüm ")+(i+1)),el("div",null,"spacer"));
  function move(n){[d.sections[i],d.sections[n]]=[d.sections[n],d.sections[i]];redraw(n)}
  controlButton(head,"↑",()=>move(i-1),"").disabled=!i;
  controlButton(head,"↓",()=>move(i+1),"").disabled=i===d.sections.length-1;
  controlButton(head,tr("Remove","Sil"),()=>{
   if(confirm(tr("Remove this section?","Bu bölüm silinsin mi?"))){d.sections.splice(i,1);redraw(Math.max(i-1,0))}
  },"").disabled=d.sections.length<2;
  block.append(head);
  editorField(block,tr("Heading","Bölüm başlığı"),s.title,v=>s.title=v,0,160);
  editorField(block,tr("Report paragraph","Rapor paragrafı"),s.body,v=>s.body=v,4,4000);
  editorField(block,tr("Slide points · one per line, up to 6","Slayt maddeleri · her satıra bir, en fazla 6"),
    s.points.join("\n"),v=>s.points=many(v),4,2705);
  editorField(block,tr("Speaker notes","Konuşmacı notları"),s.notes,v=>s.notes=v,3,2400);
  editStudioPhoto(block,d,s,()=>redraw(i));
  if(s.visual){const v=studioVisual(s.visual,d.lang,false);if(v)block.append(v);controlButton(block,tr("Remove visual","Görseli kaldır"),()=>{s.visual=null;redraw(i)})}
  editorField(block,tr("Study question","Çalışma sorusu"),s.question||"",v=>s.question=v,2,400);
  editorField(block,tr("Answer","Yanıt"),s.answer||"",v=>s.answer=v,3,1100);
  if(d.web?.length)editorField(block,tr("Web source numbers","İnternet kaynak numaraları"),(s.webRefs||[]).join(", "),v=>s.webRefs=[...new Set((v.match(/\d+/g)||[]).map(Number).filter(n=>n>0&&n<=d.web.length))],0,70);
  const refField=editorField(block,tr("Source numbers","Kaynak numaraları"),s.refs.join(", "),v=>{
    s.refs=[...new Set((v.match(/\d+/g)||[]).map(Number).filter(n=>n>0&&n<=d.sources.length))].slice(0,12)
  },0,120);
  refField.onchange=()=>refField.value=s.refs.join(", ");
  wrap.append(block)
 }
 function redraw(n){
  showPanel("edit");$$("#draftView .editBlock")[n]?.scrollIntoView({block:"start"})
 }
 controlButton(wrap,tr("+ Add section","+ Bölüm ekle"),()=>{
  d.sections.push({title:"",body:"",points:[],notes:"",refs:[]});redraw(d.sections.length-1)
 }).disabled=d.sections.length>=14;
 editorField(wrap,tr("Next steps · one per line","Sonraki adımlar · her satıra bir"),d.actions.join("\n"),v=>d.actions=many(v),4,16800);
 const refs=el("details");
 refs.append(el("summary",tr("All source passages","Tüm kaynak satırları")),
    el("pre",d.sources.map((v,i)=>"["+(i+1)+"] "+v).join("\n")));
 wrap.append(refs);
 controlButton(wrap,tr("Review changes","Değişiklikleri incele"),async()=>{
   maker.draft=await api("draft",{draft:d});showPanel("report")
 },"primary full");
 body.append(wrap)
}
function savePanel(body,d){
 const box=el("section",null,"exports");
 box.append(el("h2",tr("Save a copy","Kopyayı kaydet")));
 const list=[["slides","PowerPoint · PPTX"],["report","Word · DOCX"],["web",tr("Interactive lesson · HTML","İnteraktif anlatım · HTML")],
  ["brief",tr("Brief · TXT","Özet · TXT")],["markdown","Markdown · MD"],["handoff","OpenCode · MD"],
  ["draft",tr("Editable draft · JSON","Düzenlenebilir taslak · JSON")]];
 const kind=field(box,tr("File type","Dosya türü"),maker.output||"slides",list);
 const theme=field(box,tr("Slide theme","Sunum teması"),maker.theme,studioThemes());
 const append=el("label",null,"flexLine");const cb=el("input");cb.type="checkbox";
 append.append(cb,el("span",tr("Append cited source excerpts","Atıf yapılan kaynak satırlarını sona ekle")));box.append(append);
 const memo=maker.saveForm??={};
 const name=field(box,tr("File name","Dosya adı"),memo.name??d.title);
 const folder=field(box,tr("Destination","Hedef klasör"),memo.folder??(maker.folder||folderOfSession()));
 name.oninput=()=>memo.name=name.value;folder.oninput=()=>memo.folder=folder.value;cb.checked=!!memo.append;cb.onchange=()=>memo.append=cb.checked;
 if(globalThis.HexRemote)folder.parentElement.hidden=true;
 else controlButton(box,tr("Browse folders","Klasör seç"),()=>choose("directory",folder.value,p=>memo.folder=folder.value=p),"outline");
 const hint=el("p",null,"fineprint");box.append(hint);
 const update=()=>{
  maker.output=kind.value;
  theme.parentElement.hidden=!["slides","web"].includes(kind.value);
  append.hidden=!["report","markdown","web"].includes(kind.value);
  hint.textContent=kind.value==="web"&&d.sections.some(s=>["bar","line"].includes(s.visual?.kind))?
   tr("Numeric charts may be omitted on reopen without evidence. Save editable JSON too.","Kanıt yoksa geri açarken sayısal grafikler atlanabilir. Düzenlenebilir JSON da kaydet."):kind.value==="draft"?tr("Includes all source text. Reopen this JSON via Open.",
    "Tüm kaynak metni içerir. JSON dosyasını Aç düğmesiyle tekrar yükleyebilirsin."):
   kind.value==="handoff"?tr("Saves a development brief. OpenCode is never launched automatically.",
    "Görev dosyası kaydedilir. OpenCode kendiliğinden çalışmaz."):
   kind.value==="web"?tr("Standalone lesson, source links, local narration, study cards and print view.","Tek dosyada anlatım, kaynaklar, yerel seslendirme, soru kartları ve yazdırma görünümü."):
   kind.value==="slides"?tr("Editable text and speaker notes. The original transcript stays unchanged.",
    "Düzenlenebilir metinler ve konuşmacı notları içerir. Asıl transkript değişmez."):
   tr("Creates a new file without overwriting existing copies.","Var olan dosyaları koruyarak yeni kopya oluşturur.")
 };
 update();kind.onchange=()=>{
  switchEdition(kind.value);d=maker.draft;
  if(!memo.name)name.value=d.title;
  theme.value=maker.theme;update();refreshReview()
 };theme.onchange=()=>d.theme=maker.theme=theme.value;
 const save=controlButton(box,tr("Save file","Dosyayı kaydet"),async()=>{
  save.disabled=true;
  try{
   const r=await api("publish-file",{draft:d,format:kind.value,theme:theme.value,name:name.value,
                folder:folder.value,evidence:!append.hidden&&cb.checked});
   maker.folder=folder.value;maker.files.unshift(r.path);makeStatus((globalThis.HexRemote?tr("Download requested · ","İndirme istendi · "):tr("Saved · ","Kaydedildi · "))+r.path);renderFiles()
  }finally{save.disabled=false}
 },"primary full");
 if(globalThis.HexControl){
  save.textContent=tr("Save on computer","Bilgisayara kaydet");
  const download=controlButton(box,tr("Download here","Bu cihaza indir"),async()=>{
   download.disabled=true;
   try{await HexControl.download({draft:d,format:kind.value,theme:theme.value,name:name.value,evidence:!append.hidden&&cb.checked})}
   finally{download.disabled=false}
  },"outline full")
 }
 const files=el("div",null,"savedFiles");box.append(files);
 function renderFiles(){
  files.replaceChildren();
  for(const path of maker.files){
   if(globalThis.HexRemote)files.append(el("small",path));
   else controlButton(files,"↗   "+path,()=>api("open",{folder:path.slice(0,path.lastIndexOf("/"))||"/"}),"")
  }
 }
 renderFiles();body.append(box)
}
async function addSession(){
 const box=dialog(tr("Add a session","Oturum ekle"));
 const q=field(box,tr("Title or phrase","Başlık veya ifade"),"");
 const list=el("div",null,"files");box.append(list);
 let req=0;
 const load=async(offset=0)=>{
  const id=++req;
  const results=await api("list",{query:q.value,offset});
  if(req!==id)return;
  list.replaceChildren();
  if(offset)button(list,tr("Previous","Önceki"),()=>load(offset-100));
  if(!results.length)list.append(el("p",tr("No matches","Sonuç yok")));
  for(const item of results){
   const label=item.title+" · "+labelDate(item.created);
   button(list,label,async()=>{
    const rows=[];let cursor=0;
    for(;;){
     const page=await api("read",{id:item.id,after:cursor});
     for(const row of page.rows){
      cursor=row.seq;
      rows.push((item.source==="mic"?"["+clock(row.start)+"] ":"")+row.text)
     }
     if(!page.more)break
    }
    if(!rows.length)throw Error(tr("No text yet","Henüz metin yok"));
    if(!$("modal").open||!$("creator").open||req!==id||maker.busy)return;
    ++req;closeDialog();
    $("docSource").value=[val("docSource").trim(),[label,...rows].join("\n")].filter(Boolean).join("\n\n");
    refreshCount();$("docSource").scrollTop=$("docSource").scrollHeight
   },"")
  }
  if(results.length===100)button(list,tr("More","Devam"),()=>load(offset+100))
 };
 let wait;
 q.oninput=()=>{clearTimeout(wait);wait=setTimeout(()=>load().catch(failure),220)};
 q.focus();await load()
}
async function loadSourceFile(){
 const file=$("sourceFile").files[0];$("sourceFile").value="";
 if(!file)return;
 if(file.size>2500000)throw Error(tr("File too large","Dosya çok büyük"));
 const ppt=/\.pptx$/i.test(file.name),html=/\.html?$/i.test(file.name);
 if(ppt||html||/\.json$/i.test(file.name)){
  if(maker.draft&&!confirm(tr("Replace the open draft?","Açık taslak değiştirilsin mi?")))return;
  const raw=ppt?await importPowerPoint(file,val("makeLang")):parseSavedProject(await file.text(),tr);
  let draft=await api("draft",{draft:raw}),unverified=0;
  // HTML deliberately excludes private sources. Revalidate recovered charts as examples.
  if(html){
   raw.sections.forEach((s,i)=>{
    if(!draft.sections[i]?.visual&&["bar","line"].includes(s.visual?.kind)){
     s.visual.illustrative=true;
     s.visual.caption=tr("Verify values against the original source. ","Değerleri özgün kaynakla doğrula. ")+(s.visual.caption||"");
     unverified++;
    }
   });
   if(unverified)draft=await api("draft",{draft:raw});
  }
  if(maker.busy||!$("creator").open)return;
  resetReview();maker.draft=draft;maker.previous=null;maker.researchReceipt=[];maker.reviewIds=[];maker.designReceipt="";
  maker.page=0;maker.files=[];maker.raw="";maker.theme=draft.theme||"ink";
  resetResearch(draft.web||[]);$("instructions").value="";$("makeLang").value=draft.lang;
  maker.intent=maker.output=html?"web":ppt?"slides":"report";$("makeIntent").value=maker.intent;
  replaceSource(draft.sources.join("\n"),draft.title);showPanel(maker.intent);
  const dropped=raw.sections.filter((s,i)=>s.visual&&!draft.sections[i].visual).length;
  makeStatus((ppt?tr("Imported slide text and notes. Diagrams are flattened. Attach the full script below.","Slayt metinleri ve notlar alındı. Şemalar metin olarak aktarıldı. Aşağıdan tam metni ekle."):
    html?tr("HTML may contain only excerpts. Attach the full script below.","HTML yalnız alıntı içerebilir. Aşağıdan tam metni ekle."):
    tr("Project loaded.","Proje açıldı."))+(unverified?tr(" Check chart values against the source."," Grafik değerlerini kaynakla doğrula."):"")+(dropped?tr(" Unsupported figures omitted: "," Atlanan doğrulanamayan grafikler: ")+dropped:""),!!(dropped||unverified));
  if(ppt||html){$("reviewScript").value="";$("reviewOptions").open=true;refreshReview()}
 }else{
  const data=await file.text();
  if(maker.busy)return;
  resetResearch([],true);replaceSource(data,file.name.replace(/\.(txt|md)$/i,""));
  if(maker.draft){$("reviewScript").value=data;refreshReview()}
 }
}
async function openMaker(){
 leaveCloudConnector();
 const first=!maker.ready;
 if(first){
  const localPort=Number(val("port"));
  $("makeProvider").value=val("model")?(Object.keys(ports).find(k=>ports[k]===localPort)||"local"):"offline";
  maker.ready=true;
  setProvider(true)
 }
 if(!maker.busy&&maker.bound!==view){
  if(first||!val("docSource").trim()&&!maker.draft||confirm(tr("Use the selected session instead of the current studio content?",
      "Stüdyodaki mevcut içeriğin yerine seçili oturumu yüklemek ister misin?"))){
    resetReview();maker.theme="ink";maker.draft=null;maker.previous=null;maker.researchReceipt=[];maker.reviewIds=[];maker.designReceipt="";maker.files=[];maker.raw="";maker.folder=folderOfSession();maker.bound=view;
    resetResearch();$("instructions").value="";replaceSource(snapshotText(),session?.title||"");makeStatus()
  }
 }
 if(!$("creator").open)$("creator").showModal();
 showPanel(maker.tab);refreshCount();await loadAccess()
}
async function openMakerFromAssistant(){
 await openMaker();
 const chosen=workspaceCloudModels.find(x=>"cloud:"+x.id===val("assistantModel"));
 if(!chosen||maker.busy)return;
 const args=chosen.args;
 if(modelKind()!==args.provider){$("makeProvider").value=args.provider;setProvider()}
 $("makeModel").value=args.model;
 $("makeKey").value=args.key||"";
 if(args.profile)$("profile").value=args.profile;
 if(args.project)$("googleProject").value=args.project;
 await loadAccess();syncResearch()
}
function makeBind(){
 bindReview();
 for(const id of ["openAI","actionOpenAI"])action(id,()=>openCloudConnector(id=>{if(id)refreshAssistantModels("cloud:"+id)}));
 hook("saveWorkspaceModel",saveWorkspaceCloud);
 hook("apiSwitch",async()=>{if(maker.busy)return;$("makeProvider").value=modelKind()==="openai"?"chatgpt":"openai";setProvider();await loadAccess();focusConnector()});
 for(const [id,kind] of [["actionSummary","brief"],["actionSlides","slides"],["actionReport","report"],["actionWeb","web"]])action(id,()=>fromAction(kind));
 $("illustrate").onchange=()=>{
  if($("illustrate").checked&&!maker.images)maker.images=imageSettings($("imageOptions"));
  if(!$("illustrate").checked)maker.images?.clear();
  syncResearch()
 };
 hook("searchWeb",researchWeb);hook("researchSuggest",suggestResearch);hook("researchTranscript",()=>researchTranscript());
 for(const [id] of researchOptions)$(id).onchange=syncResearch;
 $("researchAll").onchange=()=>{for(const [id] of researchOptions)if(!$(id).disabled)$(id).checked=$("researchAll").checked;syncResearch()};
 for(const [id] of enhancementOptions)$(id).onchange=syncResearch;
 $("enhanceAll").onchange=()=>{for(const [id] of enhancementOptions)$(id).checked=$("enhanceAll").checked;syncResearch()};
 $("researchSelectAll").onchange=()=>{const checked=$("researchSelectAll").checked;maker.sources.forEach((s,i)=>s.on=checked&&i<16);paintSources()};
 for(const id of ["makeKey","makeModel"])$(id).addEventListener("input",syncResearch);
 $("makeChoices").addEventListener("change",()=>queueMicrotask(syncResearch));
 $("makeIntent").onchange=()=>{maker.intent=maker.output=val("makeIntent");if(maker.intent==="slides"||maker.intent==="web")$("enhanceVisuals").checked=true;if(maker.intent==="slides")$("enhanceSlides").checked=true;if(maker.intent==="web"){$("enhanceWeb").checked=true;$("researchBox").open=true}syncResearch()};
 syncResearch();
 $("researchQuery").onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();$("searchWeb").click()}};
 hook("make",openMaker);hook("makeFromAI",openMakerFromAssistant);hook("closeMaker",()=>{leaveCloudConnector();$("creator").close();$("makeKey").value=""});
 $("creator").addEventListener("close",()=>{clearTimeout(maker.pollTimer);$("makeKey").value="";maker.images?.clear();$$(".imageKey").forEach(k=>k.value="");leaveCloudConnector();document.body.append($("toast"))});
 for(const tab of ["source","brief","report","slides","web","edit","save"])hook(tab+"Tab",()=>showPanel(tab));
 $("makeProvider").onchange=protect(async()=>{makeStatus();setProvider();syncResearch();await loadAccess()});
 $("makePort").oninput=()=>{$("makeKey").value="";resetModel()};
 $("profile").onchange=protect(async()=>{resetModel();showAccess();await discoverConnectedModel()});
 $("runner").onchange=showAccess;
 $("docSource").oninput=()=>{refreshCount();if(maker.draft)$("reviewScript").value=val("docSource")};
 hook("modelScan",scanCatalog);hook("connectAccount",connectAccount);hook("disconnectAccount",endAccount);
 hook("findModelFile",()=>choose("gguf",setup.home,p=>$("modelFile").value=p));hook("runModel",runModel);
 hook("redact",async()=>{
  const data=await api("prepare",{...sourceArgs(),guidance:val("instructions"),mask:true});
  if(maker.draft){
   if(maker.editions)maker.editions=maskProject(maker.editions);
   maker.previous=maker.draft;maker.draft=maskProject(maker.draft);
   maker.scope=maker.draft.sections[Number(val("reviewTarget"))-1]||null;maker.reviewFor=maker.draft;
   maker.scriptFor=maker.draft;refreshReview()
  }
  maker.sources=maskProject(maker.sources);paintSources();
  for(const id of ["editText","researchQuery"])$(id).value=maskProject(val(id));
  $("docTitle").value=data.title;$("docSource").value=data.source;$("instructions").value=data.guidance;
  if(maker.draft)$("reviewScript").value=maskProject(val("reviewScript")||data.source);
  refreshCount();makeStatus(tr("Check the masked text. Names, unusual numbers and other identifiers may remain.",
   "Maskelenen metni kontrol et. Adlar, alışılmadık numaralar ve başka tanımlayıcılar kalabilir."))
 });
 hook("loadDoc",()=>$("sourceFile").click());$("sourceFile").onchange=protect(loadSourceFile);
 hook("appendNote",addSession);
 hook("useRows",()=>{replaceSource(snapshotText(),session?.title||"");maker.bound=view;maker.folder=folderOfSession()});
 hook("visualExample",()=>openExplorationExample());
 hook("useDemo",()=>{resetResearch([],true);replaceSource(tr(
  "We tested two microphone positions. The first recording had a strong echo.\nMoving the microphone closer reduced the echo. The second sample was easier to understand.\nNext time, repeat both trials at the same input level and save the comparison.",
  "İki farklı mikrofon konumunu denedik. İlk kayıtta güçlü bir yankı vardı.\nMikrofonu yaklaştırınca yankı azaldı. İkinci örnekte konuşma daha anlaşılırdı.\nBir sonraki denemede iki ölçümü aynı giriş seviyesinde tekrarlayıp sonuçları kaydedeceğiz."),
  tr("Microphone placement","Mikrofon konumunun etkisi"))});
 hook("createDoc",()=>generate(false));hook("cancelDoc",stopGeneration)
}

function focusConnector(){
 const id=canDiscoverConnectedModel()?($("makeChoices").hidden?"makeModel":"makeChoices"):loginTypes.includes(modelKind())?"connectAccount":"makeKey";
 $(id).scrollIntoView({block:"center"});$(id).focus()
}
function leaveCloudConnector(selectedId=null){
 if(!maker.connecting)return;
 maker.connecting=false;$("connectorStatus").hidden=true;$("creator").classList.remove("cloudConnector");
 set("createTitle",tr("Creation studio","Üretim stüdyosu"));
 const callback=maker.connectorReturn;maker.connectorReturn=null;callback?.(selectedId)
}
async function openCloudConnector(onReturn){
 if(maker.busy||maker.researchBusy||workspaceBusy)return;
 maker.connecting=true;maker.connectorReturn=onReturn||null;makeStatus();
 $("creator").classList.add("cloudConnector");
 set("createTitle",tr("Connect cloud model","Bulut modeli bağla"));
 if(!maker.ready){maker.ready=true;$("makeProvider").value="chatgpt";setProvider()}
 else if(!(modelKind() in remoteHosts)){$("makeProvider").value="chatgpt";setProvider()}
 // Explicitly reopen a stored cloud model's settings without persisting keys.
 const saved=workspaceCloudModels.find(x=>x.args.provider===modelKind());
 if(saved&&(!val("makeModel")||val("makeModel")===saved.args.model)){
  $("makeModel").value=saved.args.model;
  if(!loginTypes.includes(modelKind())&&!val("makeKey"))$("makeKey").value=saved.args.key||"";
 }
 syncWorkspaceConnection();
 if(!$("creator").open)$("creator").showModal();
 await loadAccess();focusConnector()
}
function syncWorkspaceConnection(){
 const remote=modelKind() in remoteHosts;
 $("workspaceConnection").hidden=!remote;
 $("saveWorkspaceModel").disabled=maker.busy||maker.researchBusy||$("modelScan").disabled||!remote;
 const list=$("workspaceModelList");list.replaceChildren();
 for(const entry of workspaceCloudModels){
  const row=el("div",null,"registeredModel");
  row.append(el("span",entry.label));
  controlButton(row,tr("Use","Kullan"),async()=>{
   $("makeProvider").value=entry.args.provider;setProvider();
   $("makeModel").value=entry.args.model;
   if(entry.args.key)$("makeKey").value=entry.args.key;
   if(entry.args.profile)$("profile").value=entry.args.profile;
   if(entry.args.project)$("googleProject").value=entry.args.project;
   await loadAccess();syncResearch()
  });
  controlButton(row,tr("Remove","Kaldır"),()=>{removeWorkspaceCloud(entry.id);syncWorkspaceConnection()});
  list.append(row)
 }
}
async function saveWorkspaceCloud(){
 let args=providerArgs(),p=args.provider;
 if(!(p in remoteHosts))throw Error(tr("Choose a cloud provider.","Bulut sağlayıcısı seç."));
 if(!loginTypes.includes(p)&&!args.key)throw Error(tr("Enter the API key first.","Önce API anahtarını gir."));
 const acc=maker.hub?.accounts;
 if(p==="chatgpt"&&!acc?.profiles.some(x=>x.id===args.profile&&x.active&&x.plan))
  throw Error(tr("Connect ChatGPT and enable plan usage first.","Önce ChatGPT'yi bağla ve plan kullanımını aç."));
 if(p==="router-account"&&!acc?.router)throw Error(tr("Connect the OpenRouter account first.","Önce OpenRouter hesabını bağla."));
 if(["google-account","claude-account"].includes(p)&&!acc?.cli.includes(p))throw Error(tr("Connect the account first.","Önce hesabı bağla."));
 if(p==="google-account"&&!args.project)throw Error(tr("Enter the Google Cloud project ID.","Google Cloud proje kimliğini gir."));
 if(!args.model){
  if(p==="google-account")throw Error(tr("Enter the Vertex AI model ID for your project.","Projen için Vertex AI model kimliğini gir."));
  const before=JSON.stringify(args);
  await scanCatalog(true);
  const discovered=providerArgs();
  if(p!==discovered.provider||JSON.stringify({...discovered,model:args.model})!==before)return;
  args=discovered;
  if(!args.model)throw Error(tr("No model selected. Choose an available model ID.","Model seçilmedi. Kullanılabilir bir model kimliği seç."));
  // Show the actual result for explicit confirmation rather than silently
  // selecting an unknown, potentially expensive model.
  makeStatus(tr("Model selected. Review the ID and click Add model to workspace.","Model seçildi. Kimliği kontrol edip Modeli çalışma alanına ekle düğmesine bas."));
  return
 }
 const added=registerWorkspaceCloud(args);
 syncWorkspaceConnection();
 if(maker.connecting){leaveCloudConnector(added);$("creator").close();$("makeKey").value="";notify(tr("Cloud model added to workspace","Bulut modeli çalışma alanına eklendi"))}
 else makeStatus(tr("Cloud model added to workspace. No request has been sent.","Bulut modeli çalışma alanına eklendi. İstek gönderilmedi."))
}
function resetResearch(source=[],keepIntent=false){
 maker.sources=source.map(item=>({item,on:true}));if(!keepIntent){maker.intent="";$("makeIntent").value="brief";}
 $("researchQuery").value="";maker.researchKey="";$("researchPlanTopics").replaceChildren();$("researchPlanTopics").hidden=true;$("researchAuto").checked=false;$("researchFollow").checked=false;$("researchDuring").checked=false;$("illustrate").checked=false;maker.images?.clear();$("imageOptions").hidden=true;$("researchBox").open=maker.intent==="web";paintSources()
}
function sourceLink(item,i){
 const a=el("a","[W"+i+"]  "+item.title+" ↗","sourceLink");
 if(item.url?.startsWith("https://"))a.href=item.url;
 a.target="_blank";a.rel="noopener noreferrer";return a
}
const researchOptions=[["researchWiki","wiki","Wikipedia"],["researchCrossref","crossref","Crossref"],["researchOpenAIRE","openaire","OpenAIRE Graph"],["researchOpenAI","openai","OpenAI Web Search"]];
const enhancementOptions=[["enhanceEvidence","evidence"],["enhanceExamples","examples"],["enhanceCompare","compare"],["enhanceSlides","slides"],["enhanceWeb","interactive"],["enhanceVisuals","visuals"]];
function syncResearch(){
 $("reviewAuto").textContent=modelKind()==="offline"||!val("makeModel").trim()?tr("Select model","Model seç"):tr("Auto Enhance","Otomatik geliştir");
 const available=canUseNativeSearch(providerArgs());
 $("researchOpenAI").disabled=!available;if(!available)$("researchOpenAI").checked=false;
 set("researchOpenAIHint",available?tr("If supported by selected model · plan or API usage","Seçili model destekliyorsa · plan veya API kullanımı"):tr("Connect an OpenAI model (account or API key)","OpenAI modeli bağla (hesap veya API anahtarı)"));
 const opts=researchOptions.filter(([id])=>!$(id).disabled),n=opts.filter(([id])=>$(id).checked).length;
 $("researchAll").checked=n===opts.length;$("researchAll").indeterminate=n>0&&n<opts.length;
 $("searchWeb").disabled=maker.busy||maker.researchBusy||!n;
 $("researchSuggest").disabled=maker.busy||maker.researchBusy||modelKind()==="offline";
 $("researchTranscript").disabled=maker.busy||maker.researchBusy||modelKind()==="offline"||!n;
 $("researchAuto").disabled=maker.busy||maker.researchBusy||modelKind()==="offline"||!n;
 $("researchDuring").disabled=$("researchAuto").disabled;$("researchFollow").disabled=$("researchAuto").disabled;
 $("illustrate").disabled=maker.busy||maker.researchBusy||modelKind()==="offline";
 $("imageOptions").hidden=!$("illustrate").checked||modelKind()==="offline";
 const e=enhancementOptions.filter(([id])=>$(id).checked).length;
 $("enhanceAll").checked=e===enhancementOptions.length;$("enhanceAll").indeterminate=e>0&&e<enhancementOptions.length;
 set("enhancementHint",modelKind()==="offline"?tr("Offline mode extracts source passages. A connected model is needed for new explanations, speaker notes and quizzes.","Çevrimdışı mod kaynak metni seçer; yeni açıklama, anlatım notu ve quiz için model bağla."):tr("With visual design enabled, the model designs each section after research. Review figures and citations before sharing.","Görsel tasarım açıksa model araştırma sonrası her bölümü tasarlar. Paylaşmadan önce görselleri ve kaynakları denetle."));
}
function interactivePreview(body,d){
 const main=el("article",null,"reportPage interactivePreview");
 if(d.theme)main.classList.add(d.theme);
 main.append(el("h1",d.title),el("p",d.summary,"lead"));
 for(const s of d.sections){
  const block=el("section",null,"interactiveSection");
  block.append(el("h2",s.title));
  if(s.photo)block.append(draftPhoto(s.photo));
  if(s.visual){const visual=studioVisual(s.visual,d.lang,true);if(visual)block.append(visual)}
  block.append(el("p",s.body));
  const list=el("ul");for(const p of s.points||[])list.append(el("li",p));block.append(list);
  if(s.question){const q=el("details",null,"citations");q.append(el("summary",s.question),el("p",s.answer||""));block.append(q)}
  for(const id of s.webRefs||[])if(d.web?.[id-1])block.append(sourceLink(d.web[id-1],id));
  main.append(block)
 }
 controlButton(main,tr("Export interactive HTML","İnteraktif HTML dışa aktar"),()=>{maker.intent=maker.output="web";showPanel("save")},"primary");
 body.append(main)
}
function paintSources(){
 const target=$("webResults");target.replaceChildren();
 const count=maker.sources.filter(x=>x.on).length;
 $("researchSelection").hidden=!maker.sources.length;
 $("researchSelectAll").disabled=maker.busy;
 $("researchSelectAll").checked=count===maker.sources.length&&count>0;
 $("researchSelectAll").indeterminate=count>0&&count<maker.sources.length;
 set("researchCount",count+" / "+maker.sources.length+" "+tr("selected","seçildi"));
 let index=0;
 for(const x of maker.sources){
  const row=el("section"),label=el("label"),check=el("input");
  check.type="checkbox";check.checked=x.on;check.disabled=maker.busy;
  check.onchange=()=>{if(maker.busy){check.checked=x.on;return}if(check.checked&&count>=16){check.checked=false;return makeStatus(tr("Choose up to 16 sources","En fazla 16 kaynak seç"),true)}x.on=check.checked;paintSources()};
  label.append(check,el("span",tr("Use this source","Kaynağı kullan")));
  const link=sourceLink(x.item,x.on?++index:"");if(!x.on)link.textContent=x.item.title+" ↗";
  row.append(label,el("small",researchOptions.find(([,e])=>e===x.item.engine)?.[2]||tr("Saved source","Kayıtlı kaynak"),"sourceProvider"),link,el("p",x.item.text));target.append(row)
 }
}
async function suggestResearch(){
 if(maker.busy||maker.researchBusy)return;
 const args=providerArgs(),query=val("researchQuery").trim()||val("docTitle").trim();
 if(!query||!args.model)throw Error(tr("Enter a topic and choose a model.","Bir konu ve model seç."));
 if(!confirm(tr("Send only this topic to the selected model for query suggestions?","Sorgu önerisi için yalnız bu konu seçilen modele gönderilsin mi?")+"\n\n"+query))return;
 maker.researchBusy=true;syncResearch();refreshCount();
 try{const r=await suggestSearch(args,query);$("researchQuery").value=r.query;makeStatus(tr("Review the suggested terms before searching.","Aramadan önce önerilen sorguyu denetle."))}
 finally{maker.researchBusy=false;syncResearch();refreshCount()}
}
async function researchWeb(){
 const query=val("researchQuery").trim(),choices=researchOptions.filter(([id])=>$(id).checked&&!$(id).disabled);
 if(maker.busy||maker.researchBusy)return;
 if(!query||!choices.length)throw Error(tr("Enter search terms and choose sources.","Sorgu yaz ve kaynak seç."));
 const params=researchRequest(providerArgs(),query,choices.map(([,e])=>e),val("makeLang"));
 if(!confirm(tr("Send only this search query to ","Yalnız bu sorgu şuraya gönderilsin mi?\n")+choices.map(([, ,name])=>name).join(", ")+"\n\n"+query+(params.engines.includes("openai")?"\n"+tr("OpenAI web search may consume plan credits or incur API charges.","OpenAI web araması plan kredisi kullanabilir veya API ücreti doğurabilir."):"")))return;
 const initial=maker.sources;
 maker.researchBusy=true;syncResearch();refreshCount();
 try{
  makeStatus(tr("Searching selected sources…","Seçilen kaynaklar aranıyor…"));
  const r=await api("research",params);if(initial!==maker.sources||maker.busy)return;
  maker.sources=initial.filter(x=>x.on);
  for(const item of r.items)if(maker.sources.length<($("researchDuring").checked?12:16)&&!maker.sources.some(x=>x.item.url===item.url))maker.sources.push({item,on:false});
  paintSources();const errors=(r.errors||[]).map(x=>x.engine+": "+x.message).join(" · ");
  makeStatus(tr("Review and select results. Only checked sources enter the draft.","Sonuçları incele. Taslağa yalnız işaretli kaynaklar girer.")+(errors?" · "+errors:""),!!errors)
 }finally{maker.researchBusy=false;syncResearch();refreshCount()}
}
async function fromAction(kind,scoped=false){
 if(maker.busy)return notify(tr("Generation in progress","Üretim sürüyor"));
 await openMakerFromAssistant();if(maker.busy||maker.bound!==view)return;
 let source=visibleRows();
 if(scoped&&val("scope")==="recent")source=source.slice(-15);
 if(scoped&&val("scope")==="marks"){
  const marks=source.filter(x=>x.kind==="mark");
  source=source.filter(x=>x.kind==="mark"||marks.some(m=>x.start-3000<=m.start&&m.start<=x.end+10000))
 }
 const input=source.map(r=>(session?.source==="mic"?"["+clock(r.start)+"] ":"")+(r.kind==="mark"?"★ ":"")+r.text).join("\n");
 if(input&&input!==val("docSource")&&(!val("docSource")||confirm(tr("Refresh the source from the current recording?","Kaynak metni güncel kayıttan yenilemek ister misin?"))))replaceSource(input,session?.title);
 maker.intent=maker.output=kind;$("makeIntent").value=kind;showPanel("source");
 if(scoped&&val("output")&&val("output")!=="auto")$("makeLang").value=val("output");
 if(kind==="slides"||kind==="web")$("enhanceVisuals").checked=true;
 if(kind==="slides")$("enhanceSlides").checked=true;
 if(kind==="web"){
  $("enhanceWeb").checked=true;
  $("makeMode").value="class";$("researchBox").open=true;$("researchDuring").checked=true;
  if(!val("researchQuery"))$("researchQuery").value=val("docTitle").slice(0,120);
  $("researchQuery").focus()
 }
 syncResearch();makeStatus(kind==="web"?tr("Choose research sources and a model to design an interactive site.","İnteraktif site tasarlamak için araştırma kaynaklarını ve modeli seç."):
  (kind==="slides"?"PowerPoint":kind==="brief"?tr("Summary","Özet"):"Word")+" · "+tr("Review the selected lines and generate a draft.","Seçilen satırları incele ve taslak oluştur."))
}
