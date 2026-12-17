// SPDX-License-Identifier: AGPL-3.0-only
// Only the app supplies markup and event handlers. Model text is always inert.
function studioVisual(v,lang="en",interactive=true){
 if(!v||!Array.isArray(v.items)||v.items.length<2||v.items.length>6||!["bar","line","process","concept","comparison"].includes(v.kind))return null;
 const rows=v.items,process=v.kind==="process",line=v.kind==="line";
 const t=(en,tr)=>lang==="tr"?tr:en;
 const e=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n};
 const button=(text,cls)=>{const b=e("button",text,cls);b.type="button";return b};
 const svg=(tag,attrs)=>{const n=document.createElementNS("http://www.w3.org/2000/svg",tag);for(const [k,val] of Object.entries(attrs))n.setAttribute(k,String(val));return n};
 const fig=e("figure",null,"studioVisual"+(interactive?"":" visualStatic"));
 fig.append(e("h3",v.title));
 if(v.illustrative)fig.append(e("span",t("Illustrative example","Temsili örnek"),"visualNote"));
 const chart=e("div",null,"visualChart"), info=e("div",null,"visualDetail"),controls=e("div",null,"visualControls");
 // Unordered ideas and qualitative contrasts have no numerical scale.
 // The printed document and the slide editor must also expose unselected items.
 if(v.kind==="concept"||v.kind==="comparison"){
  const all=e("div",null,"visualInventory");
  for(const row of rows){
   const item=e("div",null,"inventoryItem");
   item.append(e("strong",row.label));
   if(row.detail)item.append(e("span",row.detail));
   all.append(item)
  }
  info.setAttribute("aria-live","polite");
  info.setAttribute("aria-atomic","true");
  if(v.kind==="concept"){
   // Both wings have equal-height rows. The SVG lives between them so even
   // long, translated labels stay in the document flow and outside the paths.
   const layers=Math.ceil(rows.length/2),branches=[],nodes=[];
   chart.classList.add("visualConcept");
   const hub=e("div",null,"conceptHub");
   const paths=svg("svg",{viewBox:"0 0 200 200",preserveAspectRatio:"none","aria-hidden":"true"});
   hub.style.gridRow="1 / span "+(layers*2);
   const core=e("span",null,"conceptCore");core.setAttribute("aria-hidden","true");
   hub.append(paths,core);chart.append(hub);
   const choose=i=>{
    nodes.forEach((node,j)=>{
     if(interactive)node.setAttribute("aria-pressed",String(i===j));
     branches[j].classList.toggle("chosen",i===j)
    });
    core.textContent=String.fromCharCode(65+i);
    info.replaceChildren(e("strong",rows[i].label));
    if(rows[i].detail)info.append(e("span",rows[i].detail,"visualExplanation"))
   };
   rows.forEach((row,i)=>{
    const right=i%2,layer=Math.floor(i/2),end=right?200:0;
    const rowStart=layer*2+1+(right&&rows.length%2?1:0);
    const h=rowStart*100/layers;
    const branch=svg("path",{d:"M100 100 C"+(right?160:40)+" 100 "+(right?140:60)+" "+h+" "+end+" "+h,"vector-effect":"non-scaling-stroke"});
    paths.append(branch);branches.push(branch);
    const node=interactive?button(null,"conceptNode"):e("div",null,"conceptNode");
    node.style.gridColumn=right?"3":"1";node.style.gridRow=rowStart+" / span 2";
    node.append(e("span",String.fromCharCode(65+i),"conceptLetter"),e("strong",row.label));
    if(interactive){
     node.onclick=()=>choose(i);
     node.onkeydown=event=>{
      const step={ArrowLeft:-1,ArrowRight:1,ArrowUp:-2,ArrowDown:2}[event.key];
      if(!step||event.altKey||event.metaKey||event.ctrlKey)return;
      event.preventDefault();event.stopPropagation();
      const next=(i+step+nodes.length)%nodes.length;choose(next);nodes[next].focus()
     }
    }
    nodes.push(node);chart.append(node)
   });
   fig.append(chart);
   if(interactive){fig.append(info);choose(0)}
  }else if(interactive){
   chart.classList.add("visualComparison");
   const choices=e("div",null,"compareChoices"),pair=e("div",null,"comparePair");
   choices.setAttribute("role","group");
   choices.setAttribute("aria-label",t("Choose a comparison","Karşılaştırılacak öğeyi seç"));
   pair.setAttribute("aria-live","polite");pair.setAttribute("aria-atomic","true");
   const swap=button("⇄","compareSwap");
   swap.setAttribute("aria-label",t("Swap sides","Yer değiştir"));
   swap.title=swap.getAttribute("aria-label");
   let left=0,right=1;
   const card=(letter,row)=>{
    const section=e("div",null,"compareCard");
    section.append(e("span",letter,"compareLetter"),e("strong",row.label));
    if(row.detail)section.append(e("span",row.detail,"compareDetail"));
    return section
   };
   const update=()=>{
    pair.replaceChildren(card("A",rows[left]),card("B",rows[right]));
    options.forEach((option,i)=>{
     option.setAttribute("aria-pressed",String(i===left||i===right));
     option.firstChild.textContent=i===left?"A":i===right?"B":"+"
    })
   };
   const exchange=()=>{[left,right]=[right,left];update()};
   swap.onclick=exchange;
   const options=rows.map((row,i)=>{
    const option=button(null,"compareOption");
    option.append(e("b"),e("span",row.label));
    option.onclick=()=>{
     if(i===left||i===right){exchange();return}
     right=i;update()
    };
    return option
   });
   const toolbar=e("div",null,"compareToolbar");
   toolbar.append(e("span",rows.length>2?t("Choose B or swap sides to change A.","B’yi seç. A’yı değiştirmek için yer değiştir."):t("Side by side","Yan yana")),swap);
   chart.append(toolbar);
   if(rows.length>2){choices.append(...options);chart.append(choices)}
   chart.append(pair);fig.append(chart);update()
  }
  if(interactive)all.classList.add("visualPrintOnly");
  else if(v.kind==="concept")all.classList.add("conceptInventory");
  fig.append(all);
  if(v.caption)fig.append(e("figcaption",v.caption));
  return fig
 }
 const slider=e("input");slider.type="range";slider.min=0;slider.max=rows.length-1;slider.value=0;
 slider.setAttribute("aria-label",process?t("Explore steps","Adımları incele"):t("Select data point","Veri noktası seç"));
 const play=button(t("Play","Oynat"),"visualPlay");
 const status=e("span",null,"visualStatus");info.setAttribute("aria-live","polite");
 const selection=rows.map((row,i)=>{
  const item=interactive?button(null,"visualItem"):e("div",null,"visualItem");
  if(interactive)item.onclick=()=>{stop();select(i)};
  return item
 });
 let active=0,baseline=0,timer=null,draw,measure=String;
 const stop=()=>{clearInterval(timer);timer=null;play.textContent=t("Play","Oynat")};
 const select=index=>{
  active=index;slider.value=active;status.textContent=(active+1)+" / "+rows.length;
  const row=rows[index];
  selection.forEach((item,i)=>{
   item.classList.toggle("active",interactive&&i===index);
   if(interactive)item.setAttribute("aria-pressed",String(i===index))
  });
  const title=process?row.label:row.label+" · "+measure(row.value);
  slider.setAttribute("aria-valuetext",title);
  info.replaceChildren(e("strong",title));
  if(draw)draw();
  if(row.detail)info.append(e("span",row.detail,"visualExplanation"))
 };
 if(process){
  chart.classList.add("visualProcess");
  selection.forEach((item,i)=>{
   item.classList.add("visualStep");
   item.append(e("span",String(i+1),"visualIndex"),e("strong",rows[i].label));
   if(rows[i].detail)item.append(e("span",rows[i].detail,"visualPrintDetail"));
   chart.append(item)
  });
  draw=()=>selection.forEach((item,i)=>item.classList.toggle("past",i<active));
 }else{
  const locale=["de","fr","tr","es"].includes(lang)?lang:"en";
  const values=rows.map(row=>row.value);
  if(!values.every(Number.isFinite))return null;
  const display=(n,precision=7)=>{
   if(!n)return "0";
   const notation=Math.abs(n)>=1e8||Math.abs(n)<.0001?"scientific":"standard";
   return n.toLocaleString(locale,{notation,maximumSignificantDigits:precision})
  };
  const measureValue=n=>display(n)+(v.unit?" "+v.unit:"");
  // Select an observation as a shared reference. The data are never interpolated.
  const compare=e("div",null,"visualCompare"),base=e("select"),selector=e("label",t("Compare with","Karşılaştır"));
  rows.forEach((row,i)=>{const option=e("option",row.label);option.value=i;base.append(option)});
  base.onchange=()=>{stop();baseline=Number(base.value);select(active)};
  selector.append(base);compare.append(selector);
  const delta=button(t("Show differences","Farkları göster"),"visualDelta");
  let differences=false;
  delta.setAttribute("aria-pressed","false");
  delta.onclick=()=>{
   stop();differences=!differences;delta.setAttribute("aria-pressed",String(differences));
   delta.textContent=differences?t("Show values","Değerleri göster"):t("Show differences","Farkları göster");
   select(active)
  };
  compare.append(delta);
  if(interactive)fig.append(compare);
  const shape=e("div",null,"visualPlot"),legend=e("div",null,line?"visualValues":"visualBars");
  const totals=[],marks=[];
  let path,axis,high,low;
  if(line){
   const plot=svg("svg",{viewBox:"0 0 500 170",preserveAspectRatio:"none","aria-hidden":"true"});
   path=svg("polyline",{class:"visualLine","vector-effect":"non-scaling-stroke"});
   axis=svg("line",{class:"visualAxis",x1:0,x2:500,"vector-effect":"non-scaling-stroke"});
   plot.append(axis,path);
   high=e("span",null,"visualAxisHigh");low=e("span",null,"visualAxisLow");
   const ticks=e("div",null,"visualTicks");ticks.append(high,low);
   const inner=e("div",null,"visualInner");inner.append(plot);
   rows.forEach((row,i)=>{
    const dot=e("span",i+1,"visualDot");
    dot.style.left=(100*i/(rows.length-1))+"%";dot.setAttribute("aria-hidden","true");
    if(interactive)dot.onclick=()=>{stop();select(i)};
    marks.push(dot);inner.append(dot)
   });
   shape.append(ticks,inner);chart.append(shape)
  }
  selection.forEach((item,i)=>{
   const label=e("span",rows[i].label,"visualLabel"),value=e("strong",null,"visualAmount");
   totals.push(value);
   if(line)item.append(e("span",i+1,"visualIndex"));
   item.append(label,value);
   if(!line){
    const track=e("span",null,"visualTrack"),bar=e("span",null,"visualMark");
    marks.push(bar);track.append(bar,e("span",null,"visualZero"));item.append(track)
   }
   legend.append(item)
  });
  chart.append(legend);
  draw=()=>{
   const ref=values[baseline],data=values.map(n=>differences?n-ref:n);
   const min=Math.min(0,...data),max=Math.max(0,...data),span=max-min||1;
   const percent=n=>100*((n-min)/span);
   const zero=percent(0);
   if(line){
    high.textContent=display(max);low.textContent=min===max?"":display(min);
    axis.setAttribute("y1",170*(1-zero/100));axis.setAttribute("y2",170*(1-zero/100));
    path.setAttribute("points",data.map((n,i)=>[500*i/(rows.length-1),170*(1-percent(n)/100)].join(",")).join(" "))
   }
   marks.forEach((mark,i)=>{
    totals[i].textContent=(differences&&data[i]>0?"+":"")+measureValue(data[i]);
    const pos=percent(data[i]);
    if(line){
     mark.style.bottom=pos+"%";mark.classList.toggle("active",interactive&&i===active);
     mark.classList.toggle("reference",interactive&&i===baseline);
     mark.title=rows[i].label+" · "+totals[i].textContent
    }else{
     mark.style.left=Math.min(zero,pos)+"%";mark.style.width=Math.abs(pos-zero)+"%";
     mark.nextElementSibling.style.left=zero+"%"
    }
   });
   const change=values[active]-ref,ratio=100*(change/ref);
   const signed=(n,precision)=>(n>0?"+":"")+display(n,precision);
   const relative=ref>0&&Number.isFinite(ratio)?" ("+signed(ratio,4)+"%)":"";
   const comparison=active===baseline?t("Reference value","Referans değeri"):
     signed(change)+(v.unit?" "+v.unit:"")+relative+" · "+t("compared with ","karşılaştırma ")+rows[baseline].label;
   info.append(e("span",comparison,"visualChange"))
  };
  // "measure" is shared with the accessible range control.
  measure=measureValue
 }
 fig.append(chart);
 if(interactive){
  slider.oninput=()=>{stop();select(Number(slider.value))};
  play.onclick=()=>{
   if(timer!==null){stop();return}
   if(active===rows.length-1)select(0);
   play.textContent=t("Pause","Duraklat");
   timer=setInterval(()=>{
    if(!fig.isConnected||!fig.getClientRects().length||document.hidden){stop();return}
    select(active+1);if(active===rows.length-1)stop()
   },process?3200:1900)
  };
  controls.append(play,slider,status);fig.append(controls,info)
 }
 if(v.caption)fig.append(e("figcaption",v.caption));
 select(interactive&&!process?1:0);return fig
}
