// SPDX-License-Identifier: AGPL-3.0-only
// Only the app supplies markup and event handlers. Model text is always inert.
function studioVisual(v,lang="en",interactive=true){
 if(!v||!Array.isArray(v.items)||v.items.length<2||!["bar","line","process"].includes(v.kind))return null;
 const rows=v.items,process=v.kind==="process",line=v.kind==="line";
 const t=(en,tr)=>lang==="tr"?tr:en;
 const e=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n};
 const button=(text,cls)=>{const b=e("button",text,cls);b.type="button";return b};
 const svg=(tag,attrs)=>{const n=document.createElementNS("http://www.w3.org/2000/svg",tag);for(const [k,val] of Object.entries(attrs))n.setAttribute(k,String(val));return n};
 const fig=e("figure",null,"studioVisual"+(interactive?"":" visualStatic"));
 fig.append(e("h3",v.title));
 if(v.illustrative)fig.append(e("span",t("Illustrative example","Temsili örnek"),"visualNote"));
 const chart=e("div",null,"visualChart"), info=e("div",null,"visualDetail"),controls=e("div",null,"visualControls");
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
