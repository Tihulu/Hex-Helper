// SPDX-License-Identifier: AGPL-3.0-only
// Only the dedicated HTTPS listener includes this adapter. No desktop token
// or API credentials are copied to it during pairing.
"use strict";
globalThis.HexControl=(()=>{
 const initial=location.hash.slice(1);
 if(location.hash)history.replaceState(null,"","/");
 const storage="hex-control";
 let key="",ready=false,leaving=false,bar,summary,logout;
 function remember(value){
  key=value;
  try{if(value)sessionStorage.setItem(storage,value);else sessionStorage.removeItem(storage)}catch{}
 }
 function label(){
  if(!bar)return;
  summary.textContent=(connected?tr("Computer","Bilgisayar"):tr("Reconnecting…","Yeniden bağlanıyor…"))+" · "+location.host;
  bar.classList.toggle("lost",!connected);
  logout.textContent=tr("Disconnect","Bağlantıyı kes")
 }
 function clear(){
  leaving=true;remember("");location.replace("/")
 }
 async function request(name,data={},signal){
  if(leaving)throw Error("Disconnected");
  const response=await fetch("/api/"+name,{method:"POST",redirect:"error",credentials:"omit",
   headers:{"Content-Type":"application/json","Authorization":"Bearer "+key},body:JSON.stringify(data),signal});
  const result=await response.json();
  if(!response.ok){
   if(response.status===403||result.error==="Pairing expired or not approved"){
    if(ready)clear();else remember("");
    throw Error(tr("Access expired. Restart the server and scan a fresh code.","Erişim sona erdi. Sunucuyu yeniden başlatıp yeni kodu okut."))
   }
   throw Error(result.error||"HTTP "+response.status)
  }
  return result
 }
 async function api(name,data,signal){
  if(!ready)throw Error("Pair first");
  if(name==="shutdown"&&!confirm(tr("Quit Hex Helper on the computer?","Bilgisayarda Hex Helper kapatılsın mı?")))throw Error(tr("Cancelled","İptal edildi"));
  if(name==="start"&&!data.file&&!confirm(tr("Start audio capture on the computer?","Bilgisayarda ses kaydı başlatılsın mı?")))throw Error(tr("Cancelled","İptal edildi"));
  const value=await request(name,data,signal);
  if(name==="shutdown")clear();
  return value
 }
 async function leave(){
  if(!confirm(tr("Disconnect this device? Save unsaved work first.","Bu cihazın bağlantısı kesilsin mi? Önce çalışmalarını kaydet.")))return;
  try{await request("disconnect")}catch{alert(tr("Could not reach the computer. Stop the server there.","Bilgisayara ulaşılamadı. Sunucuyu bilgisayardan durdur."))}
  clear()
 }
 function loginText(){
  translate();
  set("remoteLang",language==="tr"?"EN":"TR");
  set("pairTitle",tr("Control Hex Helper","Hex Helper’ı yönet"));
  set("pairHost",location.host);
  $("pairHost").nextElementSibling.textContent=tr("This device will control the computer’s audio, files, accounts and settings. Verify the computer before pairing.","Bu cihaz bilgisayarın sesini, dosyalarını, hesaplarını ve ayarlarını yönetebilir. Eşleştirmeden önce bilgisayarı doğrula.");
  $("pairing").querySelector("small").textContent=tr("HTTPS · Compare the code on the computer in Connections → Local network.","HTTPS · Bilgisayarda Bağlantılar → Yerel ağ bölümündeki kodu karşılaştır.")
 }
 async function connect(){
  if(location.protocol!=="https:")throw Error("HTTPS required");
  language=navigator.language?.toLowerCase().startsWith("tr")?"tr":"en";
  loginText();
  $("remoteLang").onclick=()=>{language=language==="tr"?"en":"tr";loginText()};
  const enter=$("pairSubmit"),box=$("pairCode");
  async function pair(invite){
   if(enter.disabled)return;
   enter.disabled=box.disabled=true;
   try{
    if(invite){
     if(invite.startsWith("#"))invite=invite.slice(1);
     if(invite.includes("#")){
      const link=new URL(invite);
      if(link.origin!==location.origin)throw Error(tr("Open that link directly.","Bağlantıyı doğrudan aç."));
      invite=link.hash.slice(1)
     }
     if(!/^[A-Za-z0-9_-]{43}$/.test(invite))throw Error(tr("Enter the full invitation.","Davet bağlantısının tamamını gir."));
     key=invite;
     try{const grant=await request("pair");remember(grant.key)}
     catch(e){remember("");throw e}
    }
    for(;;){
     const result=await request("paired");
     if(result.approved)break;
     set("pairStatus",tr("Waiting for approval · ","Onay bekleniyor · ")+result.code);
     await new Promise(resolve=>setTimeout(resolve,1400))
    }
    ready=true;
    bar=el("div",null,"controlBar");
    summary=el("strong");bar.append(summary);
    logout=button(bar,"",leave,"outline");
    document.querySelector("main").prepend(bar);
    await init();
    $("pairing").hidden=true;document.body.classList.remove("controlLogin");document.body.classList.add("controlling");
    label();setInterval(label,2000);
    window.addEventListener("pageshow",e=>{if(e.persisted)location.reload()});
   }catch(e){
    set("pairStatus",e.message);
    if(ready||key&&!invite)enter.textContent=tr("Reconnect","Tekrar bağlan");
    if(ready)enter.onclick=()=>location.reload()
   }finally{enter.disabled=box.disabled=false}
  }
  enter.onclick=()=>{const text=box.value.trim();box.value="";return pair(text||(!key?initial:""))};
  box.onkeydown=e=>{if(e.key==="Enter")enter.click()};
  try{key=sessionStorage.getItem(storage)||""}catch{}
  if(initial||key)await pair(initial)
 }
 async function download(payload){
  const file=await api("download",payload);
  const bytes=Uint8Array.from(atob(file.data),ch=>ch.charCodeAt(0));
  const link=el("a");link.download=file.name;
  link.href=URL.createObjectURL(new Blob([bytes],{type:file.mime}));
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(link.href),60000)
 }
 return {get ready(){return ready},connect,api,label,leave,download}
})();
