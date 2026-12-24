// SPDX-License-Identifier: AGPL-3.0-only
// Camera and captions remain on the authenticated desktop origin. A virtual
// camera is opt-in; no microphone audio is sent to the video output.
let meetingDesk=null;
const meetingLocales=()=>[["auto",tr("Auto-detect","Otomatik algıla")],...langs];
function meetingCheck(parent,label,value=false){
 const wrap=el("label",null,"batchCheck"),input=el("input");input.type="checkbox";input.checked=value;
 wrap.append(input,el("span",label));parent.append(wrap);return input
}
function meetingLines(ctx,text,maxWidth,limit){
 const lines=[];let line="";
 for(const word of String(text).trim().split(/\s+/)){
  if(!word)continue;
  const next=line?line+" "+word:word;
  if(line&&ctx.measureText(next).width>maxWidth){lines.push(line);line=word}else line=next;
  // Long URLs, model names and CJK text have no useful word boundaries.
  if(ctx.measureText(line).width>maxWidth){
   let part="";for(const ch of Array.from(line)){if(part&&ctx.measureText(part+ch).width>maxWidth){lines.push(part);part=ch}else part+=ch}line=part
  }
 }
 if(line)lines.push(line);
 return lines.slice(-limit)
}
function meetingCaption(cues,side,mode,now){
 const own=cues.filter(c=>c.side===side);
 const latest=own.at(-1);
 if(!latest||now-latest.end>15000)return "";
 const complete=own.filter(c=>c.translated&&now-c.end<=18000).at(-1);
 if(mode==="original"||latest.target==="none")return latest.text;
 if(mode==="both"){
  const translation=complete?.translated;
  return translation?(translation===complete.text?complete.text:complete.text+"\n"+translation):latest.text
 }
 // Do not turn a delayed target-only subtitle back into the original language.
 return complete?.translated||""
}
async function openMeeting(){
 if(meetingDesk)return;
 const root=dialog(tr("Meeting captions","Toplantı altyazıları")),wrap=el("div",null,"meetingDesk");root.append(wrap);
 const hardware=await api("meeting-devices");
 if(!$("modal").open||!root.contains(wrap))return;
 const initial=hardware.audio||{};
 const title=el("div",null,"meetingTitle");
 title.append(el("h2",tr("Live meeting","Canlı toplantı")),el("small",tr("No playback delay · no saved recording","Oynatma gecikmesi yok · kayıt tutulmaz")));wrap.append(title);
 const settings=el("fieldset",null,"meetingSettings");wrap.append(settings);
 const deviceOptions=items=>(items||[]).map(d=>[d.id,d.name]);
 const microphone=field(settings,tr("Your microphone","Mikrofonun"),val("device")||initial.default,deviceOptions(initial.devices));
 const monitor=field(settings,tr("Other participants · audio output","Karşı taraf · ses çıkışı"),val("monitor")||initial.monitor,deviceOptions(initial.monitors));
 if(!microphone.value&&initial.devices?.length)microphone.value=initial.devices[0].id;
 if(!monitor.value&&initial.monitors?.length)monitor.value=initial.monitors[0].id;
 const outgoing=field(settings,tr("Your spoken language","Senin konuşma dilin"),"auto",meetingLocales());
 const incoming=field(settings,tr("Their spoken language","Karşı tarafın konuşma dili"),"auto",meetingLocales());
 const targets=[["none",tr("Original only","Yalnız orijinal")],...langs];
 const outTarget=field(settings,tr("Send captions in","Gönderilen altyazı dili"),"en",targets);
 const inTarget=field(settings,tr("Read their captions in","Karşı tarafı okumak istediğin dil"),language,targets);
 const engine=field(settings,tr("Translation model","Çeviri modeli"),"offline",[...engines,["local",tr("Local chat model","Yerel sohbet modeli")]]);
 const timing=field(settings,tr("Caption timing","Altyazı zamanlaması"),"auto",[
  ["auto",tr("Automatic · balanced","Otomatik · dengeli")],
  ["fast",tr("Fast · short chunks","Hızlı · kısa parçalar")],
  ["sentence",tr("Wait for sentence pause","Cümle arası duraklamayı bekle")]]);
 const hint=el("p",tr("Uses the speech model and compute mode selected in Session / AI Market. Use headphones to keep your voice and other participants separate. The monitor hears every app on the selected output.","Oturum / AI Market'te seçilen konuşma modeli ve işlemci kullanılır. Sesleri ayrı tutmak için kulaklık kullan. Monitör seçilen çıkıştaki tüm uygulamaları duyar."),"fineprint");wrap.append(hint);
 const layout=el("div",null,"meetingGrid");wrap.append(layout);
 const left=el("section",null,"meetingCard"),right=el("section",null,"meetingCard");layout.append(left,right);
 left.append(el("h3",tr("Outgoing virtual camera","Gönderilen sanal kamera")));
 const canvas=el("canvas",null,"meetingCanvas");canvas.width=1280;canvas.height=720;left.append(canvas);
 const video=el("video");video.muted=true;video.playsInline=true;video.autoplay=true;video.hidden=true;left.append(video);
 const cameraPick=field(left,tr("Physical camera","Fiziksel kamera"),"",[["",tr("Default camera","Varsayılan kamera")]]);
 async function cameraChoices(){
  if(!navigator.mediaDevices?.enumerateDevices)return;
  try{
   const cameras=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==="videoinput");
   const selected=cameraPick.value;cameraPick.replaceChildren(new Option(tr("Default camera","Varsayılan kamera"),""));
   cameras.forEach((d,i)=>{if(d.deviceId)cameraPick.add(new Option(d.label||tr("Camera ","Kamera ")+(i+1),d.deviceId))});
   if(cameras.some(d=>d.deviceId===selected))cameraPick.value=selected
  }catch{}
 }
 cameraChoices();
 const cameraControls=el("div",null,"meetingActions");left.append(cameraControls);
 const styleGrid=el("div",null,"meetingStyleGrid");left.append(styleGrid);
 const appearance=field(styleGrid,tr("Subtitle layout","Altyazı düzeni"),"auto",[["auto","Auto"],["easy",tr("Easy Read","Easy Read")],["box","Box"]]);
 const outgoingMode=field(styleGrid,tr("Camera text","Kamera yazısı"),"translated",[["translated",tr("Target only","Yalnız hedef")],["original",tr("Original only","Yalnız orijinal")],["both",tr("Original + target","Orijinal + hedef")]]);
 const mirrorText=meetingCheck(styleGrid,tr("Mirror subtitle text","Altyazıyı aynala"));
 const mirrorVideo=meetingCheck(styleGrid,tr("Mirror camera","Kamerayı aynala"));
 let meetStyle=HexAppearance.normalize(captionStyle),styleOpen=false;
 const stylePanel=el("div");stylePanel.hidden=true;left.append(stylePanel);
 button(cameraControls,tr("Caption style","Altyazı stili"),()=>{
  styleOpen=!styleOpen;stylePanel.hidden=!styleOpen;
  if(styleOpen)HexAppearance.editor(stylePanel,meetStyle,tr,s=>meetStyle=s,{position:true})
 });
 const output=field(left,tr("Linux virtual camera device","Linux sanal kamera aygıtı"),hardware.cameras?.[0]?.id||"",[["",tr("Choose a device","Aygıt seç")],...deviceOptions(hardware.cameras)]);
 const outputHint=el("small",hardware.cameras?.length?
  tr("Choose this same camera in Zoom, Teams, Meet or Discord after starting output.","Çıkışı açtıktan sonra Zoom, Teams, Meet veya Discord'da aynı kamerayı seç."):
  tr("No v4l2loopback device found. Use the clean preview as an OBS Window Capture source, then start OBS Virtual Camera.","v4l2loopback aygıtı bulunamadı. Temiz önizlemeyi OBS Window Capture kaynağı yap ve OBS Virtual Camera'yı başlat."));left.append(outputHint);
 const camStatus=el("small",tr("Camera off","Kamera kapalı"));left.append(camStatus);
 right.append(el("h3",tr("Incoming captions","Gelen altyazılar")));
 const display=field(right,tr("Reading layout","Okuma düzeni"),"both",[["both",tr("Original + translation","Orijinal + çeviri")],["translated",tr("Translation only","Yalnız çeviri")],["original",tr("Original only","Yalnız orijinal")]]);
 const readingMode=field(right,tr("Caption layout","Altyazı düzeni"),"auto",[["auto","Auto"],["easy","Easy Read"],["box","Box"]]);
 const incomingText=el("div",null,"meetingIncoming"),outgoingText=el("div",null,"meetingOwn");right.append(incomingText,el("h3",tr("Your speech","Senin konuşman")),outgoingText);
 const messages=el("p",tr("Ready","Hazır"),"meetingStatus");wrap.append(messages);
 const actions=el("div",null,"meetingActions meetingFooter");wrap.append(actions);
 const state={id:"",snapshot:{cues:[],elapsed:0},stream:null,preview:null,readWindow:null,poll:0,draw:0,frameBusy:false,virtual:false,closed:false,starting:false};meetingDesk=state;
 const ctx=canvas.getContext("2d",{alpha:false});
 function setStatus(v){messages.textContent=v}
 function drawText(text){
  if(!text)return;
  ctx.save();
  if(mirrorText.checked){ctx.translate(canvas.width,0);ctx.scale(-1,1)}
  const mode=appearance.value,base=meetStyle.auto?(mode==="easy"?52:40):meetStyle.size*2;
  const font=meetStyle.font==="system"?"system-ui":meetStyle.font==="Mono"?"monospace":'"'+meetStyle.font+'"';
  const lines=[];for(const paragraph of text.split("\n")){
   const width=mode==="easy"?900:1160;ctx.font=(meetStyle.bold?"650":"400")+" "+base+"px "+font;
   lines.push(...meetingLines(ctx,paragraph,width,mode==="easy"?2:3))
  }
  const visible=lines.slice(-(mode==="easy"?3:4)),lh=base*1.22;
  const y=Math.max(lh,canvas.height*(1-meetStyle.bottom/100)-visible.length*lh);
  ctx.textAlign="center";ctx.textBaseline="top";
  for(let i=0;i<visible.length;i++){
   const line=visible[i],w=ctx.measureText(line).width;
   ctx.fillStyle=meetStyle.background+Math.round(meetStyle.boxOpacity*255/100).toString(16).padStart(2,"0");
   const bgw=mode==="box"?canvas.width-64:Math.min(canvas.width-16,w+36);
   ctx.fillRect((canvas.width-bgw)/2,y+i*lh-4,bgw,lh+5);
   ctx.globalAlpha=meetStyle.opacity/100;ctx.fillStyle=meetStyle.color;
   if(meetStyle.edge==="outline"){ctx.strokeStyle="#000";ctx.lineWidth=3;ctx.strokeText(line,640,y+i*lh)}
   if(meetStyle.edge==="shadow"){ctx.shadowColor="#000";ctx.shadowBlur=5}
   ctx.fillText(line,640,y+i*lh,1200);ctx.globalAlpha=1;ctx.shadowBlur=0
  }
  ctx.restore()
 }
 function paint(){
  ctx.fillStyle="#10171c";ctx.fillRect(0,0,canvas.width,canvas.height);
  if(video.readyState>=2&&state.stream){
   ctx.save();if(mirrorVideo.checked){ctx.translate(1280,0);ctx.scale(-1,1)}
   const scale=Math.min(1280/video.videoWidth,720/video.videoHeight),w=video.videoWidth*scale,h=video.videoHeight*scale;
   ctx.drawImage(video,(1280-w)/2,(720-h)/2,w,h);ctx.restore()
  }else{
   ctx.fillStyle="#93aca9";ctx.font="32px system-ui";ctx.textAlign="center";ctx.fillText(tr("Camera preview off","Kamera önizlemesi kapalı"),640,360)
  }
  drawText(meetingCaption(state.snapshot.cues||[],0,outgoingMode.value,state.snapshot.elapsed||0));
  if(state.preview&&!state.preview.closed){const out=state.preview.document.querySelector("canvas");out?.getContext("2d").drawImage(canvas,0,0)}
  if(state.virtual&&!state.frameBusy&&state.id){
   state.frameBusy=true;
   // At most one frame request in flight. Late frames are simply dropped.
   const jpeg=canvas.toDataURL("image/jpeg",.74).split(",")[1];
   api("meeting-camera-frame",{id:state.id,jpeg}).catch(e=>{state.virtual=false;camStatus.textContent=e.message;virtualButton.textContent=tr("Start virtual camera","Sanal kamerayı başlat")}).finally(()=>state.frameBusy=false)
  }
 }
 function renderTrack(parent,side,mode){
  // Separate original/translation DOM; don't append a delayed translation to
  // a newer original or break timestamps in narrow panes.
  const layout=side===1?readingMode.value:"auto";parent.dataset.layout=layout;
  const cues=(state.snapshot.cues||[]).filter(c=>c.side===side).slice(layout==="easy"?-1:-3);
  const fingerprint=JSON.stringify([cues,mode,layout]);
  if(parent.dataset.fingerprint===fingerprint)return;
  parent.dataset.fingerprint=fingerprint;parent.replaceChildren();
  if(!cues.length){parent.append(el("p",tr("Waiting for speech…","Konuşma bekleniyor…"),"fineprint"));return}
  for(const cue of cues){
   const line=el("div",null,"meetingCue");line.append(el("time",clock(cue.start)));
   if(mode!=="translated"||cue.target==="none")line.append(el("div",cue.text,"meetingOriginal"));
   if(mode!=="original"&&cue.target!=="none"){
    const txt=cue.translated||cue.translationError||(cue.pending?tr("Translating…","Çevriliyor…"):tr("No translation","Çeviri yok"));
    if(mode==="translated"||cue.translated!==cue.text)line.append(el("div",txt,cue.translationError?"meetingCueError":"meetingTranslated"))
   }
   parent.append(line)
  }
  parent.scrollTop=parent.scrollHeight
 }
 function render(){
  renderTrack(incomingText,1,display.value);renderTrack(outgoingText,0,"both");
  if(state.readWindow&&!state.readWindow.closed){const box=state.readWindow.document.querySelector(".meetingReadout");if(box)renderTrack(box,1,display.value)}
  const s=state.snapshot,errors=(s.errors||[]).map((e,i)=>e?(i===0?tr("Mic","Mikrofon"):tr("Incoming","Gelen"))+": "+e:"").filter(Boolean);
  if(!state.stream)paint();
  if(state.id)setStatus([s.active?tr("Live","Canlı"):s.finishing?tr("Stopping…","Durduruluyor…"):tr("Stopped","Durdu"),clock(s.elapsed),s.backend,...errors,(s.dropped||[]).some(Boolean)?tr("Late segments dropped: ","Geciken parçalar atlandı: ")+s.dropped.join(" / "):""].filter(Boolean).join(" · "));
  if(s.camera?.error)camStatus.textContent=s.camera.error;
  if(state.id&&!s.active&&!s.finishing){state.id="";state.virtual=false;settings.hidden=false;settings.disabled=false;startButton.disabled=false;stopButton.disabled=true;virtualButton.disabled=true}
 }
 display.onchange=readingMode.onchange=render;
 async function cameraOff(){
  if(state.id&&state.virtual)await api("meeting-camera-stop",{id:state.id}).catch(()=>{});
  state.virtual=false;state.stream?.getTracks().forEach(t=>t.stop());state.stream=null;video.srcObject=null;cameraPick.disabled=false;
  cameraButton.textContent=tr("Enable camera","Kamerayı aç");virtualButton.textContent=tr("Start virtual camera","Sanal kamerayı başlat");camStatus.textContent=tr("Camera off","Kamera kapalı");virtualButton.disabled=true;paint()
 }
 const cameraButton=button(cameraControls,tr("Enable camera","Kamerayı aç"),async()=>{
  if(state.stream){await cameraOff();return}
  if(!navigator.mediaDevices?.getUserMedia)throw Error(tr("Camera access is unavailable in this desktop web view. Open the desktop in a browser.","Bu masaüstü web görünümünde kamera erişimi yok. Masaüstünü tarayıcıda aç."));
  state.stream=await navigator.mediaDevices.getUserMedia({video:{width:{ideal:1280},height:{ideal:720},...(cameraPick.value?{deviceId:{exact:cameraPick.value}}:{})},audio:false});
  if(state.closed){state.stream.getTracks().forEach(t=>t.stop());return}
  video.srcObject=state.stream;await video.play();await cameraChoices();cameraPick.disabled=true;
  cameraButton.textContent=tr("Turn camera off","Kamerayı kapat");camStatus.textContent=tr("Preview is local only","Önizleme yalnız yerel");
  virtualButton.disabled=!state.id||!output.value||!hardware.ffmpeg;paint()
 });
 const virtualButton=button(cameraControls,tr("Start virtual camera","Sanal kamerayı başlat"),async()=>{
  if(state.virtual){await api("meeting-camera-stop",{id:state.id});state.virtual=false;virtualButton.textContent=tr("Start virtual camera","Sanal kamerayı başlat");camStatus.textContent=tr("Virtual camera stopped","Sanal kamera durdu");return}
  if(!state.id||!state.stream||!output.value)throw Error(tr("Start meeting, enable camera and choose an output.","Toplantıyı başlat, kamerayı aç ve çıkışı seç."));
  if(!confirm(tr("Send your camera image with outgoing captions to the chosen local virtual camera device? Your meeting app can broadcast it.","Kamera görüntün ve altyazın seçilen yerel sanal kamera aygıtına gönderilsin mi? Toplantı uygulaması bunu yayınlayabilir.")))return;
  await api("meeting-camera-start",{id:state.id,device:output.value});state.virtual=true;virtualButton.textContent=tr("Stop virtual camera","Sanal kamerayı durdur");camStatus.textContent=tr("Virtual camera output requested · select device in meeting app","Sanal kamera çıkışı başlatıldı · toplantıda aygıtı seç")
 });virtualButton.disabled=true;
 if(hardware.platform==="macos"){
  if(output.parentElement)output.parentElement.hidden=true;
  virtualButton.hidden=true;
  outputHint.textContent=tr("Use Clean preview as an OBS window source for virtual camera output.","Sanal kamera için Temiz önizleme penceresini OBS’ye pencere kaynağı olarak ekle.");
  if(initial.monitors?.some(d=>d.id==="mac:system"))hint.textContent+=tr(" For system audio, allow Screen & System Audio Recording in macOS Privacy & Security."," Sistem sesi için macOS Gizlilik ve Güvenlik bölümünde ekran ve sistem sesi kaydına izin ver.")
 }
 output.onchange=()=>{virtualButton.disabled=!state.id||!state.stream||!output.value||!hardware.ffmpeg};
 button(cameraControls,tr("Clean preview / OBS","Temiz önizleme / OBS"),()=>{
  if(state.preview&&!state.preview.closed){state.preview.focus();return}
  const w=window.open("about:blank","_blank","popup,width=960,height=540");if(!w)throw Error(tr("Allow pop-ups","Açılır pencereye izin ver"));
  state.preview=w;w.document.title="Hex Helper · Meeting Camera";
  const c=w.document.createElement("canvas");c.width=1280;c.height=720;c.style.cssText="display:block;width:100vw;height:100vh;object-fit:contain;background:#10171c";w.document.body.style.margin="0";w.document.body.replaceChildren(c);paint()
 });
 button(right,tr("Pop out incoming captions","Gelen altyazıyı ayrı aç"),()=>{
  if(state.readWindow&&!state.readWindow.closed){state.readWindow.focus();return}
  const w=window.open("about:blank","_blank","popup,width=640,height=360");if(!w)throw Error(tr("Allow pop-ups","Açılır pencereye izin ver"));
  state.readWindow=w;w.document.title="Hex Helper · Incoming captions";
  const link=w.document.createElement("link");link.rel="stylesheet";link.href=location.origin+"/desktop.css";w.document.head.append(link);
  const box=w.document.createElement("div");box.className="meetingReadout";w.document.body.className="meetingReadoutWindow";w.document.body.replaceChildren(box);render()
 });
 const startButton=button(actions,tr("Start meeting captions","Toplantı altyazılarını başlat"),async()=>{
  if(state.starting||state.id)return;
  if(!confirm(tr("Capture the selected microphone and computer output for live captions? Other participants' speech may be processed. No audio or transcript is saved. Inform participants and obtain consent where required.","Canlı altyazılar için seçilen mikrofon ve bilgisayar çıkışı dinlensin mi? Katılımcı konuşmaları işlenebilir. Ses ve transkript kaydedilmez. Katılımcıları bilgilendir ve gereken izinleri al.")))return;
  if(engine.value==="local"&&!confirm(tr("Send finalized speech text (both directions) to the selected local model server? It may relay data.","Her iki yönün kesinleşen konuşma metni seçilen yerel model sunucusuna gönderilsin mi? Sunucu veriyi aktarabilir.")))return;
  state.starting=true;settings.disabled=true;startButton.disabled=true;setStatus(tr("Starting separate audio inputs…","Ayrı ses girişleri başlatılıyor…"));
  try{
   const result=await api("meeting-start",{allowCapture:true,settings:{...preferences(),delay:0,mode:"clips"},mic:microphone.value,monitor:monitor.value,outSource:outgoing.value,inSource:incoming.value,outTarget:outTarget.value,inTarget:inTarget.value,engine:engine.value,timing:timing.value,...(engine.value==="local"?{...localArgs(),allowLocal:true}:{})});
   if(state.closed){await api("meeting-stop",{id:result.id});return}
   state.joined=false;state.id=result.id;state.snapshot=result;stopButton.disabled=false;virtualButton.disabled=!state.stream||!output.value||!hardware.ffmpeg;render()
  }catch(e){settings.disabled=false;startButton.disabled=false;setStatus(e.message)}
  finally{state.starting=false}
 },"primary");
 const stopButton=button(actions,tr("Stop captions","Altyazıları durdur"),async()=>{
  if(!state.id)return;
  stopButton.disabled=true;state.snapshot=await api("meeting-stop",{id:state.id});state.virtual=false;virtualButton.disabled=true;virtualButton.textContent=tr("Start virtual camera","Sanal kamerayı başlat");await cameraOff();render()
 });stopButton.disabled=true;
 // Opening a second view must not take ownership of an existing meeting.
 if(hardware.current?.active){
  state.joined=true;state.id=hardware.current.id;state.snapshot=hardware.current;
  settings.hidden=true;startButton.disabled=true;stopButton.disabled=false;
  title.querySelector("small").textContent=tr("Joined live meeting · Closing this view keeps it running","Canlı toplantıya bağlandın · Bu ekranı kapatınca toplantı sürer")
 }
 async function pollMeeting(){
  if(state.closed)return;
  if(state.id){try{state.snapshot=await api("meeting-status",{id:state.id});render()}catch(e){setStatus(e.message)}}
  if(!state.closed)state.poll=setTimeout(pollMeeting,350)
 }
 function cleanup(){
  if(state.closed)return;
  state.closed=true;clearTimeout(state.poll);clearInterval(state.draw);
  if(state.id&&!state.joined)api("meeting-stop",{id:state.id}).catch(()=>{});
  else if(state.id&&state.virtual)api("meeting-camera-stop",{id:state.id}).catch(()=>{});
  state.stream?.getTracks().forEach(t=>t.stop());state.preview?.close();state.readWindow?.close();
  window.removeEventListener("pagehide",cleanup);meetingDesk=null
 }
 $("modal").addEventListener("close",cleanup,{once:true});window.addEventListener("pagehide",cleanup,{once:true});
 state.draw=setInterval(()=>{if(state.stream||state.preview&&!state.preview.closed)paint()},83);pollMeeting();paint();render()
}
