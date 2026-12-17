// SPDX-License-Identifier: AGPL-3.0-only
"use strict";

// Read the data block emitted by documents::html as text only. Never load the
// page, parse it into a DOM, run its scripts or fetch its linked resources.
// The caller must pass the result to the local "draft" API before displaying it.
function parseSavedProject(text,translate=en=>en){
 const invalid=()=>Error(translate("Choose a Hex Helper project JSON or interactive HTML export.",
   "Bir Hex Helper proje JSON dosyası veya etkileşimli HTML çıktısı seç."));
 const parse=data=>{try{return JSON.parse(data)}catch{throw invalid()}};
 const file=text.trimStart();
 let draft;
 if(file.startsWith("{")){
  const project=parse(file);
  if(project.version!==1)throw Error(translate("Unknown draft version","Bilinmeyen taslak sürümü"));
  draft=project.draft
 }else{
  const marker='<script id="data" type="application/json">';
  const start=file.indexOf(marker);
  if(!/^<!doctype html>/i.test(file)||start<0||start!==file.lastIndexOf(marker))throw invalid();
  // The exporter escapes every literal '<' in JSON, including closing tags.
  const from=start+marker.length,end=file.indexOf("<",from);
  if(end<0||!file.startsWith("</script>",end))throw invalid();
  draft=parse(file.slice(from,end))
 }
 if(typeof draft?.title!=="string"||!Array.isArray(draft.sections)||
    !draft.sections.length||draft.sections.length>14)throw invalid();
 // HTML contains only cited passages (or none). Compact missing slots and
 // reindex each citation so it cannot silently point to a different passage.
 const original=draft.sources??[],sources=[],ids=new Map();
 if(!Array.isArray(original)||original.length>3200)throw invalid();
 original.forEach((value,i)=>{
  if(value===null)return;
  if(typeof value!=="string")throw invalid();
  if(value.trim())ids.set(i+1,sources.push(value))
 });
 draft.sources=sources;
 for(const section of draft.sections){
  if(typeof section?.title!=="string")throw invalid();
  const refs=section.refs??[];
  if(!Array.isArray(refs))throw invalid();
  section.refs=refs.filter(id=>ids.has(id)).map(id=>ids.get(id))
 }
 return draft
}
