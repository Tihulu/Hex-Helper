// SPDX-License-Identifier: AGPL-3.0-only
// Changes are requested explicitly. Conversation history stays in the window.
// Each turn sees the resulting document, not earlier chat messages or API keys.
"use strict";
function selectedEvidence(d,web){
 const positions=new Map(web.map((x,i)=>[x.url,i+1]));
 return {...d,web,sections:d.sections.map(s=>({...s,webRefs:(s.webRefs||[]).map(i=>positions.get(d.web?.[i-1]?.url)).filter(Boolean)}))}
}
function maskProject(value){
 if(Array.isArray(value))return value.map(maskProject);
 if(value&&typeof value==="object")return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,k==="data"?v:maskProject(v)]));
 if(typeof value!=="string")return value;
 return value.replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/gi,"[email]").replace(/\b(?:sk-|ghp_|github_pat_|AIza)[\w-]{10,}/gi,"[key]").replace(/(?:\+\d{1,3}[\s().-]*)?\b(?:\d[\s().-]*){8,14}\d\b/g,"[phone]")
}
function studioThemes(){
 return [["ink",tr("Night · mint","Gece · nane")],["paper",tr("Paper · blue","Kâğıt · mavi")],
   ["forest",tr("Forest · sage","Orman · adaçayı")],["ocean",tr("Ocean · cyan","Okyanus · turkuaz")],
   ["dusk",tr("Dusk · apricot","Alacakaranlık · kayısı")]]
}
function restoreProject(){
 if(maker.busy||!maker.previous)return;
 [maker.draft,maker.previous]=[maker.previous,maker.draft];
 maker.theme=maker.draft.theme||"ink";maker.page=0;maker.researchReceipt=[];maker.reviewIds=[];
 maker.designReceipt="";maker.files=[];maker.raw="";resetResearch(maker.draft.web||[],true);
 $("docTitle").value=maker.draft.title;$("docSource").value=maker.draft.sources.join("\n");
 refreshCount();showPanel(maker.tab);makeStatus(tr("Switched versions. Use the same button to switch back.","Sürüm değişti. Aynı düğmeyle geri dönebilirsin."))
}
function reviewOutput(){
 const tabs=["slides","web","report","brief"];
 return [maker.tab,maker.tab==="save"?maker.output:null,maker.intent,val("makeIntent")].find(x=>tabs.includes(x))||"brief"
}
// Output tabs share the initial draft until a review produces a distinct version.
// Store only changed drafts. Do not copy model settings or credentials.
const editionNames=()=>({slides:tr("Whole presentation","Tüm sunum"),web:tr("Whole website","Tüm site"),brief:tr("Brief","Özet"),report:tr("Report","Rapor")});
function editionDraft(format){
 return maker.editions&&Object.hasOwn(editionNames(),format)?
  maker.editions[format]?.draft||maker.editions.base:maker.draft
}
function rememberEdition(){
 if(!maker.editions||!maker.edition)return;
 maker.editions[maker.edition]={draft:maker.draft,previous:maker.previous,versions:maker.versions,script:val("reviewScript"),
  sources:maker.sources,page:maker.page,receipt:maker.designReceipt,research:maker.researchReceipt,reviewIds:maker.reviewIds}
}
function switchEdition(format){
 if(!maker.draft||!Object.hasOwn(editionNames(),format))return;
 maker.output=maker.intent=format;$("makeIntent").value=format;
 if(!maker.editions||maker.edition===format)return;
 rememberEdition();
 const saved=maker.editions[format];
 maker.edition=format;
 maker.draft=saved?.draft||JSON.parse(JSON.stringify(maker.editions.base));
 maker.previous=saved?.previous||null;maker.versions=saved?.versions||[];
 maker.page=saved?.page||0;maker.theme=maker.draft.theme||"ink";
 maker.sources=saved?.sources||maker.draft.web?.map(item=>({item,on:true}))||[];
 maker.designReceipt=saved?.receipt||"";maker.researchReceipt=saved?.research||[];maker.reviewIds=saved?.reviewIds||[];
 maker.scriptFor=maker.draft;maker.scope=null;maker.scopeLost=false;maker.slideOnly=false;
 $("reviewScript").value=saved?.script??maker.editions.script;
 $("docSource").value=val("reviewScript");$("docTitle").value=maker.draft.title;
 $("reviewResearch").checked=false;$("reviewPhotos").checked=false;$("reviewImageControls").hidden=true;
 maker.reviewImages?.clear();$("reviewLog").replaceChildren();renderVersions();paintSources();refreshCount()
}
function renderVersions(){
 const versions=$("versions");versions.replaceChildren();
 for(const v of maker.versions||[])controlButton(versions,"↶ "+v.name,()=>{maker.previous=JSON.parse(JSON.stringify(v.draft));restoreProject()},"outline")
}
function currentSlide(){
 return maker.draft&&maker.tab==="slides"?chapters(maker.draft)[maker.page]:null
}
function scopeText(){
 if(maker.slideOnly)return tr("Only slide ","Yalnız slayt ")+(maker.page+1);
 if(maker.scope)return tr("Only section ","Yalnız bölüm ")+(maker.draft.sections.indexOf(maker.scope)+1);
 return editionNames()[reviewOutput()]
}
function paintScope(){
 const slide=currentSlide(),d=maker.draft;
 $("scopeTools").hidden=!d;
 $("scopeSlide").hidden=!slide;
 $("scopeSlide").disabled=!!slide?.reference;
 $("scopeSlide").textContent=slide?.reference?tr("References · read only","Kaynaklar · salt okunur"):tr("This slide","Bu slayt")+" · "+(maker.page+1);
 $("scopeSlide").setAttribute("aria-pressed",String(!!maker.slideOnly));
 $("scopeWhole").textContent=editionNames()[reviewOutput()];
 $("scopeWhole").setAttribute("aria-pressed",String(!maker.scope&&!maker.slideOnly&&!maker.scopeLost));
 $("reviewTarget").disabled=!!maker.slideOnly;
 $("reviewLock").disabled=!!maker.scope||!!maker.slideOnly;
 $("scopeHint").textContent=maker.scopeLost?tr("Reselect section","Bölümü tekrar seç"):maker.slideOnly?
   (slide?.photoOnly?tr("Photo page. Enable image replacement below.","Görsel sayfası. Aşağıdan görsel değiştirmeyi aç."):
    slide?.split?tr("Linked pages keep their shared title and notes. Edit only these bullets.","Ortak başlık ve notlar korunur. Yalnız bu sayfanın maddeleri değişir."):
    tr("Other slides and the theme stay unchanged.","Diğer slaytlar ve tema korunur.")):
   tr("Full context · only this output changes","Tam bağlam · yalnız bu çıktı değişir");
 $("scopeBadge").textContent=maker.scopeLost?tr("Select scope","Kapsam seç"):maker.scope&&!maker.slideOnly?scopeText():""
}
// Several rendered pages can share one source section. Do not mutate their
// common notes, headings or sibling bullet ranges when editing one page.
function isolateSlide(d,next,slide){
 const copy=JSON.parse(JSON.stringify(d));
 if(slide.cover){copy.title=next.title;copy.summary=next.summary;return copy}
 if(slide.actions){
  copy.actions.splice(slide.offset,slide.points.length,...next.actions.slice(0,slide.points.length));
  return copy
 }
 const i=slide.origin-1,s=copy.sections[i],edited=next.sections[i];
 if(slide.photoOnly)s.photo=edited.photo;
 else if(slide.split){
  if(s.points.length&&edited.points.length){
   const points=edited.points.slice(0,slide.points.length);
   s.points.splice(slide.offset,points.length,...points)
  }
  if(slide.visual&&edited.visual&&["comparison","concept"].includes(slide.visual.kind)===["comparison","concept"].includes(edited.visual.kind))s.visual=edited.visual;
  if(slide.photo)s.photo=edited.photo
 }else{
  const fresh={...edited,refs:s.refs,webRefs:s.webRefs};
  if(fresh.photo&&fresh.visual){if(s.photo)fresh.visual=null;else fresh.photo=null}
  if(!["concept","comparison"].includes(fresh.visual?.kind))fresh.points=fresh.points.slice(0,4);
  copy.sections[i]=fresh
 }
 return copy
}

function resetReview(){
 maker.editions=null;maker.edition=null;maker.slideOnly=false;
 maker.versions=[];$("versions").replaceChildren();maker.saveForm=null;maker.scope=null;maker.scopeLost=false;
 $("editText").value="";$("reviewLog").replaceChildren();$("reviewOptions").open=false;
 $("reviewPhotos").checked=false;$("reviewImageControls").hidden=true;maker.reviewImages?.clear();
 $("reviewResearch").checked=false;$("reviewLock").checked=false;$("reviewTarget").value="0";maker.reviewFor=null
}
function refreshReview(){
 const d=maker.draft,target=$("reviewTarget");
 const selected=d&&d===maker.reviewFor&&maker.scope?String(d.sections.indexOf(maker.scope)+1):"0";
 if(maker.scope&&selected==="0"&&d===maker.reviewFor)maker.scopeLost=true;
 maker.scope=selected==="0"?null:maker.scope;
 target.replaceChildren(new Option(tr("Choose section…","Bölüm seç…"),"0"));
 d?.sections.forEach((s,i)=>target.add(new Option((i+1)+" · "+s.title,String(i+1))));
 target.value=selected;maker.reviewFor=d;
 if(maker.scopeLost&&d){target.add(new Option(tr("Reselect section","Bölümü tekrar seç"),"-1"));target.value="-1"}
 paintScope();
 $("reviewScope").hidden=!d;$("reviewUndo").hidden=!maker.previous;
 $("reviewUseNotes").hidden=!d||!d.sections.some(s=>s.notes);
 $("reviewContext").textContent=d?
   tr("The model reads every section, note and diagram with the full script below. Photos stay local. Only their descriptions and dimensions are included.",
      "Model tüm bölümleri, notları ve şemaları aşağıdaki tam metinle birlikte okur. Fotoğraflar cihazda kalır. Yalnız açıklamaları ve boyutları eklenir."):
   tr("Create a draft from Source using your message or automatic improvements.","İletinle ya da otomatik geliştirmeyle Kaynak metninden bir taslak oluştur.");
 if(globalThis.HexRemote&&d)set("reviewContext",tr("The host processes the full project. The model reads the script, notes and photo descriptions.","Sunucu tüm projeyi işler. Model metni, notları ve görsel açıklamalarını okur."));
 if(!d||maker.scriptFor!==d){
  $("reviewScript").value=d?.sources.join("\n")||"";
  maker.scriptFor=d
 }
 $("reviewScriptTools").hidden=!d;
 $("reviewHistory").hidden=!$("reviewLog").childElementCount;
 $("reviewScriptInfo").textContent=d?(val("reviewScript").length.toLocaleString()+tr(" script characters"," metin karakteri")):"";
 $("reviewUseSource").hidden=!val("docSource").trim()||val("docSource")===val("reviewScript")
}
function reviewLog(request,answer){
 const log=$("reviewLog");
 log.append(el("p",request,"reviewUser"),el("p",answer,"reviewReply"));
 while(log.childElementCount>16)log.firstElementChild.remove();
 $("reviewHistory").hidden=false;
 log.scrollTop=log.scrollHeight
}
function reviewEvidence(){
 const web=[];
 for(const item of maker.sources.filter(x=>x.on).map(x=>x.item))if(web.length<16&&!web.some(w=>w.url===item.url))web.push(item);
 return web
}
function previewReview(){
 if(!maker.draft)return;
 const dialog=document.createElement("dialog"),area=document.createElement("textarea"),close=document.createElement("button");
 dialog.style.cssText="padding:18px;width:min(760px,94vw)";
 dialog.textContent=tr("Current text and selected sources. Auto Enhance skips the edit message. Online research can add new sources.","Güncel metin ve seçili kaynaklar. Otomatik geliştir düzenleme mesajını atlar. Çevrimiçi araştırma yeni kaynaklar ekleyebilir.");
 area.id="reviewPayload";area.readOnly=true;area.style.cssText="display:block;width:100%;height:55vh;margin:12px 0";
 area.setAttribute("aria-label",tr("Review text","Düzenleme metni"));
 const fields={source:val("reviewScript"),guidance:val("instructions"),editRequest:val("editText").trim(),
  scope:scopeText(),targetSection:maker.slideOnly?currentSlide()?.origin||0:Number(val("reviewTarget")),project:selectedEvidence(maker.draft,reviewEvidence())};
 area.value=JSON.stringify(fields,(key,value)=>key==="data"?undefined:value,2);
 close.textContent=tr("Close","Kapat");close.onclick=()=>dialog.close();
 dialog.onclose=()=>dialog.remove();dialog.append(area,close);document.body.append(dialog);dialog.showModal()
}
async function runReview(auto){
 if(maker.busy||maker.researchBusy)return;
 const d=maker.draft,opts=providerArgs(),provider=modelKind();
 const request=auto?"":val("editText").trim(),label=auto?tr("Auto Enhance","Otomatik geliştir"):request;
 if(!auto&&!request){$("editText").focus();throw Error(tr("Describe the change first.","Önce istediğin değişikliği yaz."))}
 if(provider==="offline"||!opts.model){
  const node=provider==="offline"?$("makeProvider"):$("makeModel");
  node.scrollIntoView({block:"center"});node.focus();
  throw Error(tr("Choose a local or cloud text model under Provider.","Sağlayıcı bölümünden yerel veya bulut metin modeli seç."))
 }
 if(!d){
  if(!val("docSource").trim())throw Error(tr("Add your source text first.","Önce kaynak metni ekle."));
  const note=request||tr("Review all material and improve structure, clarity, explanations and useful diagrams.","Tüm içeriği incele, yapıyı, açıklamaları ve yararlı şemaları geliştir.");
  await generate(false,false,note);
  if(maker.draft){reviewLog(label,tr("Draft created.","Taslak oluşturuldu."));if(!auto)$("editText").value=""}
  return
 }
 const source=val("reviewScript");
 if(Array.from(source).length>90000&&source!==d.sources.join("\n"))throw Error(tr("Attach up to 90,000 script characters.","En fazla 90.000 karakterlik metin ekle."));
 if(!source.trim()){
  $("reviewOptions").open=true;$("reviewScript").focus();
  throw Error(tr("Attach or paste the full script, or explicitly use the speaker notes.","Tam metni ekle, yapıştır ya da konuşmacı notlarını kullan."))
 }
 const slide=maker.slideOnly?currentSlide():null;
 if(maker.slideOnly&&(!slide||slide.reference))throw Error(tr("Choose an editable slide.","Düzenlenebilir bir slayt seç."));
 const targetSection=slide?slide.origin||0:Number(val("reviewTarget")),output=reviewOutput(),remote=provider in remoteHosts;
 if(targetSection<0){$("reviewOptions").open=true;throw Error(tr("Reselect section","Bölümü tekrar seç"))}
 const scoped=!!slide||targetSection>0;
 if(slide?.photoOnly&&!$("reviewPhotos").checked){$("reviewOptions").open=true;throw Error(tr("Enable image replacement for the photo slide.","Fotoğraf slaytı için görsel değiştirmeyi aç."))}
 const illustrate=$("reviewPhotos").checked&&(!slide||slide.origin&&(!slide.split||slide.photo)),images=illustrate?maker.reviewImages.approve(1):{};
 if(!images)return;
 const research=$("reviewResearch").checked;
 const engines=researchOptions.filter(([id])=>$(id).checked&&!$(id).disabled).map(([,id])=>id);
 if(research&&!engines.length)throw Error(tr("Choose research sources under Source.","Kaynak sekmesinde araştırma kaynaklarını seç."));
 const web=reviewEvidence();
 const initial=web.length;
 const removed=d.sections.some(s=>s.webRefs?.some(i=>!web.some(w=>w.url===d.web?.[i-1]?.url)));
 if(research&&initial>=16)throw Error(tr("All 16 source slots are in use. Disable online research or remove unused research results first.","16 kaynak alanı dolu. Çevrimiçi araştırmayı kapat veya kullanılmayan araştırma sonuçlarını kaldır."));
 const destination=(globalThis.HexRemote?location.host:remote?remoteHosts[provider]:"127.0.0.1:"+opts.port)+" · "+opts.model;
 const info=[tr("Send the entire script and project to ","Tam metin ve çalışma şu modele gönderilsin mi? ")+destination,
   source.length.toLocaleString()+tr(" characters, "," karakter, ")+d.sections.length+tr(" sections including speaker notes, charts, image descriptions, project references and edit instructions."," bölüm, konuşmacı notları, şemalar, görsel açıklamaları, proje kaynakları ve düzenleme talimatları."),
   research?tr("Allow up to three text requests and four public queries with follow-up using ","İlk sonuçlara göre takip araması dahil en fazla üç metin isteği ve dört herkese açık sorgu için kaynaklar ")+engines.join(", "):
   globalThis.HexRemote?tr("The host receives project data including embedded photos. The model receives descriptions.","Sunucu gömülü fotoğraflar dahil proje verilerini alır. Modele açıklamalar gönderilir."):
   tr("One text request. Photo files stay on this device.","Bir metin isteği. Fotoğraf dosyaları cihazda kalır."),saveSourceComments()];
 info.push(initial+tr(" selected references"," seçili kaynak"));
 if(removed&&!scoped)info.push(tr("Deselected citations will be detached.","Seçimi kaldırılan atıflar ayrılacak."));
 info.push(scopeText()+" · "+output);
 if(scoped)info.push(tr("The script and sources are context only. Shared references stay unchanged.","Metin ve kaynaklar yalnız bağlam içindir. Ortak atıflar korunur."));
 if(!scoped&&source!==d.sources.join("\n"))info.push(tr("The new script replaces the project source. Unmatched citations will need review.","Yeni metin proje kaynağının yerini alır. Eşleşmeyen atıfları gözden geçir."));
 if(!confirm(info.join("\n\n")))return;
 const tab=maker.tab;
 const keep=scoped||$("reviewLock").checked;maker.cancelReview=false;
 lockMaker(true);makeStatus(tr("Reading the full script and project…","Tam metin ve çalışma birlikte inceleniyor…"));
 try{
  let gathering={items:[],errors:[],plan:{queries:[]}};
  if(research){
   const stopped=()=>maker.cancelReview||maker.draft!==d||!$("creator").open;
   gathering=await autoResearchPlan(opts,source,d.title,output,engines,d.lang,stopped,
     q=>makeStatus(tr("Researching · ","Araştırılıyor · ")+q),$("researchFollow").checked,request);
   if(stopped())return;
   for(const item of gathering.items)if(web.length<16&&!web.some(w=>w.url===item.url))web.push(item);
  }
  const args={...opts,finishDeck:true,allowFullScript:true,allowCloud:remote,refine:selectedEvidence(d,web),source,output,
     guidance:val("instructions"),editRequest:request,targetSection,lockTheme:keep,illustrate:!!illustrate,...images,
     slideScope:slide?(slide.cover?"cover":slide.actions?"actions":slide.photoOnly?"photo":slide.split?"bullets":"section"):"",
     pointOffset:slide?.offset||0,pointCount:slide?.points.length||0};
  const state=await studioJob(args,provider);
  if(!state||maker.draft!==d)return;
  if(!state.draft)throw Error(tr("No usable revision.","Kullanılabilir bir düzenleme gelmedi."));
  if(slide)state.draft=isolateSlide(d,state.draft,slide);
  else if(targetSection){
   const next=state.draft.sections[targetSection-1],old=d.sections[targetSection-1];
   const copy=JSON.parse(JSON.stringify(d));
   copy.sections[targetSection-1]={...next,refs:old.refs,webRefs:old.webRefs};
   state.draft=copy
  }
  if(scoped)state.draft=await api("draft",{draft:state.draft});
  const changed=state.draft.sections.flatMap((s,i)=>JSON.stringify(s)!==JSON.stringify(d.sections[i])?[i+1]:[]);
  const summary=[...["title","summary","theme","actions"].filter(k=>JSON.stringify(d[k])!==JSON.stringify(state.draft[k])),changed.length?tr("Sections ","Bölümler ")+changed.join(", "):""].filter(Boolean).join(" · ");
  if(!summary&&JSON.stringify(state.draft)===JSON.stringify(d)){
   showStudioResult(tr("No changes in this scope.","Bu kapsamda değişiklik yok."),[...gathering.errors,...(state.warnings||[])]);return
  }
  if(!confirm(tr("Apply these changes?","Bu değişiklikler uygulansın mı?")+"\n"+scopeText()+"\n"+summary+"\n"+(state.editMessage||"")))return;
  if(!maker.editions){maker.editions={base:JSON.parse(JSON.stringify(d)),script:source};maker.edition=output}
  maker.versions??=[];maker.versions.unshift({draft:JSON.parse(JSON.stringify(d)),name:d.title+" · "+new Date().toLocaleTimeString()});maker.versions.length=Math.min(5,maker.versions.length);
  renderVersions();
  maker.previous=d;maker.draft=state.draft;
  maker.reviewFor=maker.draft;maker.scope=maker.draft.sections[targetSection-1]||null;maker.theme=state.draft.theme||"ink";
  if(!slide&&!targetSection)maker.page=0;maker.files=[];maker.raw="";
  maker.reviewIds=scoped?[]:web.map((_,i)=>i+1).filter(id=>id>initial&&!state.draft.sections.some(s=>s.webRefs.includes(id)));
  maker.researchReceipt=[...gathering.plan.queries.map(t=>t.query),...(state.photoQueries||[])];
  if(research){maker.sources=web.map(item=>({item,on:true}));paintSources()}
  maker.intent=output;if(tab!=="save")maker.output=output;$("makeIntent").value=output;
  maker.designReceipt=updateDesignReceipt(state);
  if(scoped)maker.scriptFor=maker.draft;
  $("docTitle").value=state.draft.title;$("docSource").value=scoped?source:state.draft.sources.join("\n");
  $("reviewOptions").open=false;$("reviewResearch").checked=false;
  if(!auto)$("editText").value="";
  const answer=state.editMessage||tr("Review complete. Check the revised version.","İnceleme tamamlandı. Düzenlenen sürümü kontrol et.");
  reviewLog(scopeText()+" · "+label,[answer,summary].filter(Boolean).join(" · "));
  showPanel(tab==="source"?output:tab);
  const warnings=[...gathering.errors,...(state.warnings||[])];
  showStudioResult(answer,warnings);
 }finally{maker.ticket=null;lockMaker(false)}
}
function bindReview(){
 $("scopeWhole").onclick=()=>{maker.scope=null;maker.scopeLost=maker.slideOnly=false;refreshReview()};
 $("scopeSlide").onclick=()=>{maker.scope=null;maker.scopeLost=false;maker.slideOnly=true;refreshReview()};
 $("reviewTarget").onchange=()=>{maker.slideOnly=false;maker.scopeLost=false;maker.scope=maker.draft?.sections[Number(val("reviewTarget"))-1]||null;refreshReview()};
 $("scopeBadge").onclick=()=>$("reviewTarget").focus();
 hook("reviewPreview",previewReview);
 hook("reviewApply",()=>runReview(false));hook("reviewAuto",()=>runReview(true));
 hook("reviewUndo",restoreProject);
 $("editText").onkeydown=e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.isComposing){e.preventDefault();$("reviewApply").click()}};
 $("reviewOptions").ontoggle=()=>{if($("reviewOptions").open)refreshReview()};
 $("reviewScript").oninput=()=>{$("reviewScriptInfo").textContent=val("reviewScript").length.toLocaleString()+tr(" script characters"," metin karakteri")};
 const replace=text=>{$("reviewScript").value=text;refreshReview()};
 hook("reviewUseSource",()=>replace(val("docSource")));
 hook("reviewUseNotes",()=>replace(maker.draft.sections.map(s=>s.notes).filter(Boolean).join("\n")));
 hook("reviewFile",()=>$("reviewPicker").click());
 $("reviewPicker").onchange=protect(async()=>{
  const f=$("reviewPicker").files[0],d=maker.draft;$("reviewPicker").value="";
  if(!f)return;
  if(f.size>360000)throw Error(tr("Use a script of up to 90,000 characters.","En fazla 90.000 karakterlik metin seç."));
  const text=await f.text();if(d===maker.draft&&!maker.busy)replace(text)
 });
 $("reviewPhotos").onchange=()=>{
  const on=$("reviewPhotos").checked;
  if(on&&!maker.reviewImages)maker.reviewImages=imageSettings($("reviewImageControls"));
  if(!on)maker.reviewImages?.clear();
  $("reviewImageControls").hidden=!on
 };
 $("creator").addEventListener("close",()=>{maker.reviewImages?.clear();$("reviewPhotos").checked=false;$("reviewImageControls").hidden=true});
 refreshReview()
}
