// SPDX-License-Identifier: AGPL-3.0-only
// Start only the shared Creation studio. Never initialize desktop polling,
// storage, device access or user accounts on the network listener.
"use strict";
globalThis.HexRemote=(()=>{
 let key=location.hash.slice(1),host=null,started=false,resume=null;
 if(location.hash)history.replaceState(null,"","/");
 const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 async function request(name,data={},signal){
  const r=await fetch("/api/"+name,{method:"POST",redirect:"error",credentials:"omit",
   headers:{"Content-Type":"application/json","Authorization":"Bearer "+key},body:JSON.stringify(data),signal});
  if(r.status===403)throw Error(tr("Open the latest private link from the computer.","Bilgisayardaki güncel özel bağlantıyı aç."));
  if(r.status===413)throw Error(tr("Project over 3 MiB. Reduce the embedded images.","Proje 3 MiB sınırını aştı. Görselleri küçült."));
  const result=await r.json();
  if(!r.ok)throw Error(result.error||"HTTP "+r.status);
  return result
 }
 async function collect(data){
  // Read before acknowledging. A lost Wi-Fi response must not consume a result.
  let state;
  for(let n=0;;n++){
   try{state=await request("production",{...data,retain:true});break}
   catch(e){
    if(!(e instanceof TypeError||e instanceof SyntaxError))throw e;
    if(maker.ticket!==data.ticket)return {state:"cancelled"};
    if(n>=4){
     makeStatus(tr("Connection interrupted. Reconnect within 5 minutes.","Bağlantı kesildi. 5 dakika içinde tekrar bağlan."));
     await new Promise(resolve=>{
      resume=resolve;
      button($("makeStatus"),tr("Retry","Tekrar dene"),resolve,"outline")
     });
     resume=null;
     if(maker.ticket!==data.ticket)return {state:"cancelled"};
     n=0
    }
    makeStatus(tr("Reconnecting…","Yeniden bağlanıyor…"));await sleep(450*(n+1))
   }
  }
  if(state.state!=="running"){
   for(let i=0;i<3;i++){
    try{await request("production",{ticket:data.ticket,cancel:true});break}catch{}
   }
  }
  return state
 }
 async function api(name,data,signal){
  if(name==="publish-file"){
   const {draft,format,theme,name:stem,evidence}=data;
   const file=await request("download",{draft,format,theme,name:stem,evidence});
   const bytes=Uint8Array.from(atob(file.data),ch=>ch.charCodeAt(0));
   const link=document.createElement("a");
   link.href=URL.createObjectURL(new Blob([bytes],{type:file.mime}));
   link.download=file.name;document.body.append(link);link.click();link.remove();
   setTimeout(()=>URL.revokeObjectURL(link.href),60000);
   return {path:file.name}
  }
  if(name==="production"&&data.cancel)resume?.();
  if(name==="production"&&!data.cancel)return collect(data);
  if(["draft","prepare","compose","production"].includes(name))return request(name,data,signal);
  throw Error(tr("Available only in the desktop app.","Yalnız masaüstü uygulamasında kullanılabilir."))
 }
 function provider(){
  setProvider();
  const local=modelKind()==="local";
  $("makeModel").value=local?host.model:"";
  $("reviewDock").hidden=!local;$("enhancementChoices").hidden=!local;
  set("providerHint",local?tr("The computer runs the selected model. It may forward text.","Seçilen modeli bilgisayar çalıştırır. Metin başka bir hizmete iletilebilir."):
   tr("The host extracts original sentences. Enable Local AI on the computer for Auto Enhance.","Sunucu özgün cümleleri seçer. Otomatik geliştirme için bilgisayarda Yerel AI seç."));
  set("sendInfo",tr("This computer processes your text and embedded images over HTTP. Download JSON before leaving.","Metin ve gömülü görseller HTTP ile sunucuya gider. Çıkmadan önce JSON indir."));
  syncResearch()
 }
 function localize(){
  translate();set("remoteLang",language==="tr"?"EN":"TR");
  if(!started)return;
  set("remoteLeave",tr("Disconnect","Bağlantıyı kes"));
  set("remoteOptions",tr("Settings","Ayarlar"));
  set("createTitle",tr("Creation studio","Üretim stüdyosu"));
  provider();showPanel(maker.tab)
 }
 function openStudio(){
  const creator=$("creator"),head=creator.querySelector(".makeHeader");
  makeBind();
  maker.ready=true;maker.bound=null;
  const providerList=$("makeProvider");
  for(const entry of [...providerList.options])if(entry.value!=="offline")entry.remove();
  if(host.model)providerList.add(new Option(host.model,"local"));
  providerList.value=host.model?"local":"offline";
  providerList.onchange=provider;
  $("makeLang").value=language;
  head.prepend($("pairing").querySelector("img"));
  const status=el("small","● "+host.version,"remoteVersion");
  status.title=location.host;head.querySelector(".spacer").before(status);
  const options=$("remoteOptions");options.hidden=false;options.onclick=()=>{
   const on=creator.classList.toggle("remoteSettings");
   options.setAttribute("aria-expanded",String(on));creator.scrollTop=0
  };
  const leave=$("remoteLeave");leave.hidden=false;head.append(options,$("remoteLang"),leave);
  leave.onclick=async()=>{
   if((maker.draft||val("docSource")||maker.busy)&&!confirm(tr("Leave and discard unsaved changes?","Kaydedilmemiş değişiklikler silinsin ve bağlantı kesilsin mi?")))return;
   if(maker.ticket)request("production",{ticket:maker.ticket,cancel:true}).catch(()=>{});
   key="";location.replace("/")
  };
  $("pairing").hidden=true;
  creator.show();started=true;localize();refreshCount();
  window.addEventListener("online",()=>resume?.());
  window.addEventListener("beforeunload",e=>{
   if(key&&(maker.draft||maker.busy||val("docSource"))){e.preventDefault();e.returnValue=""}
  });
  $("makeMode").value="general";
  $("remoteLang").onclick=()=>{
   if(maker.busy||maker.tab==="edit"){makeStatus(tr("Finish editing first.","Önce düzenlemeyi bitir."));return}
   language=language==="tr"?"en":"tr";localize()
  };
  creator.addEventListener("cancel",e=>e.preventDefault());
  $("createDoc").addEventListener("click",()=>{creator.classList.remove("remoteSettings");options.setAttribute("aria-expanded","false")})
 }
 async function connect(){
  if($("pairSubmit").disabled)return;
  $("pairSubmit").disabled=true;
  try{
   if(key.startsWith("#"))key=key.slice(1);
   if(key.includes("#")){
    const link=new URL(key);
    if(link.origin!==location.origin)throw Error(tr("Open that link directly in the browser.","Bu bağlantıyı doğrudan tarayıcıda aç."));
    key=link.hash.slice(1)
   }
   if(!/^[A-Za-z0-9_-]{43}$/.test(key))throw Error(tr("Paste the full private link, including # and the code.","# ve kod dahil özel bağlantının tamamını yapıştır."));
   set("pairStatus",tr("Connecting…","Bağlanıyor…"));
   host=await request("status");openStudio()
  }catch(e){
   set("pairStatus",e.message);$("pairing").hidden=false;
   if(e instanceof TypeError&&key)$("pairCode").value=key
  }
  finally{$("pairSubmit").disabled=false}
 }
 async function init(){
  language=navigator.language?.toLowerCase().startsWith("tr")?"tr":"en";
  localize();set("pairHost",location.host);
  $("remoteLang").onclick=()=>{language=language==="tr"?"en":"tr";localize()};
  $("pairSubmit").onclick=()=>{key=val("pairCode").trim();$("pairCode").value="";return connect()};
  $("pairCode").onkeydown=e=>{if(e.key==="Enter")$("pairSubmit").click()};
  if(key)await connect()
 }
 return {init,api}
})();
