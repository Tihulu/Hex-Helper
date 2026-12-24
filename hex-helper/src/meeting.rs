// SPDX-License-Identifier: AGPL-3.0-only
//! Opt-in meeting captions: separate microphone/monitor inputs, no audio
//! playback manipulation, no journal or retained media. Bounded live queues.
use crate::{audio, common::*, media, store, subtitles};
use std::collections::VecDeque;
use base64::engine::general_purpose::STANDARD;
use std::sync::mpsc::{self, TrySendError};
use std::sync::atomic::AtomicUsize;

#[derive(Default)]
pub struct Meetings(Mutex<Option<Arc<Session>>>);
struct Clip { side:usize, start:i64, end:i64, pcm:Vec<u8> }
struct Track { source:String, target:String }
struct Session {
    controller:bool,
    id:String, start:Instant, seen:Mutex<Instant>, cancel:Arc<AtomicBool>, finished:AtomicBool,
    children:Mutex<Vec<Managed>>, pending:Mutex<VecDeque<Clip>>, cues:Mutex<VecDeque<V>>,
    errors:Mutex<[String;2]>, backend:Mutex<String>, dropped:[AtomicUsize;2],
    camera:Mutex<Option<Arc<Camera>>>,
}
struct Camera {
    stop:AtomicBool, child:Mutex<Option<Managed>>, input:mpsc::SyncSender<Vec<u8>>,
    error:Mutex<String>,
}
impl Camera {
    fn stop(&self){self.stop.store(true,SeqCst);self.child.lock().unwrap().take();}
    fn info(&self)->V{json!({"active":!self.stop.load(SeqCst),"error":*self.error.lock().unwrap()})}
}
impl Session {
    fn halt(&self){
        self.cancel.store(true,SeqCst);
        self.children.lock().unwrap().clear();
        if let Some(cam)=self.camera.lock().unwrap().take(){cam.stop()}
        self.pending.lock().unwrap().clear();
    }
    fn error(&self,side:usize,e:impl ToString){self.errors.lock().unwrap()[side]=plain(&e.to_string(),350);}
    fn snapshot(&self)->V{
        json!({"id":self.id,"active":!self.cancel.load(SeqCst)&&!self.finished.load(SeqCst),
          "finishing":self.cancel.load(SeqCst)&&!self.finished.load(SeqCst),"elapsed":self.start.elapsed().as_millis() as i64,
          "cues":*self.cues.lock().unwrap(),"errors":*self.errors.lock().unwrap(),"backend":*self.backend.lock().unwrap(),
          "dropped":[self.dropped[0].load(SeqCst),self.dropped[1].load(SeqCst)],
          "camera":self.camera.lock().unwrap().as_ref().map(|c|c.info()).unwrap_or(json!({"active":false}))})
    }
    fn enqueue(&self,clip:Clip){
        if self.cancel.load(SeqCst){return}
        let mut q=self.pending.lock().unwrap();
        if q.iter().filter(|v|v.side==clip.side).count()>=3{
            if let Some(i)=q.iter().position(|v|v.side==clip.side){q.remove(i);self.dropped[clip.side].fetch_add(1,SeqCst);}
        }
        q.push_back(clip);
    }
    fn cue(&self,seq:i64,updates:V){
        if let Some(c)=self.cues.lock().unwrap().iter_mut().find(|c|c.n("seq")==seq){
            for(k,v)in updates.as_object().unwrap(){c[k]=v.clone()}
        }
    }
}
fn valid_source(s:&str)->bool{s=="auto"||subtitles::SOURCES.split_whitespace().any(|v|v==s)}
fn valid_target(s:&str)->bool{s=="none"||subtitles::TARGETS.split_whitespace().any(|v|v==s)}
impl Meetings {
    pub fn current(&self)->Option<V> {
        self.0.lock().unwrap().as_ref()
            .filter(|s|!s.cancel.load(SeqCst)&&!s.finished.load(SeqCst)).map(|s|s.snapshot())
    }
    pub fn active(&self)->bool{self.0.lock().unwrap().as_ref().is_some_and(|s|!s.finished.load(SeqCst))}
    fn session(&self,a:&V)->Result<Arc<Session>>{
        let s=self.0.lock().unwrap().as_ref().filter(|s|s.id==a.s("id")).cloned().context("Meeting ended")?;
        *s.seen.lock().unwrap()=Instant::now();
        Ok(s)
    }
    pub fn start(&self,a:&V)->Result<V>{
        ensure!(a.yes("allowCapture"),"Approve microphone and system audio capture first");
        let mut slot=self.0.lock().unwrap();
        ensure!(slot.as_ref().is_none_or(|s|s.finished.load(SeqCst)),"A meeting is still running or finishing");
        let cfg=store::prefs(&a["settings"],false)?;
        let d=audio::devices();
        let names=[a.req("mic")?,a.req("monitor")?];
        for (i,key) in ["devices","monitors"].into_iter().enumerate(){
            ensure!(!names[i].is_empty()&&d[key].rows().iter().any(|v|v["id"]==names[i]),"Choose an available {}",if i==0{"microphone"}else{"output monitor"});
        }
        let source=[a.req("outSource")?,a.req("inSource")?];
        let target=[a.req("outTarget")?,a.req("inTarget")?];
        ensure!(source.iter().all(|v|valid_source(v))&&target.iter().all(|v|valid_target(v)),"Unsupported meeting language");
        let timing=a.req("timing")?;
        ensure!(matches!(timing,"auto"|"fast"|"sentence"),"Invalid meeting timing");
        let tracks=[0,1].map(|i|Track{source:source[i].into(),target:target[i].into()});
        let cancel=Arc::new(AtomicBool::new(false));
        // Validate configuration before touching capture devices. Workers load lazily.
        let dec=media::Decoder::new(&cfg)?;
        let translator=if target.iter().any(|t|*t!="none"){Some(subtitles::MeetingTranslator::new(a,cfg,cancel.clone())?)}else{None};
        let commands=[audio::capture_command(names[0],false)?,audio::capture_command(names[1],true)?];
        let s=Arc::new(Session{controller:a.yes("controller"),id:token(),start:Instant::now(),seen:Mutex::new(Instant::now()),cancel,finished:AtomicBool::new(false),
            children:Mutex::new(vec![]),pending:Mutex::new(VecDeque::new()),cues:Mutex::new(VecDeque::new()),
            errors:Mutex::new([String::new(),String::new()]),backend:Mutex::new(dec.name.clone()),dropped:[AtomicUsize::new(0),AtomicUsize::new(0)],camera:Mutex::new(None)});
        *slot=Some(s.clone());let snapshot=s.snapshot();
        let timing=timing.to_owned();
        thread::spawn(move||run(s,commands,tracks,dec,translator,&timing));
        Ok(snapshot)
    }
    pub fn status(&self,a:&V)->Result<V>{Ok(self.session(a)?.snapshot())}
    pub fn stop(&self,a:&V)->Result<V>{let s=self.session(a)?;s.halt();Ok(s.snapshot())}
    pub fn reap(&self){
        if let Some(s)=self.0.lock().unwrap().as_ref(){if s.seen.lock().unwrap().elapsed()>Duration::from_secs(90){s.halt()}}
    }
    pub fn close_remote(&self){if let Some(s)=self.0.lock().unwrap().as_ref().filter(|s|s.controller&&!s.cancel.load(SeqCst)){s.halt()}}
    pub fn close(&self){if let Some(s)=self.0.lock().unwrap().as_ref(){s.halt()}}
    pub fn camera_start(&self,a:&V)->Result<V>{
        let s=self.session(a)?;
        ensure!(!s.cancel.load(SeqCst)&&!s.finished.load(SeqCst),"Start a meeting first");
        let path=a.req("device")?;
        ensure!(cameras().rows().iter().any(|v|v["id"]==path),"Choose a v4l2loopback virtual camera");
        let ff=exe("ffmpeg").context("Install FFmpeg first")?;
        let mut lock=s.camera.lock().unwrap();
        if let Some(c)=lock.take(){c.stop()}
        let (input,rx)=mpsc::sync_channel::<Vec<u8>>(2);
        let cam=Arc::new(Camera{stop:AtomicBool::new(false),child:Mutex::new(None),input,error:Mutex::new(String::new())});
        *lock=Some(cam.clone());
        let c=cam.clone();let path=path.to_owned();
        thread::spawn(move||{
            let result=(||->Result<()>{
                let mut cmd=Command::new(ff);
                cmd.args(["-hide_banner","-loglevel","error","-nostdin","-f","image2pipe","-framerate","12","-vcodec","mjpeg","-probesize","32","-analyzeduration","0","-i","pipe:0","-an","-vf","scale=1280:720,format=yuv420p","-pix_fmt","yuv420p","-f","v4l2"]).arg(&path);
                let mut lock=c.child.lock().unwrap();
                ensure!(!c.stop.load(SeqCst),"Camera stopped");
                let mut child=Managed(owned_child(&mut cmd).stdin(Stdio::piped()).stdout(Stdio::null()).stderr(Stdio::null()).spawn()?);
                let mut stdin=child.0.stdin.take().context("Camera pipe unavailable")?;
                *lock=Some(child);drop(lock);
                while !c.stop.load(SeqCst){
                    match rx.recv_timeout(Duration::from_millis(100)){
                        Ok(frame)=>stdin.write_all(&frame).context("Virtual camera output closed; check device access and FFmpeg")?,
                        Err(mpsc::RecvTimeoutError::Timeout)=>(),
                        Err(_)=>break
                    }
                }
                Ok(())
            })();
            if let Err(e)=result{if !c.stop.load(SeqCst){*c.error.lock().unwrap()=plain(&e.to_string(),280)}}
            c.stop()
        });
        Ok(cam.info())
    }
    pub fn camera_frame(&self,a:&V)->Result<V>{
        let s=self.session(a)?;
        let c=s.camera.lock().unwrap().clone().context("Virtual camera is not running")?;
        ensure!(!c.stop.load(SeqCst),"Virtual camera stopped: {}",c.error.lock().unwrap());
        let raw=a.req("jpeg")?;
        ensure!(raw.len()<=700_000,"Camera frame too large");
        let jpeg=STANDARD.decode(raw)?;
        ensure!(jpeg.starts_with(&[0xff,0xd8])&&jpeg.ends_with(&[0xff,0xd9]),"Expected a JPEG camera frame");
        match c.input.try_send(jpeg){Ok(())|Err(TrySendError::Full(_))=>Ok(json!({})),Err(_)=>bail!("Virtual camera stopped")}
    }
    pub fn camera_stop(&self,a:&V)->Result<V>{
        let s=self.session(a)?;
        if let Some(c)=s.camera.lock().unwrap().take(){c.stop()}
        Ok(json!({}))
    }
}
pub fn cameras()->V{
    let mut list=vec![];
    #[cfg(target_os="linux")]
    if Path::new("/sys/module/v4l2loopback").is_dir(){
        for e in fs::read_dir("/sys/class/video4linux").into_iter().flatten().flatten(){
            let name=e.file_name().to_string_lossy().to_string();
            if !name.strip_prefix("video").is_some_and(|s|!s.is_empty()&&s.bytes().all(|b|b.is_ascii_digit())){continue}
            // Never open a physical camera as an output.
            if !e.path().canonicalize().is_ok_and(|p|p.starts_with("/sys/devices/virtual/video4linux")){continue}
            let dev=format!("/dev/{name}");
            if Path::new(&dev).exists(){
                list.push(json!({"id":dev,"name":fs::read_to_string(e.path().join("name")).unwrap_or(name).trim()}));
            }
        }
    }
    V::Array(list)
}
// PCM segmentation is based on captured sample counts. Quiet portions are
// discarded, but an utterance can finish at a short pause (or a bounded cap).
struct Segment { start:i64, pcm:Vec<u8>, quiet:usize, voiced:bool }
impl Segment {
    fn new()->Self{Self{start:0,pcm:vec![],quiet:0,voiced:false}}
    fn push(&mut self,side:usize,block:Vec<u8>,at:i64,timing:&str)->Option<Clip>{
        let rms=(block.chunks_exact(2).map(|p|{let v=i16::from_le_bytes([p[0],p[1]]) as f64;v*v}).sum::<f64>()/(block.len()/2).max(1) as f64).sqrt();
        let voice=rms>=140.;
        if !self.voiced&&!voice{
            self.start=at;self.pcm=block;return None
        }
        if self.pcm.is_empty(){self.start=at}
        self.voiced|=voice;
        self.quiet=if voice{0}else{self.quiet+block.len()};
        self.pcm.extend_from_slice(&block);
        let (cap,min,pause)=match timing{"fast"=>(2000,600,200),"sentence"=>(8000,1000,600),_=>(3600,800,400)};
        let duration=self.pcm.len()/32;
        if duration>=cap||duration>=min&&self.quiet>=pause*32{
            let start=self.start;let pcm=std::mem::take(&mut self.pcm);
            let end=at+block.len() as i64/32;
            self.voiced=false;self.quiet=0;
            Some(Clip{side,start,end,pcm})
        }else{None}
    }
}
fn capture(s:Arc<Session>,side:usize,mut cmd:Command,timing:String)->Result<()>{
    let mut lock=s.children.lock().unwrap();
    ensure!(!s.cancel.load(SeqCst),"Meeting stopped");
    let mut child=Managed(owned_child(&mut cmd).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn()?);
    let mut pipe=child.0.stdout.take().context("Audio input unavailable")?;
    lock.push(child);drop(lock);
    let mut at=s.start.elapsed().as_millis() as i64;let mut seg=Segment::new();
    while !s.cancel.load(SeqCst){
        let mut block=Vec::with_capacity(6400);
        (&mut pipe).take(6400).read_to_end(&mut block)?;
        block.truncate(block.len()/2*2);
        if block.is_empty() {
            if Path::new(cmd.get_program()).ends_with("hex-system-audio") {
                bail!("Allow Screen & System Audio Recording in macOS Privacy & Security, then reopen Hex Helper.");
            }
            bail!("Audio input disconnected")
        }
        let duration=block.len() as i64/32;
        if let Some(clip)=seg.push(side,block,at,&timing){s.enqueue(clip)}
        at+=duration;
    }
    Ok(())
}
fn run(s:Arc<Session>,commands:[Command;2],tracks:[Track;2],mut dec:media::Decoder,mut translator:Option<subtitles::MeetingTranslator>,timing:&str){
    let mut readers=vec![];
    for (side,cmd) in commands.into_iter().enumerate(){
        let j=s.clone();let timing=timing.to_owned();
        readers.push(thread::spawn(move||{if let Err(e)=capture(j.clone(),side,cmd,timing){if !j.cancel.load(SeqCst){j.error(side,e)}}}));
    }
    let (tx,rx)=mpsc::sync_channel::<(usize,i64,String,String,String,String)>(6);
    let j=s.clone();
    let translations=thread::spawn(move||{
        while !j.cancel.load(SeqCst){
            match rx.recv_timeout(Duration::from_millis(100)){
                Ok((side,seq,source,target,text,hint))=>{
                    if let Some(t)=translator.as_mut(){
                        match t.translate(side,&source,&target,seq,text,&hint){
                            Ok(v)=>j.cue(seq,json!({"translated":v.s("text"),"translationEngine":v.s("engine"),"pending":false})),
                            Err(e)=>j.cue(seq,json!({"translationError":plain(&e.to_string(),280),"pending":false}))
                        }
                    }
                },
                Err(mpsc::RecvTimeoutError::Timeout)=>(),
                Err(_)=>break,
            }
        }
    });
    let mut seq=0_i64;
    while !s.cancel.load(SeqCst){
        let clip=s.pending.lock().unwrap().pop_front();
        let Some(clip)=clip else{
            if readers.iter().all(|r|r.is_finished()){break}
            thread::sleep(Duration::from_millis(30));continue
        };
        // Avoid ever replaying a long queue of obsolete captions.
        if s.start.elapsed().as_millis() as i64-clip.end>15000{s.dropped[clip.side].fetch_add(1,SeqCst);continue}
        let track=&tracks[clip.side];dec.meeting_language(&track.source);
        match dec.decode_with_cancel(&clip.pcm,Some(&s.cancel)){
            Ok(text)=>{
                let text=plain(&text,1200);if text.is_empty(){continue}
                seq+=1;s.errors.lock().unwrap()[clip.side].clear();*s.backend.lock().unwrap()=dec.name.clone();
                let hint=dec.detected.clone().unwrap_or_default();
                let pending=track.target!="none";
                let mut q=s.cues.lock().unwrap();
                q.push_back(json!({"seq":seq,"side":clip.side,"start":clip.start,"end":clip.end,"text":text,"language":hint,"target":track.target,"pending":pending}));
                while q.len()>64{q.pop_front();}drop(q);
                if pending&&tx.try_send((clip.side,seq,track.source.clone(),track.target.clone(),text,hint)).is_err(){
                    s.cue(seq,json!({"pending":false,"translationError":"Translation is behind; choose a lighter model"}));
                }
            },
            Err(e)=>{if !s.cancel.load(SeqCst){s.error(clip.side,e);thread::sleep(Duration::from_millis(250))}}
        }
    }
    s.halt();drop(tx);drop(dec);
    for reader in readers{let _=reader.join();}
    let _=translations.join();
    s.finished.store(true,SeqCst);
}
#[cfg(test)]
mod tests{
    use super::*;
    fn block(voiced:bool)->Vec<u8>{(0..3200).flat_map(|_|(if voiced{1000i16}else{0}).to_le_bytes()).collect()}
    #[test]fn sentence_waits_for_pause_and_keeps_timestamps(){
        let mut s=Segment::new();for i in 0..10{assert!(s.push(1,block(true),i*200,"sentence").is_none());}
        assert!(s.push(1,block(false),2000,"sentence").is_none());
        assert!(s.push(1,block(false),2200,"sentence").is_none());
        let clip=s.push(1,block(false),2400,"sentence").unwrap();
        assert_eq!((clip.side,clip.start,clip.end,clip.pcm.len()),(1,0,2600,83200));
    }
    #[test]fn fast_and_silent(){let mut s=Segment::new();for i in 0..10{assert!(s.push(0,block(false),i*200,"fast").is_none())}
        for i in 10..19{assert!(s.push(0,block(true),i*200,"fast").is_none()||i==18)}
    }
}
