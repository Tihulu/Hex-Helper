// SPDX-License-Identifier: AGPL-3.0-only
// This script runs only in the authenticated desktop, never on a video page.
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
const marketResults=new Map();
async function openMarket(){
 let currentFields=[],pending=[],testing=false,stopTests=false,testMode="light";
 const body=dialog("AI Market"),wrap=el("div",null,"aiMarket");
 body.append(wrap);
 const banner=el("div",null,"marketHeader"),tabs=el("div",null,"marketTabs");
 const notice=el("div",null,"marketNotice"),pane=el("div",null,"marketPane");
 notice.setAttribute("role","status");
 wrap.append(banner,tabs,notice,pane);
 let page="installed",inProgress=false,refreshing=false,issue=null,discovery=null;
 const installed=tr("Installed","Kurulu"),local=tr("Local models","Yerel modeller");
 const choices=[["installed",local],["download",tr("Get models","Model ekle")],["discover",tr("Find models","Model bul")],["hardware",tr("GPU & runtime","GPU ve motor")],["chat",tr("Chat models","Sohbet modelleri")]];
 function message(text,warning=false){
  notice.textContent=text;notice.classList.toggle("error",warning);notice.hidden=!text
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
 async function install(id){
  if(inProgress)return;
  const gpu=id==="gpu-runtime";
  if(!confirm(marketInstallPrompt(id,setup.media.market)))return;
  inProgress=true;issue={id,text:tr("Preparing…","Hazırlanıyor…")};
  message(gpu?tr("Building the GPU backend…","GPU motoru derleniyor…"):tr("Preparing and verifying local files…","Yerel dosyalar hazırlanıp doğrulanıyor…"));
  renderMarket();
  try{
   const r=await api("market-install",{id});
   message(r.repaired?tr("Private runtime verified. Test the translation again.","Özel motor doğrulandı. Çeviriyi tekrar dene."):r.reused?tr("Existing model reused.","Mevcut model kullanıldı."):gpu?tr("Build complete. Run the GPU test now.","Derleme tamamlandı. Şimdi GPU testini çalıştır."):tr("Ready. Choose your model in Local models.","Hazır. Yerel modellerden seçebilirsin."));
   issue=null;await refresh()
  }catch(e){issue={id,text:e.message};message(e.message,true)}
  finally{inProgress=false;renderMarket()}
 }
 async function testTranslation(id,source,target,engine){
  if(inProgress)return;
  const profile=testMode==="light"?"light":currentFields[4]?.value||"auto";
  inProgress=true;issue={id,text:tr("Testing actual translation…","Gerçek çeviri deneniyor…")};message(issue.text);renderMarket();
  const examples={tr:"Merhaba, bugün hava çok güzel.",en:"Hello, the weather is very nice today.",de:"Hallo, heute ist das Wetter sehr schön.",fr:"Bonjour, il fait très beau aujourd’hui."};
  try{
   const r=await api("translate-text",{source,target,engine,performance:profile,text:examples[source]||"Hello."});
   if(!r.text?.trim())throw Error(tr("Empty translation","Boş çeviri"));
   const device=r.device?.toUpperCase()||(profile==="light"?"CPU":"?");
   issue={id,text:device+" · "+profile+" · "+r.text,ok:true};message(engine+" · "+r.text)
  }catch(e){
   const summary=setup.media.market;
   const files=engine==="argos"?summary.files?.[id]:summary.neural?.find(m=>m.id===engine)?.path;
   const hint=files?"":tr(" No complete standalone model was found. Check the original model and tokenizer files.",
     " Bağımsız motor için gerekli model dosyaları eksik. Model ve sözcük ayırıcı dosyalarını kontrol et.");
   const fileError=/cannot open|tokenizer|weight|model files missing/i.test(e.message);
   const blocked=fileError||/memory|timed out|direction|token limit|signal: 9/i.test(e.message);
   issue={id,text:e.message+hint+(fileError?tr(" Verify model files before repairing libraries."," Önce model dosyalarını doğrula."):""),repair:files&&!blocked?(engine==="argos"?"repair-argos":"repair-neural"):null,failed:true};
   message(issue.text,true)
  }
  finally{inProgress=false;marketResults.set(id,{...issue,time:new Date().toLocaleTimeString()});renderMarket()}
 }
 function modelIssue(row,id){
  const result=marketResults.get(id);const item=issue?.id===id?issue:result;
  if(!item)return;
  showResult(row,item)
 }
 function showResult(row,issue){
  const badge=row.querySelector(".ok");
  if(badge&&issue.failed){badge.textContent=tr("Test failed","Test başarısız");badge.className="off"}
  if(badge&&issue.ok)badge.textContent=tr("Test passed","Test başarılı");
  row.children[0].append(el("small",(issue.time?issue.time+" · ":"")+issue.text,issue.ok?"":"modelIssue"));
  const repair=issue.repair;
  if(repair)button(row,tr("Repair runtime","Motoru onar"),()=>install(repair)).disabled=inProgress||active()
 }
 function renderMarket(){
  const m=setup.media||{},list=m.models||[],a=m.translation||{},summary=m.market||{items:[]};
  const known=Object.keys(summary.files||{}),pairs=[...new Set([...(a.pairs||[]),...known])];
  const lock=inProgress||testing||summary.busy;
  if(currentFields.length)pending=currentFields.map(x=>x.value);
  currentFields=[];
  const auto=tr("Automatic","Otomatik");
  const ready=list.filter(model=>model.gpu||model.cpu);
  banner.replaceChildren();
  const intro=el("div");
  intro.append(el("b",page==="discover"?tr("Local text models","Yerel metin modelleri"):tr("Speech & translation","Konuşma ve çeviri")),
   el("small",page==="discover"?tr("GGUF files and running servers","GGUF dosyaları ve çalışan sunucular"):ready.length+tr(" speech models"," konuşma modeli")+"  ·  "+pairs.length+tr(" language pairs"," dil çifti")));
  banner.append(intro);
  const scan=button(banner,tr("Rescan","Tekrar tara"),async()=>{message("");await refresh()});
  scan.disabled=inProgress;scan.hidden=page==="discover";
  tabs.replaceChildren();
  for(const [key,title] of choices){
   const b=button(tabs,title,()=>{page=key;if(!inProgress)message("");renderMarket()},"");
   b.setAttribute("aria-pressed",String(page===key))
  }
  pane.replaceChildren();
  if(page==="installed"){
   const grid=el("div",null,"marketGrid");pane.append(grid);
   const models=(english,preferred)=>{
    const entries=[["",auto]];
    for(const model of ready.filter(m=>!english||m.english)){
     const same=list.filter(x=>x.name===model.name).length>1;
     entries.push([model.id,model.name+(same?" · "+model.id.split(/[\\/]/).slice(-3,-1).join("/"):"")])
    }
    if(preferred&&!entries.some(([v])=>v===preferred))entries.push([preferred,tr("Unavailable · reselect","Bulunamadı · tekrar seç")]);
    return entries
   };
   const engine=field(grid,tr("Speech model","Konuşma modeli"),val("mediaModel"),models(false,val("mediaModel")));
   const compute=field(grid,tr("Compute","İşlemci"),val("compute"),[["auto",auto],["gpu",tr("GPU only","Sadece GPU")],["cpu",tr("CPU only","Sadece CPU")]]);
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
   const preset=field(pane,tr("Model profile","Model profili"),cfg.performance||"auto",profiles);
   currentFields=[engine,compute,provider,english,preset];
   currentFields.forEach((f,i)=>{if(pending[i]!=null&&Array.from(f.options||[]).some(x=>x.value===pending[i]))f.value=pending[i];f.disabled=lock});
   explain();
   preset.onchange=()=>{engine.value="";english.value=""};
   const save=button(pane,tr("Use selected models","Seçili modelleri kullan"),async()=>{
    const chosen=ready.find(m=>m.id===engine.value);
    if(engine.value&&!chosen)return message(tr("Rescan and select an available speech model.","Tekrar tara ve kullanılabilir bir konuşma modeli seç."),true);
    if(compute.value!=="auto"&&!(chosen?[chosen]:ready).some(m=>m[compute.value]))return message(tr("Choose a compatible device or install a runtime.","Uyumlu bir cihaz seç veya motor kur."),true);
    if(english.value&&!ready.some(m=>m.english&&m.id===english.value))return message(tr("Select multilingual Whisper.","Çok dilli Whisper seç."),true);
    if(["argos","nllb","madlad"].includes(provider.value)&&!a[provider.value])return message(tr("Translation model unavailable.","Çeviri modeli kullanılamıyor."),true);
    if(provider.value==="local"&&!val("model").trim())return message(tr("Choose a model in your local server settings first.","Önce yerel sunucu ayarlarından bir model seç."),true);
    $("mediaModel").value=engine.value;$("compute").value=compute.value;$("performance").value=preset.value;
    if(ready.length)$("speechEngine").value="media";
    await saveQueue.catch(()=>{});
    cfg=await api("preferences",{settings:{...preferences(),englishModel:english.value,captionTranslator:provider.value}});
    paintDevices();render();message(tr("Saved for the next caption session.","Sonraki altyazı oturumu için kaydedildi."))
   },"primary");
   save.disabled=lock;
   section(tr("Speech models on disk","Bilgisayardaki konuşma modelleri"));
   if(!list.length)pane.append(el("p",tr("No local Whisper models yet.","Henüz yerel Whisper modeli yok.")));
   for(const model of list){
    const r=row(pane,model.name,model.id.replace(setup.home,"~"));
    const kinds=[model.cpu&&"CPU",model.gpu&&tr("GPU candidate","GPU adayı")].filter(Boolean);
    if(!kinds.length&&model.kind==="ct2"){
     chip(r,tr("Runtime missing","Motor eksik"),false);
     button(r,tr("Enable","Etkinleştir"),()=>install("faster-whisper-runtime")).disabled=lock
    }else chip(r,kinds.join(" / ")||tr("Runtime missing","Motor eksik"),!!kinds.length);
    modelIssue(r,"faster-whisper-runtime")
   }
   section(tr("Translation models","Çeviri modelleri"));
   const tests=pairs.filter(k=>a.pairs?.includes(k)&&/^(en|tr|fr|de)-/.test(k)).map(k=>[k,...k.split("-"),"argos"]);
   for(const name of ["nllb","madlad"])if(a[name])tests.push([name,"tr","en",name]);
   const tools=el("div",null,"testTools");pane.append(tools);
   const mode=field(tools,tr("Test mode","Deneme modu"),testMode,[["light",tr("Quick · CPU","Hızlı · CPU")],["profile",tr("Selected profile","Seçili profil")]]);
   mode.onchange=()=>testMode=mode.value;mode.disabled=lock;
   button(tools,testing?tr("Stop after this test","Bu testten sonra dur"):tr("Test all","Tümünü dene")+" · "+tests.length,async()=>{
    if(testing){stopTests=true;return}
    testing=true;stopTests=false;
    try{for(const t of tests){if(stopTests||active()||!wrap.isConnected)break;await testTranslation(...t)}}
    finally{testing=false;renderMarket()}
   },"outline").disabled=!testing&&(!tests.length||lock||active());
   button(tools,tr("Old runtimes","Eski motorlar"),async()=>{
    const r=await api("market-install",{id:"inspect-repairs"});
    if(!r.count)return message(tr("No retired runtimes.","Eski motor yok."));
    if(confirm(r.count+" · "+Math.ceil(r.bytes/1048576)+" MiB — "+tr("Delete unused private repairs?","Kullanılmayan özel onarımlar silinsin mi?"))){
     await api("market-install",{id:"clean-repairs",confirmed:true});message(tr("Cleaned.","Temizlendi."))
    }
   }).disabled=lock||active();
   if(a.whisperEnglish)chip(row(pane,"Whisper → EN",tr("Uses multilingual speech weights","Çok dilli ses modelini paylaşır")),installed);
   for(const key of pairs){
    const good=a.pairs?.includes(key);
    const r=row(pane,"Argos · "+key.toUpperCase().replace("-"," → "),summary.files[key]?.replace(setup.home,"~")||"Media Center");
    if(good){chip(r,installed);const [source,target]=key.split("-");if(["tr","en","de","fr"].includes(source))button(r,tr("Test","Dene"),()=>testTranslation(key,source,target,"argos")).disabled=lock||active()}else button(r,tr("Enable","Etkinleştir"),()=>install("translation-runtime")).disabled=lock;
    modelIssue(r,good?key:"translation-runtime")
   }
   for(const name of ["nllb","madlad"]){
    const model=(summary.neural||[]).find(x=>x.id===name);
    const r=row(pane,name==="nllb"?"NLLB 600M":"MADLAD 400",model?.path||tr("Not downloaded","İndirilmedi"));
    if(a[name]){chip(r,installed);button(r,tr("Test","Dene"),()=>testTranslation(name,"tr","en",name)).disabled=lock||active()}else button(r,model?.path?tr("Enable","Etkinleştir"):tr("Download","İndir"),()=>install(name)).disabled=lock;
    modelIssue(r,name)
   }
   if(!pairs.length&&!a.whisperEnglish&&!a.nllb&&!a.madlad)pane.append(el("p",tr("Choose a language pair in Get models.","Model ekle bölümünden dil çifti seç.")))
  }else if(page==="download"){
   pane.append(el("p",tr("Existing files are reused in place. New downloads are verified before installation.","Mevcut dosyalar yerinde kullanılır. Yeni indirmeler kurulumdan önce doğrulanır.")));
   for(const speech of [true,false]){
    section(speech?tr("Multilingual Whisper","Çok dilli Whisper"):tr("Offline translation · Argos","Çevrimdışı çeviri · Argos"));
    for(const item of summary.items.filter(i=>i.speech===speech)){
     const r=row(pane,item.title,item.installed?tr("Found locally","Bilgisayarda bulundu"):item.mb+" MB · "+(speech?"Hugging Face":"Argos Open Tech"));
     if(item.installed&&(speech||item.ready))chip(r,installed);
     else button(r,item.installed?tr("Enable","Etkinleştir"):tr("Download","İndir"),()=>install(item.id)).disabled=lock
    }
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
   section(tr("Verify speech acceleration","Konuşma hızlandırmasını doğrula"));
   const pick=val("mediaModel");
   const verify=(english)=>{
    const selected=english?(cfg.englishModel||pick):pick;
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
   pane.append(el("p",tr("Automatic falls back to CPU. GPU only reports a failure if the model cannot use an accelerator. Standalone Argos runs on CPU.","Otomatik mod gerekirse CPU’ya geçer. Sadece GPU seçildiğinde hızlandırma başarısız olursa hata gösterilir. Bağımsız Argos CPU’da çalışır.")))
  }
 }
 message("");renderMarket()
}
