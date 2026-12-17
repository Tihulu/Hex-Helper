// SPDX-License-Identifier: AGPL-3.0-only
"use strict";

// Rebuild an editable text outline from slide and notes XML. Never attach the
// parsed document to the page. Only resolve known part names inside the file.
async function importPowerPoint(file,lang="auto"){
 if(file.size>2100000)throw Error(tr("Choose a PPTX up to 2.1 MB.","En fazla 2,1 MB boyutunda bir PPTX seç."));
 const bytes=new Uint8Array(await file.arrayBuffer());
 let binary="";
 for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));
 const parts=await api("ppt-import",{data:btoa(binary)});
 const p="http://schemas.openxmlformats.org/presentationml/2006/main";
 const a="http://schemas.openxmlformats.org/drawingml/2006/main";
 const r="http://schemas.openxmlformats.org/officeDocument/2006/relationships";
 const rel="http://schemas.openxmlformats.org/package/2006/relationships";
 const invalid=()=>Error(tr("Invalid or unsupported PowerPoint content.","PowerPoint içeriği geçersiz veya desteklenmiyor."));
 const all=(node,ns,tag)=>Array.from(node.getElementsByTagNameNS(ns,tag));
 const xml=(path,root)=>{
  const raw=parts[path];
  if(typeof raw!=="string"||/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(raw))throw invalid();
  const doc=new DOMParser().parseFromString(raw,"application/xml");
  const element=doc.documentElement;
  if(element.localName!==root||element.namespaceURI!==(root==="Relationships"?rel:p)||doc.getElementsByTagName("parsererror").length)throw invalid();
  return element
 };
 const relations=path=>{
  const list=new Map();
  for(const entry of all(xml(path,"Relationships"),rel,"Relationship")){
   const id=entry.getAttribute("Id");
   if(!id||list.has(id))throw invalid();
   if(entry.getAttribute("TargetMode")==="External")continue;
   list.set(id,{type:entry.getAttribute("Type"),target:entry.getAttribute("Target")||""})
  }
  return list
 };
 const deck=xml("ppt/presentation.xml","presentation");
 const lists=all(deck,p,"sldIdLst");
 if(lists.length!==1)throw invalid();
 const order=all(lists[0],p,"sldId");
 if(!order.length||order.length>64)throw Error(tr("Choose 1–64 slides including the cover.","Kapak dahil 1–64 slayt seç."));
 const links=relations("ppt/_rels/presentation.xml.rels");
 const seen=new Set(),pages=[],actions=[];
 let photos=0;
 const text=doc=>{
  const out=[],boxes=all(doc,"*","txBody");
  if(boxes.length>1000)throw invalid();
  for(const box of boxes){
   if(box.namespaceURI!==p&&box.namespaceURI!==a)continue;
   if(!["sp","tc"].includes(box.parentElement.localName)||box.parentElement.closest("txBody"))throw invalid();
   const kind=all(box.parentElement,p,"ph")[0]?.getAttribute("type");
   if(["sldNum","dt","ftr","hdr","sldImg"].includes(kind))continue;
   const lines=all(box,a,"p").map(para=>{
    if(para.parentElement!==box)throw invalid();
    return all(para,a,"t").map(t=>{
     if(t.childElementCount)throw invalid();
     return t.textContent
    }).join("").trim()
   }).filter(Boolean);
   if(lines.length)out.push({kind,lines})
  }
  return out
 };
 for(const item of order){
  const link=links.get(item.getAttributeNS(r,"id"));
  const number=link?.target.match(/^(?:\/ppt\/)?slides\/slide([0-9]+)\.xml$/)?.[1];
  if(!number||link.type!==r+"/slide"||seen.has(number))throw invalid();
  seen.add(number);
  const name="slide"+number+".xml";
  const slide=xml("ppt/slides/"+name,"sld");
  const rels="ppt/slides/_rels/"+name+".rels";
  const refs=parts[rels]?relations(rels):new Map();
  let notes=[],hasNotes=false,meta=null;
  for(const target of refs.values()){
   if(target.type!==r+"/notesSlide")continue;
   const suffix=target.target.match(/^(?:\.\.\/|\/ppt\/)(notesSlides\/notesSlide[0-9]+\.xml)$/)?.[1];
   if(!suffix||hasNotes)throw invalid();
   hasNotes=true;
   const doc=xml("ppt/"+suffix,"notes");
   meta=/^Hex12-(\d+)-([01])-([01])$/.exec(all(doc,p,"cSld")[0]?.getAttribute("name"));
   notes=text(doc).flatMap(b=>b.lines)
  }
  const boxes=text(slide);
  const hex=boxes[0]?.lines.join(" ")==="HEX HELPER / JARVIS"&&/^\d+ \/ \d+$/.test(boxes[1]?.lines.join(" "));
  if(hex)boxes.splice(0,2);
  const index=Math.max(0,boxes.findIndex(b=>["title","ctrTitle"].includes(b.kind)));
  const heading=boxes.splice(index,1)[0]?.lines.join(" ");
  const lines=boxes.flatMap(b=>hex?[b.lines.join(" ")]:b.lines);
  const title=heading||tr("Slide ","Slayt ")+(pages.length+1);
  // Preserve oversized first paragraphs as content, not clipped headings.
  const long=Array.from(title).length>160;
  if(long)lines.unshift(title);
  const page={title:long?tr("Slide ","Slayt ")+(pages.length+1):title,lines,notes,hex};
  // This exporter's own JPEGs are already bounded and checked in Rust.
  if(hex&&pages.length&&photos<5){
   for(const pic of all(slide,p,"pic")){
    const id=all(pic,a,"blip")[0]?.getAttributeNS(r,"embed");
    const target=refs.get(id);
    const image=parts["ppt/media/photo"+number+".jpg"];
    if(!image||target?.type!==r+"/image"||target.target!=="../media/photo"+number+".jpg")continue;
    const alt=all(pic,p,"cNvPr")[0]?.getAttribute("descr")||"";
    const jpeg=new Blob([Uint8Array.from(atob(image.data),c=>c.charCodeAt(0))],{type:"image/jpeg"});
    const clean=await decodeStudioPhoto(jpeg);
    // Cross-check the printed caption against the unabridged credit in notes.
    const url=notes.find(line=>/^https:\/\/(?:commons\.wikimedia\.org\/wiki\/File:|openverse\.org\/image\/|images\.nasa\.gov\/details\/)/.test(line))||"";
    const printed=lines.filter(line=>!/^\[(W?\d+)\]/.test(line)).at(-1);
    const credit=notes.find(line=>line.startsWith("AI-generated illustration")||line.startsWith("NASA Image and Video Library · ")||
      line.endsWith("· Wikimedia Commons")||line.endsWith("· Openverse")||(line!==alt&&line===printed))||"";
    page.photo={...clean,alt,credit,url};
    photos++;
    break
   }
  }
  if(hex){
   const color=all(slide,p,"bg")[0]?.getElementsByTagNameNS(a,"srgbClr")[0]?.getAttribute("val");
   page.theme=({"101B26":"ink","F8F5EC":"paper","EEF3E7":"forest","241A32":"dusk","06293E":"ocean"})[color]
  }
  if(hex&&meta){
   if(meta[1]==="99"){actions.push(...notes);continue}
   page.originalBody=meta[3]==="1"?notes[Number(meta[2])]:"";
   page.notes=meta[2]==="1"?notes.slice(0,1):[];
   if(pages.length&&meta[1]==="0")continue;
   const earlier=pages.find(x=>x.origin===meta[1]);
   if(earlier){if(page.photo)earlier.photo=page.photo;else earlier.lines.push(...lines);continue}
   page.origin=meta[1]
  }
  pages.push(page)
 }
 if(pages.length>15)throw Error(tr("Choose up to 14 content sections.","En fazla 14 içerik bölümü seç."));
 const cover=pages[0];
 const sections=(pages.length>1?pages.slice(1):pages).map(({title,lines,notes,photo,hex,originalBody})=>{
  const body=originalBody||lines.join("\n")||notes.join("\n")||title;
  // Hex Helper renders point numbers as separate shapes. Keep all diagram
  // labels in the body while recovering the actual slide bullets for preview.
  const bullets=[];
  if(hex)for(let i=0;i<8&&lines[i]==="0"+(1+i/2)&&lines[i+1];i+=2)bullets.push(lines[i+1]);
  const items=bullets.length?bullets:lines;
  const points=items.length<=6&&items.every(s=>Array.from(s).length<=450)?items:[];
  return {title,body,points,notes:notes.join("\n"),photo}
 });
 const summary=cover.originalBody||[...cover.lines,...cover.notes.filter(line=>!cover.lines.includes(line))].join("\n")||cover.title;
 // The slide text and notes are draft content, never transcript evidence.
 return {title:cover.title,summary,sections,lang,theme:cover.theme,sources:[],web:[],actions}
}
