// SPDX-License-Identifier: AGPL-3.0-only
// Draft images stay on device. Convert local photos to a bounded, metadata-free JPEG.
function draftPhoto(photo) {
 const figure=document.createElement("figure"),image=document.createElement("img");
 figure.className="draftPhoto";
 image.src="data:image/jpeg;base64,"+photo.data;image.alt=photo.alt||"";image.loading="lazy";
 figure.append(image);
 const cap=document.createElement("figcaption");
 if(photo.alt)cap.append(document.createTextNode(photo.alt));
 if(photo.credit){
  const source=document.createElement(photo.url?"a":"span");
  if(photo.url&&["https://commons.wikimedia.org/wiki/File:","https://openverse.org/image/","https://images.nasa.gov/details/"].some(prefix=>photo.url.startsWith(prefix))){source.href=photo.url;source.rel="noreferrer noopener";source.target="_blank"}
  source.textContent=photo.credit;cap.append(source)
 }
 figure.append(cap);
 return figure
}
// Desktop only
async function decodeStudioPhoto(file){
 if(!file||!["image/png","image/jpeg"].includes(file.type)||file.size>16000000)
  throw Error(tr("Choose a PNG or JPEG up to 16 MB.","En fazla 16 MB boyutunda PNG veya JPEG seç."));
 const source=new Image();
 source.src=URL.createObjectURL(file);
 try{
  await source.decode();
  const width=source.naturalWidth,height=source.naturalHeight;
  if(!width||!height||width*height>40000000)throw Error(tr("Choose a smaller photo.","Daha küçük bir görsel seç."));
  const canvas=document.createElement("canvas");
  for(const size of [1152,896,704,512]){
   const ratio=Math.min(1,size/Math.max(width,height));
   canvas.width=Math.max(1,Math.round(width*ratio));canvas.height=Math.max(1,Math.round(height*ratio));
   const ctx=canvas.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(source,0,0,canvas.width,canvas.height);
   const data=canvas.toDataURL("image/jpeg",.82).split(",")[1];
   if(data&&data.length<=240000)return {data,width:canvas.width,height:canvas.height,alt:"",credit:"",url:""}
  }
  throw Error(tr("Choose a smaller photo.","Daha küçük bir görsel seç."))
 }finally{URL.revokeObjectURL(source.src)}
}
function editStudioPhoto(parent,d,s,redraw){
 const tools=el("div",null,"studioPhotoTools"),picker=el("input");
 picker.type="file";picker.accept="image/png,image/jpeg";picker.hidden=true;tools.append(picker);
 if(s.photo){
  parent.append(draftPhoto(s.photo));
  editorField(parent,tr("Image description","Görsel açıklaması"),s.photo.alt,x=>s.photo.alt=x,0,180);
  if(!s.photo.url&&!s.photo.credit?.startsWith("AI-generated"))editorField(parent,tr("Image credit","Görsel kaynağı"),s.photo.credit,x=>s.photo.credit=x,0,240);
  controlButton(tools,tr("Remove photo","Fotoğrafı kaldır"),()=>{s.photo=null;redraw()})
 }
 controlButton(tools,s.photo?tr("Replace photo","Fotoğrafı değiştir"):tr("Add photo","Fotoğraf ekle"),()=>picker.click());
 picker.onchange=protect(async()=>{
  const file=picker.files[0];picker.value="";if(!file)return;
  if(!s.photo&&d.sections.filter(x=>x.photo).length>=5)throw Error(tr("Use up to five photos per draft.","Taslak başına en fazla beş fotoğraf ekleyebilirsin."));
  const photo=await decodeStudioPhoto(file);
  if(maker.draft!==d||!d.sections.includes(s)||maker.busy)return;
  s.photo=photo;redraw()
 });
 parent.append(tools);
 const panel=el("details",null,"imageEditor");
 panel.append(el("summary",tr("Search or generate an image","Görsel ara veya üret")));
 let built=false;
 panel.ontoggle=()=>{
  if(!panel.open||built)return;
  built=true;
  const settings=imageSettings(panel);
  const query=field(panel,tr("Image description or search terms","Görsel tarifi veya arama terimleri"),"");
  query.placeholder=tr("e.g. Hubble telescope","Örn. Hubble telescope");query.maxLength=400;
  const row=el("div",null,"studioPhotoTools"),status=el("small"),preview=el("div",null,"imagePreview");
  const exclude=[],busy=()=>!panel.isConnected||maker.draft!==d||!d.sections.includes(s)||maker.busy;
  let candidate=null;
  const find=controlButton(row,tr("Preview image","Görseli önizle"),async()=>{
   if(busy()||find.disabled)return;
   if(!s.photo&&d.sections.filter(x=>x.photo).length>=5)throw Error(tr("Use up to five photos per draft.","Taslak başına en fazla beş görsel ekleyebilirsin."));
   const subject=query.value.trim();
   if(subject.length<3)throw Error(tr("Enter a subject first.","Önce bir konu gir."));
   const opts=settings.approve(1,subject);
   if(!opts)return;
   find.disabled=true;use.hidden=true;preview.replaceChildren();candidate=null;
   status.textContent=opts.allowGeneration||opts.allowModelImages?tr("Preparing image…","Görsel hazırlanıyor…"):tr("Searching image collections…","Görsel koleksiyonlarında aranıyor…");
   try{
    const r=await api("studio-image",{...opts,query:subject,exclude:exclude.slice(-12)});
    if(busy())return;
    candidate=renderDrawing(r.photo);
    if(candidate.url)exclude.push(candidate.url);
    preview.append(draftPhoto(candidate));use.hidden=false;
    status.textContent=tr("Review the image and credit before use.","Kullanmadan önce görseli ve kaynağını kontrol et.");
   }catch(e){status.textContent=e.message}
   finally{find.disabled=false}
  });
  const use=controlButton(row,tr("Use this image","Bu görseli kullan"),()=>{
   if(busy()||!candidate)return;
   s.photo=candidate;maker.files=[];redraw()
  },"primary");
  use.hidden=true;status.setAttribute("role","status");panel.append(row,status,preview)
 };
 parent.append(panel)
}

function renderDrawing(photo){
 if(!photo?.drawing)return photo;
 const canvas=document.createElement("canvas");canvas.width=960;canvas.height=640;
 const ctx=canvas.getContext("2d"),scene=photo.drawing;
 ctx.fillStyle=scene.background;ctx.fillRect(0,0,960,640);
 for(const [kind,color,x,y,a,b,c,d] of scene.shapes){
  ctx.fillStyle=ctx.strokeStyle=color;ctx.beginPath();
  if(kind==="rect")ctx.fillRect(x,y,a,b);
  if(kind==="oval"){ctx.ellipse(x,y,Math.abs(a),Math.abs(b),0,0,Math.PI*2);ctx.fill()}
  if(kind==="line"){ctx.lineWidth=Math.max(1,Math.min(96,c));ctx.moveTo(x,y);ctx.lineTo(a,b);ctx.stroke()}
  if(kind==="triangle"){ctx.moveTo(x,y);ctx.lineTo(a,b);ctx.lineTo(c,d);ctx.closePath();ctx.fill()}
 }
 for(const q of [.9,.72,.5]){
  const data=canvas.toDataURL("image/jpeg",q).split(",")[1];
  if(data&&data.length<=320000)return {data,width:960,height:640,alt:photo.alt,credit:photo.credit,url:""}
 }
 throw Error(tr("Drawing too large","Çizim çok büyük"))
}
function finishDrawings(state){
 for(const s of state.draft?.sections||[])if(s.photo?.drawing){
  try{s.photo=renderDrawing(s.photo)}
  catch(e){s.photo=s.photo.previous||null;(state.warnings??=[]).push(e.message);state.addedPhotos--}
 }
 return state
}
function imageSettings(parent){
 const wrap=el("div",null,"imageSettings");
 parent.append(wrap);
 const sources=el("div",null,"imageChoices");wrap.append(sources);
 const choices=[["openverse","Openverse"],["commons","Wikimedia Commons"],["nasa","NASA Image Library"]];
 const boxes=choices.map(([id,title])=>{
  const label=el("label"),box=el("input");box.type="checkbox";box.value=id;box.checked=true;
  label.append(box,el("span",title));sources.append(label);return box
 });
 const toggle=button(sources,"",()=>{const on=!boxes.every(b=>b.checked);boxes.forEach(b=>b.checked=on);update()});
 const mode=field(wrap,tr("After searching selected collections","Seçili koleksiyonlarda aradıktan sonra"),"search",[
  ["search",tr("Search only","Yalnızca ara")],
  ["model",tr("Generate if missing · connected model","Bulunamazsa üret · bağlı model")],
  ["drawing",tr("Draw with the current model","Mevcut modelle çiz")],
  ["paid",tr("Separate OpenAI Images API · paid","Ayrı OpenAI Images API · ücretli")]]);
 const paid=el("div",null,"imageBilling");wrap.append(paid);
 const model=field(paid,tr("Image model","Görsel modeli"),"gpt-image-2.5-flare",["gpt-image-2.5-flare","gpt-image-2.5-sunburst","gpt-image-1.5","gpt-image-1-mini"].map(x=>[x,x]));
 const key=field(paid,tr("Separate OpenAI API key · this window only","Ayrı OpenAI API anahtarı · yalnızca bu pencere"),"");
 key.type="password";key.autocomplete="off";key.className="imageKey";
 const hint=el("small");wrap.append(hint);
 function update(){
  const any=boxes.some(b=>b.checked);
  toggle.textContent=boxes.every(b=>b.checked)?tr("Clear all","Tümünü kaldır"):tr("Select all","Hepsini seç");
  paid.hidden=mode.value!=="paid";if(paid.hidden)key.value="";
  const plan=mode.value==="search"?tr("No generation.","Üretim kapalı."):
    mode.value==="paid"?tr("Separate API billing.","Ayrı API ücreti uygulanır."):
    mode.value==="drawing"?tr("The model designs shapes. Hex renders them locally.","Model şekilleri tasarlar. Hex çizimi cihazda oluşturur."):
    tr("ChatGPT and OpenAI use the image tool if supported. Other models design a drawing. Plan limits or charges may apply.","ChatGPT ve OpenAI destekliyorsa görsel aracını kullanır. Diğer modeller çizim tasarlar. Plan sınırı veya ücret uygulanabilir.");
  hint.textContent=(any?tr("Search in order until a match. ","Eşleşene kadar sırayla ara. "):tr("No image search. ","Görsel arama kapalı. "))+plan
 }
 boxes.forEach(b=>b.onchange=update);mode.onchange=update;update();
 function approve(documents,subject="",connection=providerArgs()){
  const n=subject?1:documents*2,selected=choices.filter((_,i)=>boxes[i].checked);
  const imageSources=selected.map(([id])=>id);
  const lines=[subject||tr("Up to two subjects per document.","Belge başına en fazla iki konu.")];
  if(selected.length)lines.push(tr("Send search terms to ","Arama terimlerini şu kaynaklara gönder ")+selected.map(x=>x[1]).join(", ")+"?");
  const args={imageMode:"all",imageSources,allowIllustrations:true};
  if(mode.value==="search"){
   if(!selected.length)throw Error(tr("Select a collection or enable generation.","Bir koleksiyon seç veya üretimi aç."))
  }else if(mode.value==="paid"){
   if(!key.value.trim())throw Error(tr("Separate Images API selected. Choose connected model to use your sign-in.","Ayrı Images API seçildi. Oturumunu kullanmak için bağlı modeli seç."));
   Object.assign(args,{imageMode:selected.length?"fallback":"generate",allowGeneration:true,imageModel:model.value,imageKey:key.value.trim()});
   lines.push(tr("Paid OpenAI image requests, maximum ","Ücretli OpenAI görsel isteği, en fazla ")+n+" · "+model.value);
  }else{
   if(!connection?.model||connection.provider==="offline")throw Error(tr("Select a connected model.","Bağlı bir model seç."));
   args.imageMode=mode.value==="model"&&["chatgpt","openai"].includes(connection.provider)?"connected":"drawing";
   args.allowModelImages=true;
   lines.push((args.imageMode==="connected"?tr("Image tool","Görsel aracı"):tr("Model drawing","Model çizimi"))+" · "+connection.provider+" · "+connection.model,
    tr("Send the subject for up to ","Konuyu şu sayıda isteğe kadar gönder ")+n+tr(" requests. Plan limits or fees may apply."," istek. Plan sınırı veya ücret uygulanabilir."));
   if(subject)Object.assign(args,connection,{allowCloud:connection.provider in remoteHosts})
  }
  return confirm(lines.join("\n\n"))?args:null
 }
 return {wrap,approve,clear(){key.value="";mode.value="search";boxes.forEach(b=>b.checked=true);update()}}
}
function updateDesignReceipt(state){
 const d=state.designReport;
 if(!d)return "";
 const parts=[d.figures+" / "+d.sections+tr(" sections with diagrams"," bölümde şema"),tr("AI designs ","AI tasarımları ")+d.designed];
 if(d.mapped)parts.push(tr("Local maps ","Yerel haritalar ")+d.mapped);
 if(state.addedPhotos)parts.push(tr("Images ","Görseller ")+state.addedPhotos);
 if(state.researchExcerpts)parts.push(tr("Verified excerpts ","Doğrulanan alıntılar ")+state.researchExcerpts);
 return parts.join(" · ")
}
