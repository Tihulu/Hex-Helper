// SPDX-License-Identifier: AGPL-3.0-only
//! Desktop-only GGUF discovery. The network receives search terms, never file paths.
//! Every install is bound to a specific, previously displayed Hub file and digest.
use crate::{common::*,model_storage};
use ring::digest::{Context as Hash, SHA256};
use std::collections::HashSet;
use std::sync::atomic::AtomicU64;

const GIB: u64 = 1 << 30;
const MAX_SIZE: u64 = 32 * GIB;
static OFFERS: Mutex<Vec<V>> = Mutex::new(Vec::new());
static TRANSFER: Mutex<Option<V>> = Mutex::new(None);
static CANCEL: AtomicBool = AtomicBool::new(false);
static RECEIVED: AtomicU64 = AtomicU64::new(0);

pub fn busy() -> bool {
    TRANSFER.lock().unwrap().as_ref().is_some_and(|s| s.yes("running"))
}
fn destination() -> PathBuf { model_storage::destination("text-models") }
fn libraries() -> Vec<PathBuf> {
    let mut dirs = vec![data().join("text-models")];
    if let Some(root) = model_storage::external() {
        let downloads = root.join("text-models");
        if !model_storage::is_link(&downloads) { dirs.insert(0,downloads); }
        dirs.push(root);
    }
    dirs
}

pub(crate) fn gguf(source: &Path) -> bool {
    let mut h = [0; 24];
    source.is_file() && File::open(source).and_then(|mut f| f.read_exact(&mut h)).is_ok()
        && &h[..4] == b"GGUF" && {
            let tensors=u64::from_le_bytes(h[8..16].try_into().unwrap());
            let fields=u64::from_le_bytes(h[16..24].try_into().unwrap());
            let len=source.metadata().map(|m|m.len()).unwrap_or(0);
            tensors>0 && fields>0 && tensors<len/24 && fields<len/12
        } && matches!(u32::from_le_bytes(h[4..8].try_into().unwrap()), 2|3)
}

// A patch can have a valid GGUF header and thousands of tensors, but only
// covers part of a base model. Exclude these before offering a large download.
fn patch_name(name: &str) -> bool {
    name.split(|c: char| !c.is_ascii_alphanumeric())
        .any(|token| token.eq_ignore_ascii_case("patch"))
}

pub(crate) fn patch_file(path: &Path) -> bool {
    if path.file_name().and_then(|s| s.to_str()).is_some_and(patch_name) {
        return true;
    }
    // Detect a renamed patch by its length-prefixed metadata keys. Inspect
    // only the prefix, never stream multi-gigabyte weights during discovery.
    let mut prefix = [0; 4096];
    let Ok(n) = File::open(path).and_then(|mut f| f.read(&mut prefix)) else { return false };
    ["general.abliterated_patch", "general.patch_layers"].iter().any(|key| {
        prefix[24.min(n)..n].windows(8 + key.len()).any(|field| {
            field[..8] == (key.len() as u64).to_le_bytes() && &field[8..] == key.as_bytes()
        })
    })
}

pub(crate) fn single_model(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    lower.ends_with(".gguf") && !patch_name(name) && !["-of-","mmproj","projector","adapter","embedding","reranker","vocab"]
        .iter().any(|tag| lower.contains(tag))
}

fn roots() -> Vec<PathBuf> {
    let mut dirs=libraries();
    dirs.extend([
        home().join(".lmstudio/models"), home().join(".cache/lm-studio/models"),
        home().join(".cache/huggingface/hub"), home().join("Models"),
        home().join(".cache/llama.cpp"), home().join("jan/models"),
    ]);
    let mut jan=vec![share().join("Jan/data"),home().join(".var/app/ai.jan.Jan/data/Jan/data")];
    if let Some(app)=env::var_os("APPDATA"){jan.push(PathBuf::from(app).join("Jan/data"))}
    for path in jan {
        dirs.extend([path.join("llamacpp/models"),path.join("models")]);
    }
    for key in ["HF_HUB_CACHE","HUGGINGFACE_HUB_CACHE","HEX_HELPER_MODELS","LLAMA_CACHE"] {
        if let Some(raw)=env::var_os(key){ dirs.extend(env::split_paths(&raw)) }
    }
    if let Some(hf)=env::var_os("HF_HOME"){dirs.push(PathBuf::from(hf).join("hub"))}
    if let Some(cache)=env::var_os("XDG_CACHE_HOME"){dirs.push(PathBuf::from(cache).join("huggingface/hub"))}
    for (_,cfg) in crate::media::profiles() { dirs.push(PathBuf::from(cfg.s("model_dir"))); }
    dirs.retain(|p|p.is_absolute()&&p!=&home()&&p.parent().is_some());
    dirs
}

// Traverse directory entries only. Never follow directory symlinks or read special files.
// HF model snapshots may contain file symlinks to hash-named blobs within the cache.
fn inventory(dirs: Vec<PathBuf>) -> V {
    let mut seen=HashSet::new();
    let mut items=vec![];
    let mut patches=vec![];
    let managed_dirs = [data().join("text-models"), destination()].into_iter()
        .filter(|dir| !model_storage::is_link(dir)).filter_map(|dir| dir.canonicalize().ok()).collect::<Vec<_>>();
    let mut count=0;
    let mut walked=0;
    'roots: for dir in dirs {
        let Ok(root)=dir.canonicalize() else {continue};
        if !root.is_dir() || !seen.insert(root.clone()) {continue}
        count+=1;
        let mut pending=vec![(root.clone(),0)];
        while let Some((folder,depth))=pending.pop() {
            for entry in fs::read_dir(folder).into_iter().flatten().flatten() {
                if walked>=30_000 || items.len()>=256 {break 'roots}
                walked+=1;
                let path=entry.path();
                let Ok(kind)=entry.file_type() else {continue};
                if kind.is_dir() {
                    if model_storage::is_link(&path) || entry.file_name().to_string_lossy().starts_with(".hex-stage-") { continue; }
                    if depth<7 && seen.insert(path.clone()){pending.push((path,depth+1))}
                    continue;
                }
                let Some(name)=path.file_name().and_then(|x|x.to_str()) else {continue};
                if !name.to_ascii_lowercase().ends_with(".gguf") || !(kind.is_file()||kind.is_symlink()) {continue}
                let Ok(real)=path.canonicalize() else {continue};
                if !real.starts_with(&root) || !gguf(&real) {continue}
                if patch_name(name) || patch_file(&real) {
                    if patches.len() < 24 { patches.push(name.to_owned()); }
                    continue;
                }
                if !single_model(name) || !seen.insert(real.clone()) {continue}
                let Ok(meta)=real.metadata() else {continue};
                let managed=managed_dirs.iter().any(|d|path.starts_with(d));
                items.push(json!({"path":path,"name":name,"size":meta.len(),"managed":managed}));
            }
        }
    }
    items.sort_by_key(|r|( !r.yes("managed"),r.n("size") ));
    let llama=crate::providers::llama_server();
    json!({"items":items,"patches":patches,"roots":count,"limited":walked>=30_000||items.len()>=256,
        "runtime":llama.is_some(),"bundled":llama.is_some_and(|(_, bundled)| bundled),"folder":destination()})
}

pub(crate) fn slug(part:&str) -> bool {
    (1..=128).contains(&part.len()) && !part.starts_with('.') && !part.ends_with('.')
        && !part.contains("..") && part.bytes().all(|c|c.is_ascii_alphanumeric() || b"._-".contains(&c))
}
pub(crate) fn repo_id(id:&str) -> bool {
    id.split_once('/').is_some_and(|(owner,name)|slug(owner)&&slug(name))
}
pub(crate) fn hex(s:&str,n:usize) -> bool { s.len()==n && s.bytes().all(|c|c.is_ascii_hexdigit()) }

fn request(client:&ureq::Agent,url:&str) -> Result<ureq::Response> {
    client.get(url).set("User-Agent",concat!("HexHelper/",env!("CARGO_PKG_VERSION")))
        .call().map_err(|error|match error {
            ureq::Error::Status(429,_)=>anyhow!("Hugging Face rate limit. Retry later."),
            ureq::Error::Status(code,_)=>anyhow!("Hugging Face HTTP {code}. Choose a public model or retry later."),
            _=>anyhow!("Cannot reach Hugging Face. Check your internet connection."),
        })
}
pub(crate) fn metadata(route:&str) -> Result<V> {
    let r=request(&agent(14),&format!("https://huggingface.co/api/models{route}"))?;
    ensure!(r.status()==200,"Unexpected Hub metadata response");
    Ok(serde_json::from_slice(&body(r,4<<20)?)?)
}

fn rank(name:&str)->usize {
    let f=name.to_ascii_lowercase();
    ["q4_k_m","q5_k_m","q4_k_s","q5_k_s","q6_k","q4_0","q8_0","q3_k_m"]
        .iter().position(|q|f.contains(q)).unwrap_or(8)
}

fn candidates(id:&str,info:&V,budget:u64) -> Vec<V> {
    let rev=info.s("sha");
    if !repo_id(id) || !hex(rev,40) || info.yes("private") || info.yes("disabled")
        || info.yes("gated") || !info.s("gated").is_empty()
        || !matches!(info.s("pipeline_tag"),""|"text-generation"|"image-text-to-text"|"conversational") {
        return vec![];
    }
    let mut files=vec![];
    for s in info["siblings"].rows().iter().take(500) {
        let name=s.s("rfilename");
        if !single_model(name) || !name.split('/').all(slug) || name.len()>200 {continue}
        let hash=s["lfs"].s("sha256");
        let size=s["lfs"]["size"].as_u64().unwrap_or(0);
        if !hex(hash,64) || !(64_000_000..=MAX_SIZE).contains(&size)
            || s["size"].as_u64().is_some_and(|n|n!=size) {continue}
        let score=rank(name);
        files.push(json!({"repo":id,"file":name,"sha":hash.to_ascii_lowercase(),"size":size,
            "rev":rev,"license":plain(info["cardData"].s("license"),60),
            "downloads":info.n("downloads").max(0),"fits":size<=budget,"score":score}));
    }
    files.sort_by_key(|r|(!r.yes("fits"),r.n("score"),r.n("size")));
    files.truncate(3);
    files
}

fn memory_budget() -> (u64,&'static str) {
    if let Some(bytes) = crate::accelerator::unified_bytes() {
        return ((bytes / 3).min(MAX_SIZE), "unified");
    }
    // Limit weight size conservatively. KV cache, runtime buffers and other apps need headroom.
    if let Some(smi)=exe("nvidia-smi"){
        if let Ok((0,stdout,_))=command(Command::new(smi).args([
            "--query-gpu=memory.free","--format=csv,noheader,nounits"]),3,None) {
            if let Some(mib)=stdout.lines().filter_map(|s|s.trim().parse::<u64>().ok()).max() {
                return ((mib.min(131072)*1024*1024*65/100).min(MAX_SIZE),"vram");
            }
        }
    }
    #[cfg(windows)]
    if let Some((_, available)) = crate::accelerator::physical_memory() {
        return ((available / 2).min(MAX_SIZE), "ram");
    }
    #[cfg(target_os = "linux")]
    if let Ok(info)=fs::read_to_string("/proc/meminfo") {
        if let Some(kib)=info.lines().find(|line|line.starts_with("MemAvailable:"))
            .and_then(|line|line.split_whitespace().nth(1)?.parse::<u64>().ok()) {
            return ((kib.min(1<<30)*1024/2).min(MAX_SIZE),"ram");
        }
    }
    (6*GIB,"default")
}

fn search(a:&V)->Result<V>{
    ensure!(a.yes("allowSearch"),"Confirm a Hugging Face search first.");
    let input=a.s("query").trim();
    ensure!(input.chars().count()<=96 && input.chars().all(|c|c.is_alphanumeric() || " ._-/".contains(c)),
        "Enter a short public model name");
    let (budget,basis)=match a.n("gib") {
        0=>memory_budget(),
        n @ 1..=32=>(n as u64*GIB,"custom"),
        _=>bail!("Use a weight budget up to 32 GiB"),
    };
    let q=if input.is_empty(){"instruct"}else{input};
    let params=crate::accounts::encode(&json!({"filter":"gguf","sort":"downloads",
        "direction":"-1","search":q,"limit":"18"}));
    let found=metadata(&format!("?{params}"))?;
    let ids=found.rows().iter().map(|r|r.req("id").unwrap_or_else(|_|r.s("modelId")))
        .filter(|id|repo_id(id) && !["embed","rerank","whisper","diffusion","projector","speech"]
            .iter().any(|k|id.to_ascii_lowercase().contains(k)))
        .take(9).collect::<Vec<_>>();
    let mut groups=vec![];
    let mut failures=0;
    for batch in ids.chunks(3) {
        thread::scope(|scope|{
            let workers=batch.iter().map(|&id|scope.spawn(move||{
                metadata(&format!("/{id}?blobs=true")).map(|info|candidates(id,&info,budget))
            })).collect::<Vec<_>>();
            for worker in workers {
                match worker.join() {
                    Ok(Ok(files))=>if !files.is_empty(){groups.push(files)},
                    _=>failures+=1,
                }
            }
        });
    }
    ensure!(failures==0 || failures<ids.len(),"Could not verify model file metadata. Retry later.");
    groups.sort_by_key(|g|(!g[0].yes("fits"),g[0].n("score"),-g[0].n("downloads")));
    let mut offers=OFFERS.lock().unwrap();
    offers.clear();
    for row in groups.iter_mut().flatten(){
        row["id"]=json!(hex_id(16));
        offers.push(row.clone());
    }
    Ok(json!({"groups":groups,"budget":budget,"basis":basis,"failed":failures,"folder":destination()}))
}

fn trusted_cdn(url:&str)->bool{
    let Some((host,_))=url.strip_prefix("https://").and_then(|u|u.split_once('/')) else {return false};
    host.split('.').all(|label|!label.is_empty()&&label.bytes().all(|c|c.is_ascii_alphanumeric()||c==b'-'))
        && (host=="huggingface.co"||host.ends_with(".huggingface.co")||host.ends_with(".hf.co"))
}
pub(crate) fn download(item:&V, cancel:&AtomicBool)->Result<ureq::Response>{
    let mut url=format!("https://huggingface.co/{}/resolve/{}/{}",item.s("repo"),item.s("rev"),item.s("file"));
    let client=agent(40);
    for _ in 0..5{
        ensure!(!cancel.load(SeqCst),"Cancelled");
        ensure!(trusted_cdn(&url),"Unexpected download host");
        let r=request(&client,&url)?;
        match r.status(){
            200=>return Ok(r),
            301|302|303|307|308=>{
                let loc=r.header("Location").context("Missing download URL")?;
                url=if loc.starts_with('/') && !loc.starts_with("//"){
                    let host=url.strip_prefix("https://").unwrap().split('/').next().unwrap();
                    format!("https://{host}{loc}")
                }else{loc.to_string()};
            }
            _=>bail!("Unexpected model download response"),
        }
    }
    bail!("Too many download redirects")
}

struct Temp(PathBuf);
impl Drop for Temp {fn drop(&mut self){let _=fs::remove_file(&self.0);}}

fn verified_copy(stream:impl Read, writer:impl Write, size:u64, digest:&str)->Result<()> {
    verified_copy_for(stream, writer, size, digest, &CANCEL, &RECEIVED)
}

// GGUF and Whisper use the same restricted Hub redirects and bounded stream.
// Each transfer owns independent cancellation and progress counters.
pub(crate) fn verified_copy_for(mut stream:impl Read, mut writer:impl Write, size:u64,
    digest:&str, cancel:&AtomicBool, received:&AtomicU64)->Result<()> {
    let mut remaining=size;
    let mut hash=Hash::new(&SHA256);
    let mut buf=vec![0;256*1024];
    let begin=Instant::now();
    loop {
        ensure!(!cancel.load(SeqCst),"Cancelled");
        ensure!(begin.elapsed()<Duration::from_secs(7200),"Download timed out");
        let n=stream.read(&mut buf)?;
        if n==0{break}
        ensure!(n as u64<=remaining,"Model exceeds its advertised size");
        hash.update(&buf[..n]);
        writer.write_all(&buf[..n])?;
        remaining-=n as u64;
        received.store(size-remaining,SeqCst);
    }
    let actual=hash.finish().as_ref().iter().map(|b|format!("{b:02x}")).collect::<String>();
    ensure!(remaining==0 && actual==digest,"Model size or SHA-256 mismatch. File discarded.");
    writer.flush()?;
    Ok(())
}

fn install(item:&V)->Result<V>{
    let dir=model_storage::writable_dir("text-models")?;
    let name=item.s("file").rsplit('/').next().context("Missing model file")?;
    let hash=item.s("sha");
    let size=item["size"].as_u64().context("Missing model size")?;
    let path=dir.join(format!("{}-{name}",&hash[..16]));
    if path.try_exists()? || path.is_symlink(){
        ensure!(!path.is_symlink()&&gguf(&path),"Review the existing model file first.");
        ensure!(!patch_file(&path), "GGUF patch detected. Choose a full single-file chat model.");
        verified_copy(File::open(&path)?,io::sink(),size,hash)?;
        return Ok(json!({"path":path,"reused":true}));
    }
    model_storage::check_space(&dir, size)?;
    let tmp=Temp(dir.join(format!(".{}.partial",hex_id(12))));
    let mut out=OpenOptions::new().write(true).create_new(true).mode(0o600).open(&tmp.0)?;
    let response=download(item,&CANCEL)?;
    verified_copy(response.into_reader(),&mut out,size,hash)?;
    out.sync_all()?;
    drop(out);
    ensure!(gguf(&tmp.0),"Unsupported GGUF header");
    ensure!(!patch_file(&tmp.0), "GGUF patch detected. Choose a full single-file chat model.");
    ensure!(!CANCEL.load(SeqCst),"Cancelled");
    model_storage::publish(&tmp.0,&path)?;
    Ok(json!({"path":path,"reused":false}))
}

fn transfer(a:&V)->Result<V>{
    let _change=model_storage::CHANGE.lock().unwrap();
    let mut state=TRANSFER.lock().unwrap();
    if a["action"]=="install" {
        ensure!(a.yes("allowInstall"),"Confirm installation first.");
        ensure!(!state.as_ref().is_some_and(|s|s.yes("running")),"A model is already downloading.");
        let item=OFFERS.lock().unwrap().iter().find(|row| row["id"]==a["id"])
            .cloned().context("Search for the model again.")?;
        CANCEL.store(false,SeqCst);
        RECEIVED.store(0,SeqCst);
        *state=Some(json!({"running":true,"file":item["file"],"size":item["size"],"id":item["id"]}));
        thread::spawn(move||{
            let result=install(&item);
            let mut final_state=TRANSFER.lock().unwrap();
            let s=final_state.as_mut().unwrap();
            s["running"]=json!(false);
            match result {
                Ok(data)=>s["result"]=data,
                Err(e)=>s["error"]=json!(plain(&e.to_string(),260)),
            }
        });
    }
    if a["action"]=="cancel" && state.as_ref().is_some_and(|s|s.yes("running") && s["id"]==a["id"]){
        CANCEL.store(true,SeqCst);
    }
    let mut v=state.clone().unwrap_or_else(||json!({"running":false}));
    v["received"]=json!(RECEIVED.load(SeqCst));
    Ok(v)
}

pub fn handle(a:&V)->Result<V>{
    match a.req("action")?{
        "scan"=> {
            let folders=if a.yes("managedOnly") {
                libraries()
            } else if a.s("folder").is_empty() {
                roots()
            } else {
                vec![folder(a.s("folder"),false)?]
            };
            Ok(inventory(folders))
        }
        "search"=>search(a),
        "status"|"install"|"cancel"=>transfer(a),
        _=>bail!("Unknown model-market operation"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn gguf_patches_are_never_offered_as_chat_models() {
        let name = "Huihui-Qwen4-35B-A3B-patch-all-5.gguf";
        assert!(!single_model(name));
        assert!(!single_model("patch-unsloth/weights.gguf"));
        assert!(single_model("Dispatch-Instruct-Q4_K_M.gguf"));
        let dir = env::temp_dir().join(hex_id(16));
        fs::create_dir(&dir).unwrap();
        let key = b"general.abliterated_patch";
        let data = [b"GGUF\x03\0\0\0".as_slice(), &1u64.to_le_bytes(), &1u64.to_le_bytes(),
            &(key.len() as u64).to_le_bytes(), key, &[0;96]].concat();
        for file in [name, "renamed.gguf"] {
            fs::write(dir.join(file), &data).unwrap();
            assert!(patch_file(&dir.join(file)));
        }
        let scan = inventory(vec![dir.clone()]);
        assert!(scan["items"].rows().is_empty());
        assert_eq!(scan["patches"].rows().len(), 2);
        fs::remove_dir_all(dir).unwrap();
    }
    #[test]
    fn hub_selection_is_single_file_pinned_and_ranked() {
        let file=|name:&str,n:u64|json!({"rfilename":name,"size":n,"lfs":{"size":n,"sha256":"a".repeat(64)}});
        let mut info=json!({"sha":"f".repeat(40),"downloads":55,"siblings":[
            file("bad/../model.gguf",GIB), file("part-00001-of-00009.gguf",GIB),
            file("mmproj.gguf",GIB), file("file.py",GIB), file("massive.gguf",MAX_SIZE+1),
            {"rfilename":"missing-digest.gguf","size":GIB}, file("model-Q8_0.gguf",4*GIB),
            file("Q4/model-Q4_K_M.gguf",3*GIB), file("model-Q3_K_M.gguf",2*GIB)
        ]});
        let models=candidates("Test/Tiny",&info,3*GIB);
        assert_eq!(models.len(),3);
        assert_eq!(models[0]["file"],"Q4/model-Q4_K_M.gguf");
        assert!(!models[2].yes("fits"));
        assert_eq!(candidates("Test/Tiny",&info,2*GIB)[0]["file"],"model-Q3_K_M.gguf");
        for bad in ["../other","owner/name?cmd","x//extra","bad%2f/name","x/../../a"]{
            assert!(candidates(bad,&info,2*GIB).is_empty())
        }
        info["gated"]=json!("auto");
        assert!(candidates("Test/Tiny",&info,3*GIB).is_empty());
    }
    #[test]
    fn host_and_approval_checks_run_before_io() {
        for url in ["http://huggingface.co/a","https://huggingface.co.example.net/x",
            "https://127.0.0.1/x","https://evil@cdn.hf.co/x","https://evil\\.hf.co/x"] {
            assert!(!trusted_cdn(url));
        }
        assert!(trusted_cdn("https://cas-bridge.xethub.hf.co/x?sig=ok"));
        assert!(handle(&json!({"action":"search","query":"qwen"})).is_err());
        assert!(handle(&json!({"action":"install","id":"fake"})).is_err());
        assert!(handle(&json!({"action":"install","allowInstall":true,"id":"fake"})).is_err());
    }
    #[test]
    fn digest_and_size_are_both_required() {
        let hash="ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
        let stream=&b"abc"[..];
        verified_copy(stream,io::sink(),3,hash).unwrap();
        assert!(verified_copy(stream,io::sink(),2,hash).is_err());
        assert!(verified_copy(stream,io::sink(),4,hash).is_err());
        assert!(verified_copy(stream,io::sink(),3,&"0".repeat(64)).is_err());
    }
    #[test]
    fn scan_checks_magic_and_handles_snapshot_aliases() {
        let tmp=env::temp_dir().join(hex_id(16));
        fs::create_dir_all(tmp.join("snapshots/v1")).unwrap();
        fs::write(tmp.join("snapshots/v1/example.gguf"),[b"GGUF\x03\0\0\0".as_slice(), &1u64.to_le_bytes(), &1u64.to_le_bytes(), &[0;96]].concat()).unwrap();
        fs::write(tmp.join("short.gguf"),b"GGUF\x03\0\0\0").unwrap();
        fs::write(tmp.join("not.gguf"),b"definitely not GGUF").unwrap();
        fs::write(tmp.join("ignored.bin"),[b"GGUF\x03\0\0\0".as_slice(), &1u64.to_le_bytes(), &1u64.to_le_bytes(), &[0;96]].concat()).unwrap();
        #[cfg(unix)]
        {
            fs::create_dir(tmp.join("blobs")).unwrap();
            fs::write(tmp.join("blobs/hash"),[b"GGUF\x02\0\0\0".as_slice(), &1u64.to_le_bytes(), &1u64.to_le_bytes(), &[0;96]].concat()).unwrap();
            for name in ["first.gguf","second.gguf"] {
                std::os::unix::fs::symlink("../../blobs/hash",tmp.join("snapshots/v1").join(name)).unwrap();
            }
            std::os::unix::fs::symlink(&tmp,tmp.join("loop")).unwrap();
        }
        let result=inventory(vec![tmp.clone(),tmp.clone()]);
        assert_eq!(result["items"].rows().len(),if cfg!(unix){2}else{1});
        assert_eq!(result["roots"],1);
        fs::remove_dir_all(tmp).unwrap();
    }
}
