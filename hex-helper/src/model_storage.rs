// SPDX-License-Identifier: AGPL-3.0-only
//! A desktop-only model library. Settings, runtimes and journals always stay in data().
//! Never recreate a mount path or silently send downloads to a different disk.
use crate::common::*;
use crate::{catalog, market, media};

const MARKER: &str = ".hex-helper-models";
const OFFLINE: &str =
    "Model folder unavailable. Reconnect the drive or choose a folder in AI Market → Storage.";
const READ_ONLY: &str =
    "Model folder is read-only. Check permissions or choose another folder in AI Market → Storage.";
static COPY: Mutex<V> = Mutex::new(V::Null);
static CANCEL: AtomicBool = AtomicBool::new(false);

// Serialize the choice of a new root against GGUF download startup. Whisper,
// translation installs and background copies are covered by InstallGuard.
pub(crate) static CHANGE: Mutex<()> = Mutex::new(());

pub fn is_link(path: &Path) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        fs::symlink_metadata(path).is_ok_and(|m| m.file_attributes() & 0x400 != 0)
    }
    #[cfg(not(windows))]
    path.is_symlink()
}

fn settings() -> PathBuf {
    data().join("model-storage.json")
}

fn config() -> Result<V> {
    let path = settings();
    if !path.try_exists()? && !is_link(&path) {
        return Ok(json!({"path":""}));
    }
    ensure!(
        !is_link(&path) && path.is_file(),
        "Invalid model storage settings"
    );
    let cfg = read_json(&path).context("Reset model storage in AI Market")?;
    let raw = cfg["path"].as_str().context("Missing model storage path")?;
    ensure!(
        raw.is_empty() || Path::new(raw).is_absolute(),
        "Invalid model storage path"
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
    ensure!(catalog::hex(&id, 32), OFFLINE);
    Ok(id)
}

fn connected(cfg: &V) -> Result<PathBuf> {
    let root = PathBuf::from(cfg.req("path")?);
    ensure!(
        root.canonicalize().is_ok_and(|p| p == root) && fs::read_dir(&root).is_ok(),
        OFFLINE
    );
    // A disconnected mount can leave an empty directory on the system disk.
    // A marker also distinguishes two different volumes mounted at the same path.
    if !cfg.s("id").is_empty() {
        ensure!(marker(&root).is_ok_and(|id| id == cfg.s("id")), OFFLINE);
    }
    Ok(root)
}

pub fn external() -> Option<PathBuf> {
    let cfg = config().ok()?;
    if cfg.s("path").is_empty() {
        return None;
    }
    connected(&cfg).ok()
}

// For display only. Do not treat this as authorization to create a folder.
pub fn destination(name: &str) -> PathBuf {
    match config() {
        Ok(cfg) if !cfg.s("path").is_empty() => PathBuf::from(cfg.s("path")).join(name),
        _ => data().join(name),
    }
}

pub(crate) fn writable(root: &Path) -> bool {
    #[cfg(unix)]
    {
        use std::{ffi::CString, os::unix::ffi::OsStrExt};
        // SAFETY: CString is NUL terminated and alive for the duration of access.
        CString::new(root.as_os_str().as_bytes())
            .is_ok_and(|p| unsafe { libc::access(p.as_ptr(), libc::W_OK | libc::X_OK) == 0 })
    }
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt;
        // Explorer also marks customized directories as read-only. Check
        // directory access without writing a probe file or changing its ACL.
        const FILE_ADD_FILE: u32 = 0x0002;
        const FILE_FLAG_BACKUP_SEMANTICS: u32 = 0x0200_0000;
        OpenOptions::new()
            .access_mode(FILE_ADD_FILE)
            .custom_flags(FILE_FLAG_BACKUP_SEMANTICS)
            .open(root)
            .is_ok()
    }
    #[cfg(not(any(unix, windows)))]
    root.metadata().is_ok_and(|m| !m.permissions().readonly())
}

#[cfg(unix)]
pub(crate) fn free_bytes(path: &Path) -> Option<u64> {
    use std::{ffi::CString, mem::MaybeUninit, os::unix::ffi::OsStrExt};
    let name = CString::new(path.as_os_str().as_bytes()).ok()?;
    let mut block = MaybeUninit::<libc::statvfs>::uninit();
    // SAFETY: name is NUL terminated. Only read the result after statvfs succeeds.
    let stats = unsafe {
        if libc::statvfs(name.as_ptr(), block.as_mut_ptr()) != 0 {
            return None;
        }
        block.assume_init()
    };
    (stats.f_bavail as u64).checked_mul(stats.f_frsize as u64)
}

#[cfg(windows)]
pub(crate) fn free_bytes(path: &Path) -> Option<u64> {
    use std::os::windows::ffi::OsStrExt;
    #[link(name = "kernel32")]
    extern "system" {
        fn GetDiskFreeSpaceExW(
            directory: *const u16,
            available: *mut u64,
            total: *mut u64,
            free: *mut u64,
        ) -> i32;
    }
    let name: Vec<_> = path.as_os_str().encode_wide().chain([0]).collect();
    let mut bytes = 0u64;
    // SAFETY: The directory is NUL terminated, the two unused outputs are optional.
    let ok = unsafe {
        GetDiskFreeSpaceExW(
            name.as_ptr(),
            &mut bytes,
            std::ptr::null_mut(),
            std::ptr::null_mut(),
        )
    };
    (ok != 0).then_some(bytes)
}

pub fn check_space(path: &Path, size: u64) -> Result<()> {
    if let Some(bytes) = free_bytes(path) {
        ensure!(
            bytes >= size,
            "Insufficient space on the selected drive. Need {} MiB, {} MiB available.",
            size.div_ceil(1 << 20),
            bytes >> 20
        );
    }
    Ok(())
}

fn choose(raw: &str) -> Result<()> {
    let _change = CHANGE.lock().unwrap();
    let _install = market::InstallGuard::acquire()?;
    ensure!(
        !catalog::busy(),
        "Wait for the current model download to finish."
    );
    let mut cfg = json!({"path":""});
    if !raw.is_empty() {
        ensure!(raw.len() <= 8192, "Model folder name is too long");
        let root = folder(raw, false)
            .context("Choose an existing model folder on the connected drive.")?;
        let internal = data().canonicalize()?;
        ensure!(
            root.parent().is_some()
                && root != home().canonicalize()?
                && !root.starts_with(&internal)
                && !internal.starts_with(&root),
            "Choose a dedicated model folder outside the app data folder."
        );
        ensure!(
            root.to_str().is_some(),
            "Choose a folder with a valid Unicode name"
        );
        fs::read_dir(&root).context("Cannot read the selected folder")?;
        let mark = root.join(MARKER);
        // Never change a user's directory permissions. Unmarked read-only
        // libraries support discovery but cannot become write targets.
        let id = if mark.try_exists()? || is_link(&mark) {
            marker(&root).context("Invalid model folder marker. Choose another folder.")?
        } else {
            match OpenOptions::new()
                .write(true)
                .create_new(true)
                .mode(0o600)
                .open(&mark)
            {
                Ok(mut file) => {
                    let id = hex_id(16);
                    if let Err(e) = file.write_all(id.as_bytes()).and_then(|_| file.sync_all()) {
                        let _ = fs::remove_file(mark);
                        return Err(e.into());
                    }
                    id
                }
                Err(e)
                    if matches!(
                        e.kind(),
                        io::ErrorKind::PermissionDenied | io::ErrorKind::ReadOnlyFilesystem
                    ) =>
                {
                    String::new()
                }
                Err(e) => return Err(e).context("Could not verify the selected model folder"),
            }
        };
        cfg = json!({"path":root, "id":id});
        connected(&cfg)?;
    }
    atomic(&settings(), &serde_json::to_vec(&cfg)?)?;
    *COPY.lock().unwrap() = V::Null;
    Ok(())
}

fn make_dir(path: &Path) -> io::Result<()> {
    let mut builder = fs::DirBuilder::new();
    #[cfg(unix)]
    {
        use std::os::unix::fs::DirBuilderExt;
        builder.mode(0o700);
    }
    builder.create(path)
}

pub fn writable_dir(name: &str) -> Result<PathBuf> {
    ensure!(
        matches!(
            name,
            "models" | "text-models" | "translation-pairs" | "translator-models"
        ),
        "Unknown model folder"
    );
    let cfg = config()?;
    if cfg.s("path").is_empty() {
        return private(data().join(name));
    }
    let root = connected(&cfg)?;
    ensure!(!cfg.s("id").is_empty() && writable(&root), READ_ONLY);
    let dir = root.join(name);
    if let Err(e) = make_dir(&dir) {
        if e.kind() != io::ErrorKind::AlreadyExists {
            return Err(e).context("Cannot create the model subfolder");
        }
    }
    ensure!(
        !is_link(&dir) && dir.is_dir() && dir.canonicalize()? == dir && writable(&dir),
        "The model subfolder must be a writable directory, not a link."
    );
    connected(&cfg)?;
    Ok(dir)
}

// Runtime setup may have taken minutes since the destination was chosen.
fn check_parent(dir: &Path) -> Result<()> {
    let cfg = config()?;
    if !cfg.s("path").is_empty() {
        let root = connected(&cfg)?;
        ensure!(
            dir.parent() == Some(root.as_path())
                && !cfg.s("id").is_empty()
                && !is_link(dir)
                && dir.canonicalize()? == dir,
            OFFLINE
        );
    }
    Ok(())
}

pub fn stage(dir: &Path) -> Result<PathBuf> {
    check_parent(dir)?;
    new_stage(dir)
}
fn new_stage(dir: &Path) -> Result<PathBuf> {
    let path = dir.join(format!(".hex-stage-{}", hex_id(16)));
    make_dir(&path).context("Cannot stage the model. Check drive permissions and free space.")?;
    Ok(path)
}

// No cross-device moves, no replacement of existing files. An exclusive rename
// works on removable filesystems that lack hard links, including Linux exFAT.
pub fn publish(staged: &Path, destination: &Path) -> Result<()> {
    check_parent(destination.parent().context("Missing model directory")?)?;
    publish_exclusive(staged, destination)
}
fn publish_exclusive(staged: &Path, destination: &Path) -> Result<()> {
    ensure!(
        !is_link(destination) && !destination.try_exists()?,
        "A model already exists at the destination."
    );
    ensure!(
        !is_link(staged) && (staged.is_file() || staged.is_dir()),
        "Invalid staged model"
    );
    #[cfg(any(target_os = "linux", target_os = "macos"))]
    {
        use std::{ffi::CString, os::unix::ffi::OsStrExt};
        let from = CString::new(staged.as_os_str().as_bytes())?;
        let to = CString::new(destination.as_os_str().as_bytes())?;
        // SAFETY: both paths are NUL-terminated, valid for this call and absolute.
        #[cfg(target_os = "linux")]
        let result = unsafe {
            libc::renameat2(
                libc::AT_FDCWD,
                from.as_ptr(),
                libc::AT_FDCWD,
                to.as_ptr(),
                libc::RENAME_NOREPLACE,
            )
        };
        #[cfg(target_os = "macos")]
        let result = unsafe { libc::renamex_np(from.as_ptr(), to.as_ptr(), libc::RENAME_EXCL) };
        if result == 0 {
            return Ok(());
        }
        let err = io::Error::last_os_error();
        if staged.is_file() && fs::hard_link(staged, destination).is_ok() {
            return Ok(());
        }
        Err(err).context(
            "Cannot finalize the model without overwriting an existing file. Check the drive.",
        )
    }
    #[cfg(windows)]
    {
        use std::os::windows::ffi::OsStrExt;
        #[link(name = "kernel32")]
        extern "system" {
            fn MoveFileW(existing: *const u16, new: *const u16) -> i32;
        }
        let wide = |p: &Path| p.as_os_str().encode_wide().chain([0]).collect::<Vec<_>>();
        let (from, to) = (wide(staged), wide(destination));
        // SAFETY: MoveFileW reads two live NUL-terminated strings. No replace flag.
        if unsafe { MoveFileW(from.as_ptr(), to.as_ptr()) } == 0 {
            return Err(io::Error::last_os_error().into());
        }
        Ok(())
    }
    #[cfg(not(any(target_os = "linux", target_os = "macos", windows)))]
    Ok(fs::hard_link(staged, destination)?)
}

pub fn summary() -> V {
    let Ok(cfg) = config() else {
        return json!({"path":"","available":false,"writable":false,"error":"Reset model storage in AI Market."});
    };
    let (available, can_write) = if cfg.s("path").is_empty() {
        (true, writable(&data()))
    } else {
        let root = connected(&cfg);
        (
            root.is_ok(),
            !cfg.s("id").is_empty() && root.is_ok_and(|root| writable(&root)),
        )
    };
    let error = if !available {
        OFFLINE
    } else if !can_write {
        READ_ONLY
    } else {
        ""
    };
    json!({"path":cfg["path"], "available":available,"writable":can_write,"error":error})
}

struct Local {
    kind: &'static str,
    path: PathBuf,
    size: u64,
}

// Copy only single files in Hex Helper's own download folders. Third-party
// caches, symlinks, app bundles, runtime files and private data stay untouched.
fn local_files() -> Vec<Local> {
    let mut files = vec![];
    for kind in ["models", "text-models"] {
        let dir = data().join(kind);
        if is_link(&dir) {
            continue;
        }
        for entry in fs::read_dir(dir).into_iter().flatten().flatten() {
            if !entry.file_type().is_ok_and(|t| t.is_file()) {
                continue;
            }
            let path = entry.path();
            let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
                continue;
            };
            if name.starts_with('.') || is_link(&path) {
                continue;
            }
            let supported = if kind == "models" {
                media::ggml(&path)
            } else {
                catalog::single_model(name) && catalog::gguf(&path) && !catalog::patch_file(&path)
            };
            if supported {
                if let Ok(meta) = path.metadata() {
                    files.push(Local {
                        kind,
                        path,
                        size: meta.len(),
                    });
                }
            }
        }
    }
    files.sort_by(|a, b| a.path.cmp(&b.path));
    files
}

fn check_cancel() -> Result<()> {
    ensure!(!CANCEL.load(SeqCst), "Cancelled");
    Ok(())
}

fn stream(
    path: &Path,
    mut output: impl Write,
    length: u64,
    progress: Option<u64>,
) -> Result<ring::digest::Digest> {
    use ring::digest::{Context, SHA256};
    ensure!(!is_link(path) && path.is_file(), "Invalid model file");
    let mut input = File::open(path)?;
    let mut hash = Context::new(&SHA256);
    let mut buf = vec![0; 512 * 1024];
    let mut count = 0u64;
    loop {
        check_cancel()?;
        let n = input.read(&mut buf)?;
        if n == 0 {
            break;
        }
        count += n as u64;
        ensure!(count <= length, "Model changed during copy.");
        output.write_all(&buf[..n])?;
        hash.update(&buf[..n]);
        if let Some(base) = progress {
            COPY.lock().unwrap()["received"] = json!(base + count);
        }
    }
    ensure!(count == length, "Incomplete model copy.");
    Ok(hash.finish())
}

fn copy_models(files: Vec<Local>) -> Result<()> {
    let mut offset = 0;
    for file in files {
        check_cancel()?;
        let dir = writable_dir(file.kind)?;
        let dest = dir.join(file.path.file_name().unwrap());
        let conflict = || {
            anyhow!(
                "Different file at {}. Original and destination left unchanged.",
                dest.display()
            )
        };
        let field = if dest.try_exists()? || is_link(&dest) {
            if is_link(&dest) || !dest.is_file() || dest.metadata()?.len() != file.size {
                return Err(conflict());
            }
            let src = stream(&file.path, io::sink(), file.size, Some(offset))?;
            if stream(&dest, io::sink(), file.size, None)?.as_ref() != src.as_ref() {
                return Err(conflict());
            }
            "skipped"
        } else {
            check_space(&dir, file.size)?;
            let tmp = market::Stage(stage(&dir)?);
            let path = tmp.0.join("weights.partial");
            let mut out = OpenOptions::new()
                .create_new(true)
                .write(true)
                .mode(0o600)
                .open(&path)?;
            let src = stream(&file.path, &mut out, file.size, Some(offset))?;
            out.sync_all()?;
            drop(out);
            ensure!(
                stream(&path, io::sink(), file.size, None)?.as_ref() == src.as_ref(),
                "Could not verify the copied model. Original left unchanged."
            );
            check_cancel()?;
            publish(&path, &dest)?;
            "copied"
        };
        let mut state = COPY.lock().unwrap();
        state[field] = json!(state.n(field) + 1);
        offset += file.size;
    }
    Ok(())
}

fn begin_copy(files: Vec<Local>) -> Result<()> {
    let guard = market::InstallGuard::acquire()?;
    let cfg = config()?;
    ensure!(!cfg.s("path").is_empty(), "Choose a model folder first.");
    ensure!(
        writable(&connected(&cfg)?) && !cfg.s("id").is_empty(),
        READ_ONLY
    );
    ensure!(
        !files.is_empty(),
        "No local Whisper or GGUF downloads to copy."
    );
    CANCEL.store(false, SeqCst);
    *COPY.lock().unwrap() = json!({"running":true,"received":0,"size":files.iter().map(|f| f.size).sum::<u64>(),
        "copied":0,"skipped":0,"cancelled":false,"error":""});
    let started = thread::Builder::new()
        .name("model-copy".into())
        .spawn(move || {
            let result = copy_models(files);
            let mut state = COPY.lock().unwrap();
            state["running"] = json!(false);
            if let Err(e) = result {
                if CANCEL.load(SeqCst) {
                    state["cancelled"] = json!(true);
                } else {
                    state["error"] = json!(plain(&e.to_string(), 300));
                }
            }
            drop(guard);
        });
    if let Err(e) = started {
        *COPY.lock().unwrap() = V::Null;
        return Err(e.into());
    }
    Ok(())
}

pub fn handle(a: &V) -> Result<V> {
    match a.req("action")? {
        "set" => choose(
            a["path"]
                .as_str()
                .context("Specify a model folder or reset to default.")?,
        )?,
        "copy" => begin_copy(local_files())?,
        "cancel" => {
            if COPY.lock().unwrap().yes("running") {
                CANCEL.store(true, SeqCst);
            }
        }
        "status" => (),
        _ => bail!("Unknown model storage operation"),
    }
    let files = local_files();
    let mut status = summary();
    if status.yes("available") {
        let path = if status.s("path").is_empty() {
            data()
        } else {
            PathBuf::from(status.s("path"))
        };
        status["freeBytes"] = json!(free_bytes(&path));
    }
    status["defaultPath"] = json!(data());
    status["localCount"] = json!(files.len());
    status["localBytes"] = json!(files.iter().map(|f| f.size).sum::<u64>());
    let state = COPY.lock().unwrap();
    status["copy"] = if state.is_null() {
        json!({"running":false})
    } else {
        state.clone()
    };
    Ok(status)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn refuses_oversized_downloads_before_creating_a_file() {
        let dir = env::temp_dir();
        assert!(free_bytes(&dir).is_some());
        assert!(check_space(&dir, 1).is_ok());
        assert!(check_space(&dir, u64::MAX).is_err());
    }
    #[test]
    fn exclusive_publication_keeps_files_and_directories_intact() {
        let base = market::Stage(new_stage(&env::temp_dir()).unwrap());
        for folder in [true, false] {
            let dir = new_stage(&base.0).unwrap();
            let from = dir.join("from");
            let to = dir.join("to");
            if folder {
                fs::create_dir(&from).unwrap()
            } else {
                fs::write(&from, "original").unwrap()
            }
            publish_exclusive(&from, &to).unwrap();
            fs::write(&from, "replacement").unwrap();
            assert!(publish_exclusive(&from, &to).is_err());
            if folder {
                assert!(to.is_dir())
            } else {
                assert_eq!(fs::read(&to).unwrap(), b"original")
            }
        }
    }

    #[test]
    fn missing_marker_blocks_a_different_volume_at_the_same_path() {
        let tmp = market::Stage(new_stage(&env::temp_dir()).unwrap().canonicalize().unwrap());
        let id = hex_id(16);
        let cfg = json!({"path":tmp.0, "id":id});
        assert!(connected(&cfg).is_err());
        fs::write(tmp.0.join(MARKER), &id).unwrap();
        assert_eq!(connected(&cfg).unwrap(), tmp.0);
        fs::write(tmp.0.join(MARKER), hex_id(16)).unwrap();
        assert!(connected(&cfg).is_err());
    }
}
