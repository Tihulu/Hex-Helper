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
   status.textContent=opts.allowGeneration?tr("Preparing image…","Görsel hazırlanıyor…"):tr("Searching image collections…","Görsel koleksiyonlarında aranıyor…");
   try{
    const r=await api("studio-image",{...opts,query:subject,exclude:exclude.slice(-12)});
    if(busy())return;
    candidate=r.photo;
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

// Search and paid generation have independent controls. Never copy a text
// provider credential or include the image credential in snapshots/exports.
function imageSettings(parent){
 const wrap=el("div",null,"imageSettings");
 parent.append(wrap);
 const mode=field(wrap,tr("Image source","Görsel kaynağı"),"all",[
  ["all",tr("Search · Openverse, Wikimedia, NASA","Ara · Openverse, Wikimedia, NASA")],
  ["openverse","Openverse"],["commons","Wikimedia Commons"],["nasa","NASA Image Library"],
  ["generate",tr("Generate with AI · OpenAI API","AI ile üret · OpenAI API")],
  ["fallback",tr("Search first, generate if missing","Önce ara, bulunamazsa üret")]]);
 const paid=el("div",null,"imageBilling");wrap.append(paid);
 const model=field(paid,tr("Image model","Görsel modeli"),"gpt-image-2.5-flare",["gpt-image-2.5-flare","gpt-image-2.5-sunburst","gpt-image-1.5","gpt-image-1-mini"].map(x=>[x,x]));
 const key=field(paid,tr("OpenAI API key · this window only","OpenAI API anahtarı · yalnızca bu pencere"),"");
 key.type="password";key.autocomplete="off";key.className="imageKey";
 paid.append(el("small",tr("Each generated image can incur an API charge. Requires a separate API key even when signed in with ChatGPT.","Her görsel için API ücreti oluşabilir. ChatGPT ile giriş yapsan da ayrı bir API anahtarı gerekir.")));
 const hint=el("small");wrap.append(hint);
 const billing=()=>["generate","fallback"].includes(mode.value);
 mode.onchange=()=>{
  paid.hidden=!billing();if(paid.hidden)key.value="";
  hint.textContent=mode.value==="generate"?tr("Only the image description goes to the image model.","Görsel modeline yalnızca görsel tarifi gönderilir."):
    tr("Use short public keywords. Search may return no match. Check each source and usage terms.","Kısa, herkese açık arama terimleri kullan. Sonuç bulunamayabilir. Kaynağı ve kullanım koşullarını kontrol et.");
 };
 mode.onchange();
 function approve(documents,subject=""){
  const n=subject?1:documents*2;
  const names=["all","fallback"].includes(mode.value)?"Openverse, Wikimedia Commons, NASA":mode.value;
  const lines=[subject||tr("The text model chooses up to two public image subjects per document.","Metin modeli belge başına herkese açık en fazla iki görsel konusu seçer.")];
  if(mode.value!=="generate")lines.push(tr("Send search terms to ","Arama terimlerini şu kaynaklara gönder ")+names+"?");
  if(billing()){
   if(!key.value.trim())throw Error(tr("Enter the image API key first.","Önce görsel API anahtarını gir."));
   lines.push(tr("Allow up to ","En fazla ")+n+tr(" paid image requests to OpenAI using "," ücretli OpenAI görsel isteğine izin verilsin mi? ")+model.value+"?");
  }
  if(!confirm(lines.join("\n\n")))return null;
  return {imageMode:mode.value,allowIllustrations:true,...(billing()?{allowGeneration:true,imageModel:model.value,imageKey:key.value.trim()}:{})}
 }
 return {wrap,approve,clear(){key.value="";mode.value="all";mode.onchange()}}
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
