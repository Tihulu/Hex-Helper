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
  if(photo.url&&photo.url.startsWith("https://commons.wikimedia.org/wiki/File:")){source.href=photo.url;source.rel="noreferrer noopener";source.target="_blank"}
  source.textContent=photo.credit;cap.append(source)
 }
 figure.append(cap);
 return figure
}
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
  if(!s.photo.url)editorField(parent,tr("Image credit","Görsel kaynağı"),s.photo.credit,x=>s.photo.credit=x,0,240);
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
 parent.append(tools)
}
