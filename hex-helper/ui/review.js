// SPDX-License-Identifier: AGPL-3.0-only
// Changes are requested explicitly. Conversation history stays in the window.
// Each turn sees the resulting document, not earlier chat messages or API keys.
"use strict";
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
 return [maker.tab,maker.intent,val("makeIntent")].find(x=>tabs.includes(x))||"brief"
}
function resetReview(){
 $("editText").value="";$("reviewLog").replaceChildren();$("reviewOptions").open=false;
 $("reviewPhotos").checked=false;$("reviewImageControls").hidden=true;maker.reviewImages?.clear();
 $("reviewResearch").checked=false;$("reviewLock").checked=false;$("reviewTarget").value="0";maker.reviewFor=null
}
function refreshReview(){
 const d=maker.draft,target=$("reviewTarget");
 const selected=d&&d===maker.reviewFor?target.value:"0";
 target.replaceChildren(new Option(tr("Whole project","Tüm çalışma"),"0"));
 d?.sections.forEach((s,i)=>target.add(new Option((i+1)+" · "+s.title,String(i+1))));
 target.value=selected;maker.reviewFor=d;
 $("reviewScope").hidden=!d;$("reviewUndo").hidden=!maker.previous;
 $("reviewUseNotes").hidden=!d||!d.sections.some(s=>s.notes);
 $("reviewContext").textContent=d?
   tr("The model reads every section, note and diagram with the full script below. Photos stay local. Only their descriptions and dimensions are included.",
      "Model tüm bölümleri, notları ve şemaları aşağıdaki tam metinle birlikte okur. Fotoğraflar cihazda kalır. Yalnız açıklamaları ve boyutları eklenir."):
   tr("Create a draft from Source using your message or automatic improvements.","İletinle ya da otomatik geliştirmeyle Kaynak metninden bir taslak oluştur.");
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
 const targetSection=Number(val("reviewTarget")),output=reviewOutput(),remote=provider in remoteHosts;
 const illustrate=$("reviewPhotos").checked,images=illustrate?maker.reviewImages.approve(1):{};
 if(!images)return;
 const research=$("reviewResearch").checked;
 const engines=researchOptions.filter(([id])=>$(id).checked&&!$(id).disabled).map(([,id])=>id);
 if(research&&!engines.length)throw Error(tr("Choose research sources under Source.","Kaynak sekmesinde araştırma kaynaklarını seç."));
 const web=[...(d.web||[])];
 for(const item of maker.sources.filter(x=>x.on).map(x=>x.item))if(web.length<16&&!web.some(w=>w.url===item.url))web.push(item);
 const initial=web.length;
 if(research&&initial>=16)throw Error(tr("All 16 source slots are in use. Disable online research or remove unused research results first.","16 kaynak alanı dolu. Çevrimiçi araştırmayı kapat veya kullanılmayan araştırma sonuçlarını kaldır."));
 const destination=(remote?remoteHosts[provider]:"127.0.0.1:"+opts.port)+" · "+opts.model;
 const info=[tr("Send the entire script and project to ","Tam metin ve çalışma şu modele gönderilsin mi? ")+destination,
   source.length.toLocaleString()+tr(" characters, "," karakter, ")+d.sections.length+tr(" sections including speaker notes, charts, image descriptions, project references and edit instructions."," bölüm, konuşmacı notları, şemalar, görsel açıklamaları, proje kaynakları ve düzenleme talimatları."),
   research?tr("Allow up to three text requests and four public queries with follow-up using ","İlk sonuçlara göre takip araması dahil en fazla üç metin isteği ve dört herkese açık sorgu için kaynaklar ")+engines.join(", "):
   tr("One text request. Photo files stay on this device.","Bir metin isteği. Fotoğraf dosyaları cihazda kalır."),saveSourceComments()];
 info.push(targetSection?tr("Edit only section ","Yalnız bu bölümü değiştir ")+targetSection:tr("Edit the whole project","Tüm çalışmayı düzenle"));
 if(source!==d.sources.join("\n"))info.push(tr("The new script replaces the project source. Unmatched citations will need review.","Yeni metin proje kaynağının yerini alır. Eşleşmeyen atıfları gözden geçir."));
 if(!confirm(info.join("\n\n")))return;
 const tab=maker.tab;
 const keep=$("reviewLock").checked;maker.cancelReview=false;
 lockMaker(true);makeStatus(tr("Reading the full script and project…","Tam metin ve çalışma birlikte inceleniyor…"));
 try{
  let gathering={items:[],errors:[],plan:{queries:[]}};
  if(research){
   const stopped=()=>maker.cancelReview||maker.draft!==d||!$("creator").open;
   gathering=await autoResearchPlan(opts,source,d.title,output,engines,d.lang,stopped,
     q=>makeStatus(tr("Researching · ","Araştırılıyor · ")+q),true,request);
   if(stopped())return;
   for(const item of gathering.items)if(web.length<16&&!web.some(w=>w.url===item.url))web.push(item);
  }
  const args={...opts,finishDeck:true,allowFullScript:true,allowCloud:remote,refine:{...d,web},source,output,
     guidance:val("instructions"),editRequest:request,targetSection,lockTheme:keep,illustrate,...images};
  const state=await studioJob(args,provider);
  if(!state||maker.draft!==d)return;
  if(!state.draft)throw Error(tr("No usable revision.","Kullanılabilir bir düzenleme gelmedi."));
  maker.previous=d;maker.draft=state.draft;maker.theme=state.draft.theme||"ink";
  maker.page=0;maker.files=[];maker.raw="";
  maker.reviewIds=web.map((_,i)=>i+1).filter(id=>id>initial&&!state.draft.sections.some(s=>s.webRefs.includes(id)));
  maker.researchReceipt=[...gathering.plan.queries.map(t=>t.query),...(state.photoQueries||[])];
  if(research){maker.sources=web.map(item=>({item,on:true}));paintSources()}
  maker.intent=maker.output=output;$("makeIntent").value=output;
  maker.designReceipt=updateDesignReceipt(state);
  $("docTitle").value=state.draft.title;$("docSource").value=state.draft.sources.join("\n");
  $("reviewOptions").open=false;$("reviewResearch").checked=false;
  if(!auto)$("editText").value="";
  const answer=state.editMessage||tr("Review complete. Check the revised version.","İnceleme tamamlandı. Düzenlenen sürümü kontrol et.");
  reviewLog(label,answer);
  showPanel(tab==="source"?output:tab);
  const warnings=[...gathering.errors,...(state.warnings||[])];
  makeStatus([answer,...warnings].join(" · "),!!warnings.length);
 }finally{maker.ticket=null;lockMaker(false)}
}
function bindReview(){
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
