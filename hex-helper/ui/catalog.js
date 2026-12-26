// SPDX-License-Identifier: AGPL-3.0-only
// This panel is local to the authenticated desktop. Scanning never calls the Hub.
let loadingGGUF=false;
function modelDiscoveryPanel(row,chip){
 const box=el("section",null,"ggufCatalog"),local=el("section"),online=el("section"),transfer=el("div",null,"modelTransfer");
 const msg=el("div",null,"marketNotice");msg.setAttribute("role","status");msg.hidden=true;
 const mode=el("div",null,"catalogModes");
 const engine=el("div",null,"catalogOptions"),hint=el("small");
 const loadNotice=el("div",null,"marketNotice");loadNotice.hidden=true;loadNotice.setAttribute("role","status");
 engine.append(hint);
 box.append(mode,engine,loadNotice,msg,transfer,local,online);
 const diskTab=button(mode,tr("On this computer","Bu bilgisayarda"),()=>show(false),"");
 const hubTab=button(mode,tr("Find online · Hugging Face","İnternette ara · Hugging Face"),()=>show(true),"");
 function show(remote){
  hubTab.setAttribute("aria-pressed",String(remote));diskTab.setAttribute("aria-pressed",String(!remote));
  local.hidden=remote;online.hidden=!remote;msg.hidden=true;
 }
 function status(text,bad=false){msg.textContent=text;msg.hidden=!text;msg.classList.toggle("error",bad)}
 function task(parent,label,fn,cls="outline"){
  const b=button(parent,label,async()=>{
   b.disabled=true;
   try{await fn(b)}catch(e){status(e.message,true)}
   finally{b.disabled=false}
  },cls);
  return b
 }
 function size(n){return n>=1073741824?(n/1073741824).toFixed(2)+" GiB":Math.ceil(n/1048576)+" MiB"}
 const market=(action,params={})=>api("model-market",{action,...params});
 const disk=el("div"),servers=el("div"),hits=el("div");
 const options=el("div",null,"catalogOptions");
 const folder=field(options,tr("Optional model folder","Model klasörü (isteğe bağlı)"),"");
 folder.placeholder=tr("Standard folders","Standart klasörler");
 const compute=field(engine,tr("When loading GGUF","GGUF yüklerken"),"auto",[["auto",tr("Automatic","Otomatik")],["gpu","GPU"],["cpu","CPU"]]);
 const localActions=el("div",null,"catalogActions");
 folder.parentElement.className="catalogFolder";
 local.append(disk,el("p",tr("Scan other folders for single-file GGUF models, or select a running local server.","Diğer klasörlerde tek dosyalı GGUF modelleri ara veya çalışan bir yerel sunucu seç.")),options,localActions,servers);
 let lastScan=[],pollTimer=0,scanRevision=0,bundled=false,useAfterInstall=null;
 const modelName=path=>path.split(/[\\/]/).pop().replace(/^[a-f0-9]{16}-/i,"");
 const busy=()=>maker.busy||maker.researchBusy||workspaceBusy||sending;
 const busyText=()=>tr("Finish the current job first.","Önce geçerli işi tamamla.");
 function loadingStatus(text,bad=false,finished=false){
  loadNotice.textContent=text;loadNotice.hidden=!text;loadNotice.classList.toggle("error",bad);
  if(finished&&(!box.isConnected||!$("modal").open))notify(text,bad)
 }
 async function useServer(port,m,entries,managed=false){
  if(loadingGGUF&&!managed)throw Error(busyText());
  const hub=managed?await api("connections"):null;
  if(managed&&(!hub.runtime.running||hub.runtime.port!==port))throw Error(hub.runtime.error||tr("Model server stopped.","Model sunucusu durdu."));
  if(busy())throw Error(busyText());
  if(managed){
   maker.hub=hub;$("runner").value="gguf";
   $("modelFile").value=hub.runtime.path;$("modelCompute").value=hub.runtime.compute||"auto";
   const name=modelName(hub.runtime.path);
   entries=entries.map(x=>x.id===m.id?{...x,label:name}:x);
   m={...m,label:name}
  }
  $("provider").value=ports.jan===port||ports.lm===port||ports.ollama===port?String(port):"0";
  $("port").value=port;$("key").value="";$("model").value=m.id;
  populateModelPicker("modelChoices","model",entries);refreshAssistantModels("local");
  $("makeProvider").value=managed?"managed":"local";
  maker.ready=true;setProvider();$("makeModel").value=m.id;
  populateModelPicker("makeChoices","makeModel",entries);
  if(!managed)await persist();
  showAccess();syncResearch();
  loadingStatus(tr("Selected for Assistant and Create","Asistan ve Üret için seçildi")+" · "+(m.label||m.id)+" · 127.0.0.1:"+port,false,true)
 }
 async function start(item,button,approved=false){
  if(loadingGGUF||busy())throw Error(busyText());
  loadingGGUF=compute.disabled=button.disabled=true;
  const label=button.textContent,device=compute.value;
  button.textContent=tr("Loading…","Yükleniyor…");
  status("");
  try{
   const {runtime:current}=await api("connections");
   if(!current.installed.gguf)throw Error(macBridge()?tr("The built-in GGUF engine is missing. Update Hex Helper and retry.","Dahili GGUF motoru bulunamadı. Hex Helper’ı güncelleyip yeniden dene."):tr("Install llama-server or select a running local server.","llama-server kur veya çalışan bir yerel sunucu seç."));
   const reuse=current.running&&current.kind==="gguf"&&current.path===item.path&&current.compute===device;
   if(!reuse&&(!approved||current.running)){
    const warning=current.running?tr("This will replace the active Hex Helper model.\n","Etkin Hex Helper modeli değiştirilecek.\n"):"";
    if(!confirm(warning+tr("Start this trusted GGUF for local text chat in Hex Helper?\n","Bu güvenilir GGUF modeli Hex Helper’da yerel metin sohbeti için başlatılsın mı?\n")+item.path))return
   }
   const name=modelName(item.path);
   loadingStatus(tr("Starting local model…","Yerel model başlatılıyor…")+" · "+name);
   loadNotice.scrollIntoView({block:"nearest"});
   const args={kind:"gguf",path:item.path,compute:device};
   if(current.running)args.replacePort=current.port;
   const runtime=reuse?current:await api("runtime-start",args);
   const started=Date.now();
   while(Date.now()-started<180000){
    const elapsed=Math.floor((Date.now()-started)/1000);
    loadingStatus(tr("Loading model…","Model yükleniyor…")+" · "+name+" · "+elapsed+tr(" s"," sn"));
    const {runtime:live}=await api("connections");
    if(!live.running||live.port!==runtime.port)throw Error(live.error||tr("The model stopped. Try a smaller GGUF or choose CPU.","Model durdu. Daha küçük bir GGUF veya CPU seçeneğini dene."));
    let entries;
    try{entries=await api("catalog",{provider:"managed",port:runtime.port})}catch{entries=[]}
    const models=entries.filter(x=>!x.nonText&&!x.embedding);
    const m=models.find(x=>x.id==="hex-helper")||models[0];
    if(m){
     await useServer(runtime.port,m,models,true);
     return
    }
    await new Promise(resolve=>setTimeout(resolve,850))
   }
   throw Error(tr("The model is still loading. Try Use in place again to reconnect, or stop it in Create.","Yükleme sürüyor. Tekrar bağlanmak için Yerinde kullan’a bas veya Üret’ten durdur."))
  }catch(e){
   loadingStatus(e.message,true,true)
  }finally{
   loadingGGUF=compute.disabled=button.disabled=false;
   button.textContent=label
  }
 }
 function useButton(parent,item){
  return task(parent,tr("Use in place","Yerinde kullan"),b=>start(item,b))
 }
 async function scan(managedOnly=false){
  const revision=++scanRevision;
  if(!managedOnly)status(tr("Scanning local files…","Yerel dosyalar taranıyor…"));
  const v=await market("scan",managedOnly?{managedOnly:true}:{folder:folder.value.trim()});
  if(revision!==scanRevision)return;
  disk.replaceChildren();lastScan=v.items;bundled=v.bundled;
  hint.textContent=bundled?tr("Built-in llama.cpp · Start a GGUF for local text chat. No other app needed.","Dahili llama.cpp · Yerel metin sohbeti için GGUF başlat. Başka uygulama gerekmez."):
   v.runtime?tr("Run an existing GGUF locally with llama.cpp.","Mevcut GGUF dosyasını llama.cpp ile yerelde çalıştır."):
   macBridge()?tr("Update Hex Helper to restore the built-in engine.","Dahili motoru geri yüklemek için Hex Helper’ı güncelle."):
   tr("Install llama-server or select a running local server.","llama-server kur veya çalışan bir yerel sunucu seç.");
  if(!managedOnly)status(v.items.length+tr(" GGUF models in "," GGUF modeli · ")+v.roots+tr(" folders"," klasör")+
   (v.limited?tr(" · Scan limit reached, choose a narrower folder."," · Tarama sınırına ulaşıldı, alt klasör seç."):""));
  for(const item of v.items){
   const r=row(disk,modelName(item.name),size(item.size)+" · "+item.path.replace(setup.home,"~"));
   if(item.managed)chip(r,"Hex Helper");
   if(v.runtime)useButton(r,item)
  }
  if(v.patches?.length){
   const note=el("div",null,"modelIssue");
   note.append(el("strong",tr("GGUF patch · Needs a base model","GGUF yaması · Ana model gerekli")),
    el("p",tr("These files contain partial weights. Choose a complete, single-file chat model instead.","Bu dosyalar modelin yalnızca bazı ağırlıklarını içeriyor. Tek dosyalık tam bir sohbet modeli seç.")),
    el("small",v.patches.map(modelName).join(", ")));
   task(note,tr("Find a complete model","Tam model bul"),async()=>{show(true);query.focus()});
   disk.append(note)
  }
 }
 task(localActions,tr("Scan GGUF files","GGUF dosyalarını tara"),()=>scan(),"primary");
 task(localActions,tr("Scan local servers","Yerel sunucuları tara"),async()=>{
  status(tr("Checking local model servers…","Yerel model sunucuları kontrol ediliyor…"));
  servers.replaceChildren();
  const known=[["Jan",1337],["LM Studio",1234],["Ollama",11434]];
  const {runtime}=await api("connections");
  if(runtime.running)known.push(["Hex Helper",runtime.port]);
  const groups=await Promise.all(known.map(async([label,port])=>{
   try{return [label,port,await api("catalog",{provider:"local",port})]}catch{return [label,port,[]]}
  }));
  let n=0;
  for(const [label,port,entries] of groups){
   for(const m of entries.filter(x=>!x.nonText&&!x.embedding).slice(0,100)){
    n++;
    const r=row(servers,m.label||m.id,label+" · 127.0.0.1:"+port);
    task(r,tr("Use","Kullan"),()=>useServer(port,m,entries,label==="Hex Helper"&&runtime.kind==="gguf"))
   }
  }
  status(n?n+tr(" local chat models"," yerel sohbet modeli"):tr("No local chat models found. For custom ports or keys use Chat models.","Yerel sohbet modeli bulunamadı. Özel port veya anahtar için Sohbet modelleri sekmesini kullan."))
 });
 const remoteFilters=el("div",null,"catalogOptions");
 const query=field(remoteFilters,tr("Public model name","Herkese açık model adı"),"");
 query.placeholder="Instruct · Qwen · Llama";query.maxLength=96;
 const budget=field(remoteFilters,tr("Maximum preferred file size","Tercih edilen en büyük dosya"),"0",[["0",tr("Automatic","Otomatik")],...[2,4,6,8,10,12,16,24,32].map(n=>[n,n+" GiB"])]);
 const actions=el("div",null,"catalogActions");
 online.append(el("p",tr("Only search terms go to Hugging Face. Leave the name empty for popular instruction models. Local paths, available memory and documents stay here.","Hugging Face’e yalnızca arama terimleri gider. Popüler talimat modelleri için adı boş bırak. Dosya yolların, boş bellek bilgisi ve belgelerin yerelde kalır.")),remoteFilters,actions,hits);
 async function monitor(data){
  clearTimeout(pollTimer);transfer.replaceChildren();
  if(data.id!==useAfterInstall)useAfterInstall=null;
  if(!data.file)return;
  transfer.append(el("strong",data.file));
  if(data.running){
   const progress=el("progress");progress.max=data.size;progress.value=data.received;
   transfer.append(progress,el("small",size(data.received)+" / "+size(data.size)));
   task(transfer,tr("Cancel","İptal"),async()=>{await market("cancel",{id:data.id})});
   // Only an explicit Install & use request keeps polling after the panel closes.
   pollTimer=setTimeout(()=>{
    if(useAfterInstall||$("modal").open&&box.isConnected)market("status").then(monitor).catch(e=>{
     useAfterInstall=null;loadingStatus(e.message,true,true)
    })
   },900)
  }else if(data.error){
   if(useAfterInstall&&(!box.isConnected||!$("modal").open))notify(data.error,true);
   useAfterInstall=null;transfer.append(el("small",data.error,"modelIssue"))
  }else if(data.result){
   transfer.append(el("small",(data.result.reused?tr("Verified existing file","Mevcut dosya doğrulandı"):tr("Installed and verified","Kuruldu ve doğrulandı"))+" · "+data.result.path.replace(setup.home,"~")));
   const item={name:data.file,path:data.result.path};
   const use=useButton(transfer,item);
   if(useAfterInstall&&useAfterInstall===data.id){
    useAfterInstall=null;
    if(busy()||loadingGGUF)loadingStatus(tr("Download verified. Finish the current job, then choose Use in place.","İndirme doğrulandı. Geçerli işi bitirip Yerinde kullan’ı seç."),true,true);
    else await start(item,use,true)
   }
  }
 }
 async function install(item,dest,activate=false){
  const found=lastScan.find(f=>f.size===item.size&&f.name.toLowerCase().endsWith(item.file.split("/").pop().toLowerCase()));
  const note=found?tr("A possible local copy was found. To reuse it, cancel and use the local tab.\n","Benzer yerel dosya bulundu. Onu kullanmak için iptal edip yerel sekmeye git.\n"):"";
  const prompt=activate?tr("Download, verify and start this trusted model in Hex Helper for local text chat? Review the publisher and license first.","Bu güvenilir model indirilsin, doğrulansın ve Hex Helper’da yerel metin sohbeti için başlatılsın mı? Önce yayıncıyı ve lisansı kontrol et."):
   tr("Install a separate, SHA-256 verified copy? Review the publisher and license first.","SHA-256 ile doğrulanan ayrı bir kopya kurulsun mu? Önce yayıncıyı ve lisansı kontrol et.");
  if(!confirm(note+prompt+
   "\n"+item.repo+"\n"+item.file+"\n"+size(item.size)+" · "+(item.license||tr("Check model card","Model kartına bak"))+
   "\n"+dest+"\nSHA-256 "+item.sha))return;
  const transferState=await market("install",{id:item.id,allowInstall:true});
  if(!loadingGGUF)loadingStatus("");
  useAfterInstall=activate?item.id:null;
  await monitor(transferState);
  transfer.scrollIntoView({block:"nearest"})
 }
 const search=task(actions,tr("Search & recommend","Ara ve öner"),async()=>{
  hits.replaceChildren();
  status(tr("Checking file sizes and checksums…","Dosya boyutları ve sağlama toplamları denetleniyor…"));
  const result=await market("search",{query:query.value.trim(),gib:Number(budget.value),allowSearch:true});
  const basis={unified:tr("One third of total unified memory","Toplam birleşik belleğin üçte biri"),vram:tr("65% of free NVIDIA VRAM","Boş NVIDIA VRAM’in %65’i"),ram:tr("50% of available RAM","Kullanılabilir RAM’in %50’si"),default:tr("Default","Varsayılan"),custom:tr("Your limit","Seçimin")};
  status(basis[result.basis]+" · "+size(result.budget)+(result.failed?" · "+result.failed+tr(" unavailable repositories"," erişilemeyen depo"):""));
  if(!result.groups.length){
   hits.append(el("p",tr("No public single-file GGUF with a verified size and SHA-256 was found. Try a different model name.","Boyut ve SHA-256 bilgisi olan tek dosyalı, herkese açık GGUF bulunamadı. Başka model adı dene.")));return
  }
  hits.append(el("p",tr("Ranked by file size budget, preferred quantization and download count. Runtime memory and model support vary. Check the model card before installing.","Sıralamada boyut sınırı, tercih edilen kuantizasyon ve indirme sayısı kullanılır. Motorun bellek gereksinimi ve model desteği değişir. Kurmadan önce model kartını kontrol et.")));
  for(const [index,group] of result.groups.entries()){
   const first=group[0],entry=el("article",null,"catalogEntry");
   hits.append(entry);
   const name=el("a",first.repo);name.href="https://huggingface.co/"+first.repo;name.target="_blank";name.rel="noreferrer noopener";
   entry.append(name,el("small",first.downloads.toLocaleString()+tr(" downloads"," indirme")+" · "+(first.license||tr("License on model card","Lisans model kartında"))));
   const choice=field(entry,"GGUF","0",group.map((f,i)=>[i,size(f.size)+" · "+f.file]));
   const line=el("div",null,"catalogActions");entry.append(line);
   const redraw=()=>{
    line.replaceChildren();
    const item=group[Number(choice.value)];
    const copy=lastScan.find(f=>f.size===item.size&&f.name.toLowerCase().endsWith(item.file.split("/").pop().toLowerCase()));
    if(copy) {
     line.append(el("small",tr("Possible local match","Olası yerel eşleşme")));
     useButton(line,copy)
    }
    const hint=!item.fits?tr("Above preferred size","Boyut sınırını aşıyor"):index===0&&item===first?tr("Recommended","Önerilen"):tr("Within preferred size","Boyut sınırında");
    line.append(el("small",hint,item.fits?"fit":"exceeds"));
    if(bundled&&!copy)task(line,tr("Install & use","Kur ve kullan"),()=>install(item,result.folder,true),"primary");
    task(line,tr("Install separately","Ayrı kur"),()=>install(item,result.folder));
   };
   choice.onchange=redraw;redraw()
  }
 },"primary");
 query.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();search.click()}};
 show(false);
 box.resume=async()=>{
  try{
   if(!scanRevision)await scan(true);
   await monitor(await market("status"))
  }catch(e){status(e.message,true)}
 };
 return box
}
