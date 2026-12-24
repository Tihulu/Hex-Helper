// SPDX-License-Identifier: AGPL-3.0-only
// This panel is local to the authenticated desktop. Scanning never calls the Hub.
function modelDiscoveryPanel(row,chip){
 const box=el("section",null,"ggufCatalog"),local=el("section"),online=el("section"),transfer=el("div",null,"modelTransfer");
 const msg=el("div",null,"marketNotice");msg.setAttribute("role","status");msg.hidden=true;
 const mode=el("div",null,"catalogModes");
 box.append(mode,msg,transfer,local,online);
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
   try{await fn()}catch(e){status(e.message,true)}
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
 const compute=field(options,tr("When loading GGUF","GGUF yüklerken"),"auto",[["auto",tr("Automatic","Otomatik")],["gpu","GPU"],["cpu","CPU"]]);
 const localActions=el("div",null,"catalogActions");
 local.append(el("p",tr("Search Hex Helper, Jan, LM Studio, Hugging Face and llama.cpp folders for single-file GGUF models. Enter a folder to search only there.","Hex Helper, Jan, LM Studio, Hugging Face ve llama.cpp klasörlerinde tek dosyalı GGUF modelleri ara. Bir klasör girersen yalnızca orası taranır.")),options,localActions,disk,servers);
 let lastScan=[],pollTimer=0,loading=false;
 async function useServer(port,m,entries,managed=false){
  if(maker.busy||workspaceBusy)throw Error(tr("Finish the current job first.","Önce geçerli işi tamamla."));
  $("provider").value=ports.jan===port||ports.lm===port||ports.ollama===port?String(port):"0";
  $("port").value=port;$("key").value="";$("model").value=m.id;
  populateModelPicker("modelChoices","model",entries);refreshAssistantModels("local");
  $("makeProvider").value=managed?"managed":"local";
  if(managed){maker.hub=await api("connections");$("runner").value="gguf"}
  maker.ready=true;setProvider();$("makeModel").value=m.id;
  populateModelPicker("makeChoices","makeModel",entries);
  if(!managed)await persist();
  syncResearch();
  status(tr("Selected for Assistant and Create","Asistan ve Üret için seçildi")+" · "+(m.label||m.id)+" · 127.0.0.1:"+port)
 }
 async function start(item){
  if(loading||maker.busy||workspaceBusy)throw Error(tr("Finish the current job first.","Önce geçerli işi tamamla."));
  const hub=await api("connections");
  if(!hub.runtime.installed.gguf)throw Error(tr("Install llama-server or load this file in Jan or LM Studio, then scan local servers.","llama-server kur veya bu dosyayı Jan ya da LM Studio içinde yükleyip yerel sunucuları tara."));
  const warning=hub.runtime.running?tr("This will stop the current Hex Helper model server.\n","Çalışan Hex Helper model sunucusu durdurulacak.\n"):"";
  if(!confirm(warning+tr("Load this trusted model in place using llama.cpp?\n","Güvendiğin bu model llama.cpp ile bulunduğu yerden yüklensin mi?\n")+item.path))return;
  loading=true;
  try{
   if(hub.runtime.running)await api("runtime-stop");
   const runtime=await api("runtime-start",{kind:"gguf",path:item.path,compute:compute.value});
   status(tr("Loading model…","Model yükleniyor…"));
   const until=Date.now()+120000;
   while(Date.now()<until){
    await new Promise(resolve=>setTimeout(resolve,850));
    const {runtime:live}=await api("connections");
    if(!live.running||live.port!==runtime.port)throw Error(tr("llama-server stopped. Check model support and available memory.","llama-server durdu. Model uyumluluğunu ve boş belleği kontrol et."));
    let entries;
    try{entries=await api("catalog",{provider:"managed",port:runtime.port})}catch{continue}
    const m=entries.find(x=>x.id==="hex-helper")||entries.find(x=>!x.nonText);
    if(!m)continue;
    $("modelFile").value=item.path;
    await useServer(runtime.port,{...m,label:item.name},entries,true);return
   }
   throw Error(tr("Loading is taking longer. Check the managed server in Create.","Yükleme uzun sürüyor. Üret bölümündeki yönetilen sunucuyu kontrol et."))
  }finally{loading=false}
 }
 function useButton(parent,item){
  task(parent,tr("Use in place","Yerinde kullan"),()=>start(item))
 }
 async function scan(){
  status(tr("Scanning local files…","Yerel dosyalar taranıyor…"));
  const v=await market("scan",{folder:folder.value.trim()});
  disk.replaceChildren();lastScan=v.items;
  status(v.items.length+tr(" GGUF models in "," GGUF modeli · ")+v.roots+tr(" folders"," klasör")+
   (v.limited?tr(" · Scan limit reached, choose a narrower folder."," · Tarama sınırına ulaşıldı, alt klasör seç."):""));
  if(!v.runtime)disk.append(el("p",tr("To open GGUF files here, add llama-server to PATH. You can also use a running Jan, Ollama or LM Studio server.","GGUF dosyalarını burada açmak için llama-server’ı PATH’e ekle. Çalışan Jan, Ollama veya LM Studio sunucusunu da kullanabilirsin.")));
  for(const item of v.items){
   const r=row(disk,item.name,size(item.size)+" · "+item.path.replace(setup.home,"~"));
   if(item.managed)chip(r,"Hex Helper");
   if(v.runtime)useButton(r,item);else chip(r,"llama-server "+tr("required","gerekli"),false)
  }
 }
 task(localActions,tr("Scan GGUF files","GGUF dosyalarını tara"),scan,"primary");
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
  if(!data.file)return;
  transfer.append(el("strong",data.file));
  if(data.running){
   const progress=el("progress");progress.max=data.size;progress.value=data.received;
   transfer.append(progress,el("small",size(data.received)+" / "+size(data.size)));
   task(transfer,tr("Cancel","İptal"),async()=>{await market("cancel",{id:data.id})});
   pollTimer=setTimeout(()=>{if($("modal").open&&box.isConnected)market("status").then(monitor).catch(e=>status(e.message,true))},900)
  }else if(data.error){
   transfer.append(el("small",data.error,"modelIssue"))
  }else if(data.result){
   transfer.append(el("small",(data.result.reused?tr("Verified existing file","Mevcut dosya doğrulandı"):tr("Installed and verified","Kuruldu ve doğrulandı"))+" · "+data.result.path.replace(setup.home,"~")));
   useButton(transfer,{name:data.file,path:data.result.path})
  }
 }
 async function install(item,dest){
  const found=lastScan.find(f=>f.size===item.size&&f.name.toLowerCase().endsWith(item.file.split("/").pop().toLowerCase()));
  const note=found?tr("A possible local copy was found. To reuse it, cancel and use the local tab.\n","Benzer yerel dosya bulundu. Onu kullanmak için iptal edip yerel sekmeye git.\n"):"";
  if(!confirm(note+tr("Install a separate, SHA-256 verified copy? Review the publisher and license first.","SHA-256 ile doğrulanan ayrı bir kopya kurulsun mu? Önce yayıncıyı ve lisansı kontrol et.")+
   "\n"+item.repo+"\n"+item.file+"\n"+size(item.size)+" · "+(item.license||tr("Check model card","Model kartına bak"))+
   "\n"+dest+"\nSHA-256 "+item.sha))return;
  await monitor(await market("install",{id:item.id,allowInstall:true}));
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
    task(line,tr("Install separately","Ayrı kur"),()=>install(item,result.folder));
   };
   choice.onchange=redraw;redraw()
  }
 },"primary");
 query.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();search.click()}};
 show(false);
 box.resume=()=>market("status").then(monitor).catch(e=>status(e.message,true));
 return box
}
