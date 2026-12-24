// SPDX-License-Identifier: AGPL-3.0-only
//! Desktop-only, opt-in installation. The extension sees opaque model keys.
//! Never accept filenames, arbitrary download URLs or shell commands from a client.
use crate::{common::*, media, model_storage};
use ring::digest::{Context as Hash, SHA256};
use std::collections::BTreeMap;
use std::sync::atomic::AtomicBool;

static INSTALLING: AtomicBool = AtomicBool::new(false);
pub fn busy() -> bool {
    INSTALLING.load(SeqCst)
}

struct Item {
    id: &'static str,
    file: &'static str,
    title: &'static str,
    mb: u32,
    sha: &'static str,
}
#[path = "whisper_market.rs"]
pub mod whisper;

const ITEMS: &[Item] = &[
    Item {
        id: "tr-en",
        file: "translate-tr_en-1_5.argosmodel",
        title: "Argos · TR → EN",
        mb: 121,
        sha: "15217905586561fac843efb5730aabff9a1534d5a9aa3f6ebcc0f9641394ac2d",
    },
    Item {
        id: "en-tr",
        file: "translate-en_tr-1_5.argosmodel",
        title: "Argos · EN → TR",
        mb: 125,
        sha: "2d553a00880a0c21dea5b1c375535659e6bf18c9bf2ce9847c2a2fd2ff50316a",
    },
    Item {
        id: "de-en",
        file: "translate-de_en-1_3.argosmodel",
        title: "Argos · DE → EN",
        mb: 151,
        sha: "becc2b0011f8249fcb89be9ecb75ba0d876b1fab93c28ee6ff0420936897d637",
    },
    Item {
        id: "en-de",
        file: "translate-en_de-1_3.argosmodel",
        title: "Argos · EN → DE",
        mb: 151,
        sha: "6cd847f0c06c9c66013e6b0932e07fd54a6d90894659c02bf6c5247b72fb25b1",
    },
];
pub fn python() -> Option<PathBuf> {
    crate::runtime::selected(&data().join("translation-runtime-v1"))
}
pub type Pairs = BTreeMap<String, PathBuf>;
pub fn pairs() -> Pairs {
    let mut roots = vec![
        data().join("translation-pairs"),
        share().join("argos-translate/packages"),
    ];
    if let Some(d) = env::var_os("ARGOS_PACKAGES_DIR")
        .map(PathBuf::from)
        .filter(|p| p.is_absolute())
    {
        roots.push(d)
    }
    for (h, _) in media::profiles() {
        roots.push(h.join(".local/share/argos-translate/packages"))
    }
    let mut found = pairs_in(roots);
    if let Some(root) = model_storage::external() {
        // Prefer complete packages on the selected drive. Unplugging it leaves
        // the original local packages available on the next inventory scan.
        found.extend(scan_pairs(vec![root.join("translation-pairs")], true));
    }
    found
}
pub fn pairs_in(roots: Vec<PathBuf>) -> Pairs {
    scan_pairs(roots, false)
}

// Model loaders also open optional files (vocabulary, config, sharded weights).
// Do not accept links or special files in a removable model's data directory.
// Check only managed directories; existing Hugging Face caches can use links.
pub(crate) fn plain_model_dir(path: &Path) -> bool {
    !model_storage::is_link(path) && fs::read_dir(path).is_ok_and(|entries| {
        entries.enumerate().all(|(i, entry)| {
            i < 512 && entry.is_ok_and(|e| {
                e.file_type().is_ok_and(|t| t.is_file() || t.is_dir())
                    && !model_storage::is_link(&e.path())
            })
        })
    })
}

fn scan_pairs(roots: Vec<PathBuf>, external: bool) -> Pairs {
    let mut found = Pairs::new();
    for r in roots {
        if external && model_storage::is_link(&r) { continue; }
        for entry in fs::read_dir(r).into_iter().flatten().flatten().take(512) {
            let p = entry.path();
            if external && (!plain_model_dir(&p) || !plain_model_dir(&p.join("model"))) {
                continue;
            }
            let meta = p.join("metadata.json");
            if !meta
                .metadata()
                .is_ok_and(|m| m.is_file() && m.len() < 200_000)
                || !p.join("model/model.bin").is_file()
                || !p.join("sentencepiece.model").is_file()
            {
                continue;
            }
            if let Ok(v) = read_json(&meta) {
                let (a, b) = (v.s("from_code"), v.s("to_code"));
                let code = |s: &str| {
                    (2..=3).contains(&s.len()) && s.bytes().all(|c| c.is_ascii_lowercase())
                };
                if code(a) && code(b) {
                    found.entry(format!("{a}-{b}")).or_insert(p);
                }
            }
        }
    }
    found
}
pub fn pair_matches(pairs: &Pairs, from: &str, to: &str) -> bool {
    let has = |a: &str, b: &str| pairs.contains_key(&format!("{a}-{b}"));
    has(from, to) || (has(from, "en") && has("en", to))
}
pub fn worker(pairs: &Pairs) -> Result<LineWorker> {
    let python = python().context("Enable local translation in AI Market")?;
    worker_with(&python, pairs)
}
pub fn worker_with(python: &Path, pairs: &Pairs) -> Result<LineWorker> {
    let mut cmd = Command::new(python);
    cmd.args(["-I", "-B", "-X", "utf8", "-u", "-c", include_str!("translate.py")])
        .arg(serde_json::to_string(pairs)?)
        .env("OMP_NUM_THREADS", "2")
        .env("UCX_VFS_ENABLE", "n");
    #[cfg(target_os="linux")]
    if let Some(root)=python.parent().and_then(Path::parent) {
        let mut libs=Vec::new();
        for dir in fs::read_dir(root.join("lib")).into_iter().flatten().flatten() {
            for lib in ["cublas","cudnn","cuda_runtime"] {
                let path=dir.path().join("site-packages/nvidia").join(lib).join("lib");
                if path.is_dir(){libs.push(path)}
            }
        }
        if !libs.is_empty(){
            if let Some(paths)=env::var_os("LD_LIBRARY_PATH"){libs.extend(env::split_paths(&paths));}
            cmd.env("LD_LIBRARY_PATH",env::join_paths(libs)?);
        }
    }
    LineWorker::translation(&mut cmd)
}
pub fn catalog(models: &[V], translation: &V) -> V {
    let pairs = pairs();
    let runtime = python().is_some();
    let mut entries = whisper::catalog(models);
    for item in ITEMS {
        let local = pairs.contains_key(item.id);
        let remote = translation.yes("argos") && translation["pairs"].rows().iter().any(|p| p == item.id);
        entries.push(json!({"id":item.id,"title":item.title,"mb":item.mb,"speech":false,
            "ready":(local && runtime) || remote, "installed":local || remote, "key":null}));
    }
    let neural_ready = crate::neural::python().is_some();
    let neural = ["nllb", "madlad"].map(|kind| {
        let path = crate::neural::model(kind);
        json!({"id":kind, "path":path, "ready":neural_ready && path.is_some()})
    });
    json!({"items":entries,"localTranslation":runtime,"files":pairs,"busy":busy(),"neural":neural,
           "gpuBuild":cfg!(all(target_os="linux",target_arch="x86_64"))})
}
pub(crate) struct Stage(pub(crate) PathBuf);
impl Drop for Stage {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}
fn digest(p: &Path) -> Result<String> {
    let mut hash = Hash::new(&SHA256);
    let mut file = File::open(p)?;
    let mut bytes = [0u8; 65536];
    loop {
        let n = file.read(&mut bytes)?;
        if n == 0 {
            break;
        }
        hash.update(&bytes[..n]);
    }
    Ok(hash
        .finish()
        .as_ref()
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect())
}
fn fetch(item: &Item, to: &Path) -> Result<()> {
    let url = format!("https://argos-net.com/v1/{}", item.file);
    let (rc, _, _) = command(
        Command::new("curl")
            .args([
                "--disable",
                "--proto",
                "=https",
                "--proto-redir",
                "=https",
                "-fsSL",
                "--retry",
                "1",
                "--connect-timeout",
                "20",
                "--max-time",
                "900",
                "--max-filesize",
                "540000000",
            ])
            .arg(url)
            .arg("-o")
            .arg(to),
        1900,
        None,
    )?;
    ensure!(
        rc == 0,
        "Model download failed. Check the connection and available space."
    );
    ensure!(
        digest(to)? == item.sha,
        "Model checksum mismatch. The download has been discarded."
    );
    Ok(())
}
const ARGOS_PACKAGES: &[&str] = &["ctranslate2==4.6.1","sentencepiece==0.2.1"];
const ARGOS_IMPORTS: &str = "from ctranslate2 import Translator; from sentencepiece import SentencePieceProcessor";
fn setup_python() -> Result<()> {
    if python().is_some() { return Ok(()); }
    crate::runtime::setup(&data().join("translation-runtime-v1"),
        ARGOS_PACKAGES, ARGOS_IMPORTS, 1200)
}
// Keep the upgrade and shutdown guards active until a background transfer finishes.
pub(crate) struct InstallGuard;
impl InstallGuard {
    pub(crate) fn acquire() -> Result<Self> {
        ensure!(!INSTALLING.swap(true, SeqCst), "Another AI Market installation is running");
        Ok(Self)
    }
}
impl Drop for InstallGuard {
    fn drop(&mut self) {
        INSTALLING.store(false, SeqCst);
    }
}
pub fn install(v: &V) -> Result<V> {
    let id = v.req("id")?;
    let _guard = InstallGuard::acquire()?;
    if let Some(item) = whisper::official(id) {
        return whisper::legacy_install(item);
    }
    if id=="inspect-repairs" || id=="clean-repairs" {
        return crate::runtime::retired(id=="clean-repairs" && v.yes("confirmed"))
    }
    if id == "gpu-runtime" {
        let stage = Stage(private(data().join(format!(".market-{}", hex_id(12))))?);
        ensure!(
            cfg!(all(target_os = "linux", target_arch = "x86_64")),
            "GPU builder requires Linux x86_64"
        );
        let (rc, _, err) = command(
            Command::new("bash")
                .arg("-c")
                .arg(include_str!("../gpu-build.sh"))
                .arg("hex-gpu")
                .arg(&stage.0)
                .arg(data()),
            2400,
            None,
        )?;
        ensure!(
            rc == 0,
            "GPU build failed. {}",
            plain(err.lines().last().unwrap_or_default(), 200)
        );
        return Ok(json!({"built":true}));
    }
    if id=="repair-argos" {
        return crate::runtime::repair(&data().join("translation-runtime-v1"), ARGOS_PACKAGES, ARGOS_IMPORTS, 1200);
    }
    if id=="repair-neural" {return crate::neural::repair();}
    if id=="faster-whisper-runtime" {return media::enable_faster();}
    if matches!(id,"neural-runtime"|"nllb"|"madlad") {return crate::neural::install(id);}
    if id == "translation-runtime" {
        setup_python()?;
        return Ok(json!({"ready":true}));
    }
    let item = ITEMS
        .iter()
        .find(|item| item.id == id)
        .context("Unknown AI Market item")?;
    let inv = media::inventory();
    let entry = inv["market"]["items"]
        .rows()
        .iter()
        .find(|e| e["id"] == id)
        .context("Item missing")?;
    if entry.yes("installed") {
        if !entry.yes("ready") {
            setup_python()?
        }
        return Ok(json!({"reused":true}));
    }
    let dir = model_storage::writable_dir("translation-pairs")?;
    let dest = dir.join(item.id);
    ensure!(
        !dest.try_exists()? && !model_storage::is_link(&dest),
        "A local item with that name already exists. Check its files."
    );
    setup_python()?;
    let stage = Stage(model_storage::stage(&dir)?);
    let download = stage.0.join("download");
    fetch(item, &download)?;
    let folder = stage.0.join("pair");
    crate::pair_archive::extract(&download,&folder,id).context("Invalid language package")?;
    model_storage::publish(&folder, &dest)?;
    Ok(json!({"installed":true}))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn removable_argos_pairs_need_a_complete_unlinked_package() {
        let disk = Stage(env::temp_dir().join(format!("hex drive {}", hex_id(10))));
        let dir = disk.0.join("translation-pairs");
        let pair = dir.join("tr-en");
        let scan = || scan_pairs(vec![dir.clone()], true);
        fs::create_dir_all(pair.join("model")).unwrap();
        fs::write(pair.join("metadata.json"), br#"{"from_code":"tr","to_code":"en"}"#).unwrap();
        fs::write(pair.join("model/model.bin"), b"model").unwrap();
        assert!(scan().is_empty());
        fs::write(pair.join("sentencepiece.model"), b"tokenizer").unwrap();
        assert_eq!(scan().get("tr-en"), Some(&pair));
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(&disk.0, pair.join("model/link")).unwrap();
            assert!(scan().is_empty());
        }
    }
}
