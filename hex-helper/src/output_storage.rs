// SPDX-License-Identifier: AGPL-3.0-only
//! A desktop output override. The journal and ordinary folder preference stay local.
//! Pin writable destinations to a marker so an unmounted volume cannot silently
//! redirect an export to the system disk or another volume with the same name.
use crate::common::*;
use crate::model_storage::{free_bytes, is_link, writable};

const MARKER: &str = ".hex-helper-outputs";
const OFFLINE: &str = "Output folder unavailable. Reconnect the drive or select another folder in AI Market → Storage.";
const READ_ONLY: &str =
    "Cannot write to the output folder. Check drive permissions or choose another folder.";
static CHANGE: Mutex<()> = Mutex::new(());

fn settings() -> PathBuf {
    data().join("output-storage.json")
}

fn config() -> Result<V> {
    let path = settings();
    if !path.try_exists()? && !is_link(&path) {
        return Ok(json!({"path":"","configured":false}));
    }
    ensure!(
        !is_link(&path) && path.is_file(),
        "Invalid output storage settings"
    );
    let cfg = read_json(&path).context("Reset output storage in AI Market")?;
    let raw = cfg["path"].as_str().context("Missing output folder")?;
    ensure!(
        raw.is_empty() || (Path::new(raw).is_absolute() && crate::catalog::hex(cfg.s("id"), 32)),
        "Reset output storage in AI Market"
    );
    ensure!(
        cfg["previous"].is_null() || cfg["previous"].is_object(),
        "Invalid output storage settings"
    );
    Ok(cfg)
}

fn marker(root: &Path) -> Result<String> {
    let file = root.join(MARKER);
    ensure!(
        !is_link(&file) && file.is_file() && file.metadata()?.len() == 32,
        OFFLINE
    );
    let id = fs::read_to_string(file)?;
    ensure!(crate::catalog::hex(&id, 32), OFFLINE);
    Ok(id)
}

fn connected(root: &Path, id: &str) -> bool {
    root.canonicalize().is_ok_and(|p| p == root) && marker(root).is_ok_and(|s| s == id)
}

fn select(raw: &str) -> Result<()> {
    let _lock = CHANGE.lock().unwrap();
    let mut cfg = config().unwrap_or_else(|_| json!({"path":""}));
    // A queued job or an old save dialog may still refer to the previous disk.
    // Keep its marker binding locally and never expose the list in API responses.
    if !cfg.s("path").is_empty() {
        let old = cfg.s("path").to_owned();
        let id = cfg["id"].clone();
        cfg["previous"][old] = id;
    }
    cfg["configured"] = json!(true);
    cfg["path"] = json!("");
    cfg["id"] = json!("");
    if !raw.is_empty() {
        ensure!(raw.len() <= 8192, "Output folder path too long");
        let root = folder(raw, false).context("Choose an existing output folder on the drive.")?;
        let internal = data().canonicalize()?;
        ensure!(
            root.parent().is_some()
                && root != home().canonicalize()?
                && !root.starts_with(&internal)
                && !internal.starts_with(&root),
            "Choose a dedicated output folder outside the app data folder."
        );
        let name = root
            .to_str()
            .context("Choose a folder with a valid Unicode name")?;
        ensure!(writable(&root), READ_ONLY);
        let file = root.join(MARKER);
        let id = if file.try_exists()? || is_link(&file) {
            marker(&root).context("Invalid output folder marker. Choose another folder.")?
        } else {
            let mut handle = OpenOptions::new()
                .write(true)
                .create_new(true)
                .mode(0o600)
                .open(&file)
                .context(READ_ONLY)?;
            let id = hex_id(16);
            if let Err(e) = handle
                .write_all(id.as_bytes())
                .and_then(|_| handle.sync_all())
            {
                drop(handle);
                let _ = fs::remove_file(file);
                return Err(e).context(READ_ONLY);
            }
            id
        };
        ensure!(connected(&root, &id), OFFLINE);
        if let Some(previous) = cfg["previous"].as_object_mut() {
            previous.remove(name);
        }
        cfg["path"] = json!(name);
        cfg["id"] = json!(id);
    }
    atomic(&settings(), &serde_json::to_vec(&cfg)?)
}

pub fn summary(local: &str) -> V {
    let Ok(cfg) = config() else {
        return json!({"configured":true,"path":"","folder":local,"available":false,"writable":false,
                      "error":"Reset output storage in AI Market."});
    };
    let raw = cfg.s("path");
    let path = if raw.is_empty() {
        expand(local)
    } else {
        PathBuf::from(raw)
    };
    let available = raw.is_empty() || connected(&path, cfg.s("id"));
    let can_write = available && (raw.is_empty() || writable(&path));
    let bytes = if available { free_bytes(&path) } else { None };
    let error = if !available {
        OFFLINE
    } else if !can_write {
        READ_ONLY
    } else {
        ""
    };
    json!({"configured":cfg.yes("configured"),"path":raw,"folder":path,"available":available,
        "writable":can_write,"freeBytes":bytes,"error":error})
}

pub fn handle(a: &V) -> Result<V> {
    match a.s("action") {
        "set" => select(
            a["path"]
                .as_str()
                .context("Specify an output folder or reset to default.")?,
        )?,
        "status" => (),
        _ => bail!("Unknown output storage operation"),
    }
    Ok(summary(crate::store::prefs(&V::Null, false)?.s("folder")))
}

// An explicit per-save destination (including a CLI --folder) takes precedence.
// With no override, preserve the original caller's default until a drive is chosen.
pub fn resolve(requested: Option<&str>, fallback: Option<&Path>) -> Result<PathBuf> {
    let cfg = config()?;
    let active = Path::new(cfg.s("path"));
    let path = if let Some(raw) = requested {
        ensure!(!raw.trim().is_empty(), "Choose an output folder.");
        expand(raw)
    } else if !cfg.s("path").is_empty() {
        active.to_owned()
    } else if let Some(p) = fallback.filter(|p| {
        !cfg["previous"]
            .as_object()
            .is_some_and(|old| old.keys().any(|root| p.starts_with(root)))
    }) {
        p.to_owned()
    } else {
        expand(crate::store::prefs(&V::Null, false)?.req("folder")?)
    };
    ensure!(path.is_absolute(), "Choose an absolute output folder");
    let binding_for = |p: &Path| {
        if !cfg.s("path").is_empty() && p.starts_with(active) {
            Some((active, cfg.s("id")))
        } else {
            cfg["previous"].as_object().and_then(|old| {
                old.iter()
                    .filter(|(root, _)| p.starts_with(root))
                    .max_by_key(|(root, _)| root.len())
                    .map(|(root, id)| (Path::new(root), id.as_str().unwrap_or_default()))
            })
        }
    };
    // Resolve parent aliases (including /var on macOS) one component at a
    // time. Stop at a bound root *before* following a redirected child, or at
    // a missing parent before any attempt to create directories.
    let path = if cfg.yes("configured") && binding_for(&path).is_none() {
        let mut dir = PathBuf::new();
        let mut parts = path.components();
        while let Some(part) = parts.next() {
            dir.push(part);
            if !dir.is_absolute() {
                continue;
            }
            if binding_for(&dir).is_some() || !dir.try_exists()? {
                let suffix = parts.as_path();
                ensure!(
                    suffix
                        .components()
                        .all(|c| matches!(c, std::path::Component::Normal(_))),
                    "Invalid output subfolder"
                );
                dir.push(suffix);
                break;
            }
            dir = dir.canonicalize()?;
            if binding_for(&dir).is_some() {
                dir.push(parts.as_path());
                break;
            }
        }
        dir
    } else {
        path
    };
    let binding = binding_for(&path);
    if let Some((root, id)) = binding {
        ensure!(connected(root, id), OFFLINE);
        ensure!(writable(root), READ_ONLY);
        // Never run create_dir_all on the saved drive path. Check each component
        // below it to avoid following redirected subfolders.
        let mut dir = root.to_owned();
        for part in path.strip_prefix(root)?.components() {
            let std::path::Component::Normal(name) = part else {
                bail!("Invalid output subfolder")
            };
            dir.push(name);
            if !dir.try_exists()? {
                ensure!(connected(root, id), OFFLINE);
                fs::create_dir(&dir).context("Cannot create output subfolder")?;
            }
            ensure!(
                !is_link(&dir) && dir.is_dir() && dir.canonicalize()? == dir,
                "Invalid output subfolder"
            );
        }
        ensure!(connected(root, id), OFFLINE);
        ensure!(writable(&dir), READ_ONLY);
        Ok(dir)
    } else {
        folder(path.to_str().context("Invalid output folder")?, true)
    }
}

pub fn destination(a: &V) -> Result<PathBuf> {
    let requested = match a.get("folder") {
        None | Some(V::Null) => None,
        Some(v) => Some(v.as_str().context("Invalid output folder")?),
    };
    resolve(requested, None)
}
