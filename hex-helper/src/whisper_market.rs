// SPDX-License-Identifier: AGPL-3.0-only
//! Whisper GGML speech models. Only the server constructs filenames, Hub
//! revisions and digests. UI actions refer to an official ID or a search offer.
use super::InstallGuard;
use crate::{catalog as hub, common::*, media, model_storage};
use std::sync::{atomic::AtomicU64, LazyLock};

const REPO: &str = "ggerganov/whisper.cpp";
const LIMIT: u64 = 4 * (1 << 30);
static OFFICIAL: LazyLock<Vec<V>> = LazyLock::new(|| {
    let mut list: Vec<V> = serde_json::from_str(include_str!("whisper-models.json"))
        .expect("valid embedded Whisper catalog");
    for item in &mut list {
        item["repo"] = json!(REPO);
    }
    list
});
static OFFERS: Mutex<Vec<V>> = Mutex::new(Vec::new());
static ACTIVE: Mutex<Option<Arc<Transfer>>> = Mutex::new(None);

pub(super) fn official(id: &str) -> Option<&'static V> {
    OFFICIAL.iter().find(|item| item["id"] == id)
}

fn basename(item: &V) -> &str {
    item.s("file").rsplit('/').next().unwrap_or_default()
}

fn filename(item: &V) -> String {
    if item["repo"] == REPO {
        return basename(item).to_owned();
    }
    // Community models must never shadow the canonical name of a release.
    let name = basename(item).to_ascii_lowercase();
    let repo = item.s("repo").to_ascii_lowercase();
    let variant = if repo.contains("turbo") { "turbo-" }
        else if repo.contains(".en-") || repo.ends_with(".en") { "model.en-" }
        else { "" };
    format!("ggml-{}-{variant}{name}", &item.s("sha")[..16])
}

fn describe(item: &V, models: &[V]) -> V {
    let name = filename(item);
    let known = models.iter().find(|m| m.s("name").eq_ignore_ascii_case(&name)
        && m["size"] == item["size"] && m["kind"] == "ggml");
    let english = name.contains(".en.") || name.contains(".en-");
    let turbo = name.contains("turbo");
    let mut row = item.clone();
    row["mb"] = json!((item.n("size") + 500_000) / 1_000_000);
    row["speech"] = json!(true);
    row["installed"] = json!(known.is_some());
    row["ready"] = json!(known.is_some_and(|m| m.yes("cpu") || m.yes("gpu")));
    row["key"] = json!(known.map(|m| m.s("key")));
    row["englishOnly"] = json!(english);
    row["turbo"] = json!(turbo);
    row["translate"] = json!(!english && !turbo);
    row
}

pub(super) fn catalog(models: &[V]) -> Vec<V> {
    OFFICIAL.iter().map(|item| describe(item, models)).collect()
}

fn candidate_name(repo: &str, file: &str) -> bool {
    if file.len() > 200 || !file.split('/').all(hub::slug) { return false; }
    let full = format!("{repo}/{file}").to_ascii_lowercase();
    full.ends_with(".bin") && full.contains("whisper") && full.contains("ggml")
        && !["-of-", "pytorch", "openvino", "adapter", "silero", "coreml", "vocab", "tokenizer"]
            .iter().any(|tag| full.contains(tag))
}

fn candidates(repo: &str, info: &V) -> Vec<V> {
    let rev = info.s("sha");
    if !hub::repo_id(repo) || !hub::hex(rev, 40) || info.yes("private") || info.yes("disabled")
        || info.yes("gated") || !info.s("gated").is_empty()
        || !matches!(info.s("pipeline_tag"), "" | "automatic-speech-recognition") {
        return vec![];
    }
    let mut files = vec![];
    for s in info["siblings"].rows().iter().take(500) {
        let file = s.s("rfilename");
        if !candidate_name(repo, file) { continue; }
        let sha = s["lfs"].s("sha256");
        let size = s["lfs"]["size"].as_u64().unwrap_or_default();
        if !hub::hex(sha, 64) || !(16_000_000..=LIMIT).contains(&size)
            || s["size"].as_u64().is_some_and(|n| n != size) { continue; }
        if repo == REPO {
            // Keep the published checksum and exact version even when the Hub moves.
            if let Some(item) = OFFICIAL.iter().find(|i| i["file"] == file && i["sha"] == sha) {
                files.push(item.clone());
            }
            continue;
        }
        files.push(json!({"id":hex_id(16),"title":file,"file":file,"repo":repo,
            "rev":rev,"size":size,"sha":sha.to_ascii_lowercase(),
            "downloads":info.n("downloads").max(0),"license":plain(info["cardData"].s("license"),60)}));
    }
    files
}

fn search(a: &V) -> Result<V> {
    ensure!(a.yes("allowSearch"), "Confirm a Hugging Face search first.");
    let input = a.s("query").trim();
    ensure!(input.chars().count() <= 96 && input.chars().all(|c| c.is_alphanumeric() || " ._-/".contains(c)),
        "Enter a short public Whisper model name or publisher/repository.");
    let mut ids = vec![];
    if input.contains('/') {
        ensure!(hub::repo_id(input), "Enter a public publisher/repository.");
        ids.push(input.to_owned());
    } else {
        // Request filenames first. Fetch per-file hashes only for repositories
        // advertising at least one Whisper GGML file, not PyTorch checkpoints.
        let query = if input.is_empty() { "whisper".to_owned() } else { input.replace(' ', "-") };
        // Fine-tunes often omit either the pipeline tag or the GGML tag.
        // Query both indexes before filtering their actual published files.
        let mut responses = 0;
        for filter in ["ggml", "automatic-speech-recognition"] {
            let params = crate::accounts::encode(&json!({"search":query,"filter":filter,
                "full":"true","sort":"downloads","direction":"-1","limit":"80"}));
            let found = match hub::metadata(&format!("?{params}")) {
                Ok(data) => data,
                Err(e) if filter == "automatic-speech-recognition" && responses == 0 => return Err(e),
                Err(_) => continue,
            };
            responses += 1;
            for entry in found.rows() {
                let id = entry.req("id").unwrap_or_else(|_| entry.s("modelId"));
                if hub::repo_id(id) && !ids.iter().any(|old| old == id)
                    && entry["siblings"].rows().iter().any(|s| candidate_name(id,s.s("rfilename"))) {
                    ids.push(id.to_owned());
                    if ids.len() == 9 { break; }
                }
            }
            if ids.len() == 9 { break; }
        }
    }
    let mut offers = vec![];
    let mut failed = 0;
    for batch in ids.chunks(3) {
        thread::scope(|scope| {
            let jobs = batch.iter().map(|repo| scope.spawn(move || {
                hub::metadata(&format!("/{repo}?blobs=true")).map(|info| candidates(repo, &info))
            })).collect::<Vec<_>>();
            for job in jobs {
                match job.join() {
                    Ok(Ok(files)) => offers.extend(files),
                    _ => failed += 1,
                }
            }
        });
    }
    ensure!(failed == 0 || failed < ids.len(), "Could not verify Whisper model metadata. Retry later.");
    offers.truncate(100);
    let inv = media::inventory();
    let items = offers.iter().map(|item| describe(item,inv["models"].rows())).collect::<Vec<_>>();
    *OFFERS.lock().unwrap() = offers;
    Ok(json!({"items":items,"failed":failed}))
}

// Validate the little-endian Whisper header before a model becomes visible
// to the speech engine. Other GGML formats can have the same four-byte magic.
fn whisper_header(mut file: impl Read) -> Result<()> {
    let mut bytes = [0u8; 56];
    file.read_exact(&mut bytes).context("Incomplete Whisper model")?;
    let field = |i: usize| u32::from_le_bytes(bytes[i*4..i*4+4].try_into().unwrap());
    let width = field(3);
    let layers = field(5);
    ensure!(&bytes[..4] == b"lmgg" && matches!(field(1), 51864..=51866)
        && field(2) == 1500 && field(6) == 448 && field(7) == width
        && field(4) == width / 64 && field(8) == field(4)
        && matches!((layers,width), (4,384)|(6,512)|(12,768)|(24,1024)|(32,1280))
        && (1..=layers).contains(&field(9)) && matches!(field(10), 80 | 128)
        && matches!(field(11)%1000, 0..=3 | 7..=14)
        && field(12) == field(10) && field(13) == 201,
        "Expected a compatible whisper.cpp GGML speech model.");
    Ok(())
}

struct Transfer {
    state: Mutex<V>,
    cancel: AtomicBool,
    received: AtomicU64,
}

impl Transfer {
    fn new(item: &V) -> Self {
        Self {
            state: Mutex::new(json!({"id":item["id"],"transferId":hex_id(16),"file":item["file"],
                "size":item["size"],"running":true,"stage":"checking"})),
            cancel: AtomicBool::new(false),
            received: AtomicU64::new(0),
        }
    }

    fn status(&self, cancel_id: Option<&str>) -> V {
        let state = self.state.lock().unwrap();
        if cancel_id.is_some_and(|id| state.s("transferId") == id) && state.yes("running") {
            self.cancel.store(true, SeqCst);
        }
        let mut out = state.clone();
        out["received"] = json!(self.received.load(SeqCst));
        out
    }

    fn copy(&self, item: &V, input: impl Read, output: impl Write) -> Result<()> {
        self.received.store(0, SeqCst);
        hub::verified_copy_for(input, output, item["size"].as_u64().context("Missing model size")?,
            item.req("sha")?, &self.cancel, &self.received)
    }

    fn prepare(&self, item: &V) -> Result<(PathBuf, Option<super::Stage>)> {
        let name = filename(item);
        let inv = media::inventory();
        // Reuse renamed files and HF cache links only after full verification.
        for model in inv["models"].rows().iter().filter(|m| m["kind"] == "ggml" && m["size"] == item["size"]) {
            ensure!(!self.cancel.load(SeqCst), "Cancelled");
            let path = PathBuf::from(model.s("id"));
            if File::open(&path).is_ok_and(|f| self.copy(item, f, io::sink()).is_ok()) {
                whisper_header(File::open(&path)?)?;
                return Ok((path,None));
            }
        }
        ensure!(!item.yes("reuseOnly"), "Existing model missing or checksum mismatch. Rescan the local files.");
        let dir = model_storage::writable_dir("models")?;
        let dest = dir.join(&name);
        ensure!(!dest.try_exists()? && !model_storage::is_link(&dest),
            "A different or incomplete file already exists at {}. Move it before retrying.", dest.display());
        ensure!(!self.cancel.load(SeqCst), "Cancelled");
        self.received.store(0,SeqCst);
        self.state.lock().unwrap()["stage"] = json!("downloading");
        model_storage::check_space(&dir, item["size"].as_u64().context("Missing model size")?)?;
        let stage = super::Stage(model_storage::stage(&dir)?);
        let partial = stage.0.join("download");
        let response = hub::download(item, &self.cancel)?;
        if let Some(length) = response.header("Content-Length") {
            ensure!(length.parse::<u64>().ok() == item["size"].as_u64(), "Unexpected Whisper file size.");
        }
        let mut out = OpenOptions::new().write(true).create_new(true).mode(0o600).open(&partial)?;
        self.copy(item, response.into_reader(), &mut out)?;
        self.state.lock().unwrap()["stage"] = json!("verifying");
        out.sync_all()?;
        drop(out);
        whisper_header(File::open(&partial)?)?;
        Ok((dest,Some(stage)))
    }

    fn run(&self, item: &V) -> Result<V> {
        let prepared = self.prepare(item);
        // Serialize the final cancellation check, publication and completion.
        let mut state = self.state.lock().unwrap();
        let result = (|| -> Result<V> {
            ensure!(!self.cancel.load(SeqCst), "Cancelled");
            let (path,stage) = prepared?;
            if let Some(dir) = &stage {
                model_storage::publish(&dir.0.join("download"), &path)?;
            }
            Ok(json!({"path":path,"reused":stage.is_none(),"installed":stage.is_some(),
                "key":media::model_key(&path.to_string_lossy())}))
        })();
        state["running"] = json!(false);
        if let Ok(value) = &result {
            state["stage"] = json!("done");
            state["result"] = value.clone();
        } else if let Err(e) = &result {
            state["stage"] = json!(if self.cancel.load(SeqCst) { "cancelled" } else { "failed" });
            state["error"] = json!(plain(&e.to_string(),260));
        }
        result
    }
}

// Older clients call market-install synchronously and expect local discovery
// to be a no-op. The new API always verifies the digest before activation.
pub(super) fn legacy_install(item: &V) -> Result<V> {
    if media::inventory()["models"].rows().iter()
        .any(|m| m.s("name").eq_ignore_ascii_case(item.s("file"))) {
        return Ok(json!({"reused":true}));
    }
    Transfer::new(item).run(item)
}

pub fn handle(a: &V) -> Result<V> {
    match a.req("action")? {
        "search" => search(a),
        "install" => {
            ensure!(a.yes("allowInstall"), "Confirm the Whisper model download first.");
            let id = a.req("id")?;
            let mut item = official(id).cloned().or_else(|| {
                OFFERS.lock().unwrap().iter().find(|item| item["id"] == id).cloned()
            }).context("Unknown Whisper model. Search again.")?;
            item["reuseOnly"] = json!(a.yes("reuseOnly"));
            let guard = InstallGuard::acquire()?;
            let job = Arc::new(Transfer::new(&item));
            let started = job.status(None);
            let mut active = ACTIVE.lock().unwrap();
            *active = Some(job.clone());
            if let Err(e) = thread::Builder::new().name("whisper-install".into()).spawn(move || {
                let _ = job.run(&item);
                drop(guard);
            }) {
                *active = None;
                return Err(e.into());
            }
            Ok(started)
        }
        op @ ("status" | "cancel") => {
            let token = if op == "cancel" { Some(a.req("transferId")?) } else { None };
            Ok(ACTIVE.lock().unwrap().as_ref().map_or_else(
                || json!({"running":false}), |job| job.status(token)))
        }
        _ => bail!("Unknown Whisper market operation"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn catalog_has_pinned_large_and_multilingual_models() {
        let items = catalog(&[]);
        assert_eq!(items.len(),33);
        assert_eq!(items.iter().filter(|v| v.yes("englishOnly")).count(),12);
        let mut ids = std::collections::HashSet::new();
        for row in &items {
            assert!(ids.insert(row.s("id")));
            assert!(hub::slug(row.s("file")) && row.s("file").ends_with(".bin"));
            assert!(hub::hex(row.s("sha"),64));
            assert_eq!(row.s("rev"),"5359861c739e955e79d9a303bcbc70fb988958b1");
            assert!((16_000_000..=LIMIT).contains(&row["size"].as_u64().unwrap()));
            assert_eq!(row.yes("translate"),!(row.yes("englishOnly") || row.yes("turbo")));
        }
        let turbo = official("large-v3-turbo-q5").unwrap();
        assert_eq!(turbo.n("size"),574041195);
        assert_eq!(turbo.s("sha"),"394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2");
        assert!(official("large-v3").unwrap().n("size") > i32::MAX as i64);
        let model = json!({"name":turbo["file"],"size":turbo["size"],"key":"fixture","kind":"ggml","cpu":true});
        let row = describe(turbo,&[model]);
        assert!(row.yes("installed") && row.yes("ready") && !row.yes("translate"));
        assert_eq!(row.s("key"),"fixture");
    }

    #[test]
    fn search_offers_require_pinned_safe_ggml_assets() {
        let file = |name:&str,n:u64| json!({"rfilename":name,"size":n,"lfs":{"sha256":"a".repeat(64),"size":n}});
        let mut info = json!({"sha":"b".repeat(40),"pipeline_tag":"automatic-speech-recognition","siblings":[
            file("ggml-turkish.bin",55_000_000),file("../ggml-small.bin",55_000_000),
            file("ggml-huge.bin",LIMIT+1),file("ggml-small.bin",500),
            file("ggml-00001-of-00002.bin",55_000_000),file("model.safetensors",55_000_000),
            {"rfilename":"ggml-missing.bin","size":55_000_000}
        ]});
        let repo = "Example/whisper-tr";
        let items = candidates(repo,&info);
        assert_eq!(items.len(),1);
        assert_eq!(filename(&items[0]),"ggml-aaaaaaaaaaaaaaaa-ggml-turkish.bin");
        assert!(candidates("Example/../whisper",&info).is_empty());
        info["gated"] = json!("manual");
        assert!(candidates(repo,&info).is_empty());
        assert!(handle(&json!({"action":"search","query":"turkish"})).is_err());
        assert!(handle(&json!({"action":"install","id":"tiny"})).is_err());
        assert!(handle(&json!({"action":"install","id":"../other","allowInstall":true})).is_err());
    }

    #[test]
    fn reject_other_ggml_formats_even_with_matching_magic() {
        let valid = [0x67676d6c_u32,51866,1500,1280,20,32,448,1280,20,4,128,2008,128,201];
        let bytes = |fields:[u32;14]| fields.into_iter().flat_map(u32::to_le_bytes).collect::<Vec<_>>();
        whisper_header(&bytes(valid)[..]).unwrap();
        assert!(whisper_header(&b"lmgg"[..]).is_err());
        for i in [0,1,2,3,4,5,6,7,8,9,10,11,12,13] {
            let mut bad = valid;
            bad[i] = u32::MAX;
            assert!(whisper_header(&bytes(bad)[..]).is_err());
        }
    }

    #[test]
    fn copy_is_bounded_verified_and_cancelled_only_by_transfer_id() {
        let mut item = json!({"id":"fixture","size":3,
            "sha":"ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"});
        let job = Transfer::new(&item);
        let bytes = &b"abc"[..];
        let first = job.status(Some("stale"));
        job.copy(&item,bytes,io::sink()).unwrap();
        assert_eq!(job.status(None).n("received"),3);
        assert!(job.copy(&item,&b"abcd"[..],io::sink()).is_err());
        assert!(job.copy(&item,&b"xy"[..],io::sink()).is_err());
        item["sha"] = json!("0".repeat(64));
        assert!(job.copy(&item,bytes,io::sink()).is_err());
        job.status(Some(first.s("transferId")));
        assert!(job.cancel.load(SeqCst));
        assert_eq!(job.copy(&item,bytes,io::sink()).unwrap_err().to_string(),"Cancelled");
    }
}
