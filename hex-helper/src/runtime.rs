// SPDX-License-Identifier: AGPL-3.0-only
//! Rust-owned installation of private Python ML environments. Python remains
//! the inference ABI for third-party model libraries, not the installer.
use crate::common::*;

pub fn interpreter(root: &Path) -> PathBuf {
    root.join(if cfg!(windows) { "Scripts/python.exe" } else { "bin/python3" })
}

// A worker's pipes carry UTF-8 JSON, independent of the Windows ANSI code page.
// The Media Center entry points need their own package on PYTHONPATH.
pub fn media_worker(root: &Path, home: &Path, package: &Path) -> Command {
    let mut cmd = Command::new(interpreter(root));
    cmd.args(["-B", "-X", "utf8", "-u"])
        .current_dir(package)
        .env("HOME", home)
        .env("PYTHONPATH", package)
        .env("PYTHONIOENCODING", "utf-8")
        .env("HF_HUB_OFFLINE", "1")
        .env("TRANSFORMERS_OFFLINE", "1");
    #[cfg(windows)]
    cmd.env("USERPROFILE", home);
    cmd
}

#[cfg(windows)]
fn windows_pythons() -> Vec<PathBuf> {
    // The python.org installer can leave PATH untouched. Check standard,
    // version-specific locations without launching a Store or install manager.
    let mut paths: Vec<_> = ["python3", "python", "python3.12", "python3.11", "python3.10"]
        .into_iter().filter_map(exe).collect();
    let mut bases = vec![share().join("Programs/Python")];
    if let Some(base) = env::var_os("ProgramFiles").map(PathBuf::from).filter(|p| p.is_absolute()) {
        bases.push(base);
    }
    for version in ["312", "311", "310", "313", "314"] {
        for base in &bases {
            paths.push(base.join(format!("Python{version}/python.exe")));
        }
    }
    let mut seen = std::collections::HashSet::new();
    paths.retain(|p| p.is_absolute() && seen.insert(p.clone()) && executable(p));
    paths
}

#[cfg(any(windows, test))]
fn choose_windows_python(
    paths: Vec<PathBuf>,
    inspect: impl Fn(&Path) -> Option<u32>,
) -> Option<PathBuf> {
    // Prefer the versions with broad ML wheel coverage. Keep the first newer
    // interpreter as a fallback if no preferred interpreter is installed.
    let mut fallback = None;
    for path in paths {
        match inspect(&path) {
            Some(10..=12) => return Some(path),
            Some(13..) if fallback.is_none() => fallback = Some(path),
            _ => {}
        }
    }
    fallback
}

#[cfg(windows)]
fn system_python() -> Result<PathBuf> {
    choose_windows_python(windows_pythons(), |py| {
        let (rc, out, _) = command(Command::new(py).args([
            "-I", "-B", "-X", "utf8", "-c",
            "import sys,venv;print(sys.version_info.minor if sys.version_info.major==3 and sys.maxsize>2**32 else 0)",
        ]), 10, None).ok()?;
        (rc == 0).then(|| out.trim().parse().ok()).flatten()
    }).context("Install 64-bit Python 3.12 with venv from python.org and restart Hex Helper.")
}

// Explicit Enable checks installed interpreters before downloading packages.
// The reference is app-owned; no scripts are written into another app's venv.
fn candidates(root: &Path) -> Vec<PathBuf> {
    let mut list=vec![interpreter(root)];
    for (home,cfg) in crate::media::profiles() {
        for base in [home.join(".local/share/tihulu-tv-center"),PathBuf::from(cfg.s("model_dir"))] {
            for name in ["ai-runtime","cuda-faster-whisper","faster-whisper-runtime","translation-runtime",".venv","venv"] {
                list.push(interpreter(&base.join(name)));
            }
        }
    }
    for name in ["translation-runtime-v1","neural-runtime-v1","faster-whisper-runtime-v1"] {
        list.push(interpreter(&data().join(name)));
    }
    #[cfg(windows)]
    list.extend(windows_pythons());
    #[cfg(not(windows))]
    if let Some(py)=exe("python3").or_else(||exe("python")){list.push(py);}
    list.retain(|p|p.is_absolute()&&executable(p));
    list
}
pub fn selected(root: &Path) -> Option<PathBuf> {
    // A replacement is published only after the new private environment has
    // passed its import probe. Never execute arbitrary paths from this file.
    if let Ok(v) = read_json(&root.with_extension("repair.json")) {
        let id = v.s("id");
        if id.len() == 16 && id.bytes().all(|b| b.is_ascii_hexdigit()) {
            let dir = root.with_extension(format!("repair-{id}"));
            if !dir.is_symlink() && dir.join(".hex-ready").is_file() && executable(&interpreter(&dir)) {
                return Some(interpreter(&dir));
            }
        }
    }
    if root.join(".hex-ready").is_file() && executable(&interpreter(root)) {return Some(interpreter(root));}
    let reference=read_json(&root.with_extension("reuse.json")).ok()?;
    let py=PathBuf::from(reference.s("python"));
    // A symlinked venv interpreter must keep its original path for sys.prefix.
    candidates(root).into_iter().find(|p|*p==py)
}
fn probe(py:&Path, imports:&str)->bool {
    command(Command::new(py).args(["-I","-B","-X","utf8","-c",&format!("{imports};print('HEX_RUNTIME_OK')")]),60,None)
        .is_ok_and(|(rc,out,_)|rc==0 && out.lines().any(|line|line.trim()=="HEX_RUNTIME_OK"))
}
pub fn setup(root: &Path, packages: &[&str], imports: &str, timeout: u64) -> Result<()> {
    if selected(root).is_some(){return Ok(());}
    ensure!(!root.is_symlink(),"Runtime directory is a symbolic link");
    for py in candidates(root) {
        if probe(&py,imports) {
            if py==interpreter(root){atomic(&root.join(".hex-ready"),b"1")?;}
            else{atomic(&root.with_extension("reuse.json"),&serde_json::to_vec(&json!({"python":py}))?)?;}
            return Ok(());
        }
    }
    // Preserve incomplete environments while allowing an explicit retry.
    if root.exists(){fs::rename(root,root.with_extension(format!("incomplete-{}",hex_id(8))))?;}
    create_private(root, packages, imports, timeout)
}

// Explicit repair bypasses stale ready markers and shared Python environments.
// Do not move an active venv: script shebangs embed its original absolute path.
pub fn repair(root: &Path, packages: &[&str], imports: &str, timeout: u64) -> Result<V> {
    let id = hex_id(8);
    let dir = root.with_extension(format!("repair-{id}"));
    create_private(&dir, packages, imports, timeout)?;
    if let Err(e) = atomic(&root.with_extension("repair.json"), &serde_json::to_vec(&json!({"id":id}))?) {
        let _ = fs::remove_dir_all(&dir);
        return Err(e);
    }
    Ok(json!({"ready":true, "repaired":true}))
}

#[cfg(not(windows))]
fn system_python() -> Result<PathBuf> {
    let initial = exe("python3").or_else(|| exe("python")).context(if cfg!(target_os = "macos") {
        "This optional translation engine needs Python 3.12 with venv from python.org or Homebrew."
    } else {
        "Install Python 3 (with venv) first"
    })?;
    let version=command(Command::new(&initial).args(["-I","-c","import sys;print(sys.version_info.minor)"]),10,None).ok().and_then(|(_,out,_)|out.trim().parse::<u32>().ok());
    let system=if version.is_some_and(|v|!(10..=12).contains(&v)) {
        ["python3.12","python3.11","python3.10"].into_iter().find_map(exe).or_else(||["/usr/bin/python3.12","/usr/bin/python3.11","/usr/bin/python3.10"].into_iter().map(PathBuf::from).find(|p|executable(p))).unwrap_or(initial)
    }else{initial};
    Ok(system)
}

fn create_private(root: &Path, packages: &[&str], imports: &str, timeout: u64) -> Result<()> {
    let system = system_python()?;
    // The target stays at its final path. Venv scripts embed that path.
    fs::create_dir(root)?;
    let result=(||->Result<()>{
        let (rc,_,err)=command(Command::new(&system).args(["-I","-X","utf8","-m","venv","--without-pip"]).arg(root),120,None)?;
        ensure!(rc==0,"Could not create Python environment. {}",plain(err.lines().last().unwrap_or_default(),180));
        let py=interpreter(root);
        ensure!(executable(&py),"Python interpreter missing from the environment");
        let external_pip=command(Command::new(&system).args(["-I","-X","utf8","-m","pip","--python"]).arg(&py).arg("--version"),30,None).is_ok_and(|(rc,_,_)|rc==0);
        let mut pip=if external_pip {
            let mut cmd=Command::new(&system);cmd.args(["-I","-X","utf8","-m","pip","--python"]).arg(&py);cmd
        } else {
            let (rc,_,err)=command(Command::new(&py).args(["-I","-X","utf8","-m","ensurepip"]),90,None)?;
            ensure!(rc==0,"Install Python 3 with venv and pip. {}",plain(err.lines().last().unwrap_or_default(),180));
            let mut cmd=Command::new(&py);cmd.args(["-I","-X","utf8","-m","pip"]);cmd
        };
        pip.args(["--isolated","install","--no-input","--only-binary=:all:","--disable-pip-version-check"]).args(packages);
        let (rc,_,err)=command(&mut pip,timeout,None)?;
        ensure!(rc==0,"Package installation failed. {}",plain(err.lines().last().unwrap_or_default(),180));
        let (rc,_,err)=command(Command::new(&py).args(["-I","-X","utf8","-c",imports]),90,None)?;
        ensure!(rc==0,"Model libraries could not be imported. {}",plain(err.lines().last().unwrap_or_default(),180));
        atomic(&root.join(".hex-ready"),b"1")?;
        Ok(())
    })();
    if result.is_err(){let _=fs::remove_dir_all(root);}
    result
}

// Only previously verified, unselected Hex Helper repairs are eligible.
pub fn retired(remove:bool)->Result<V>{
    fn size(path:&Path)->u64 {
        fs::read_dir(path).into_iter().flatten().flatten().map(|e|{
            match e.file_type(){
                Ok(t) if t.is_dir()=>size(&e.path()),
                Ok(t) if t.is_file()=>e.metadata().map_or(0,|m|m.len()),
                _=>0,
            }
        }).sum()
    }
    let mut count=0;let mut bytes=0u64;
    for name in ["translation-runtime-v1","neural-runtime-v1"]{
        let root=data().join(name);
        let Ok(current)=read_json(&root.with_extension("repair.json")) else {continue};
        let active=current.s("id");
        if active.len()!=16 || !active.bytes().all(|c|c.is_ascii_hexdigit()) ||
            selected(&root)!=Some(interpreter(&root.with_extension(format!("repair-{active}")))){continue}
        for e in fs::read_dir(data())?.flatten(){
            let file=e.file_name();let file=file.to_string_lossy();
            let Some(id)=file.strip_prefix(&format!("{name}.repair-")) else {continue};
            if id==active || id.len()!=16 || !id.bytes().all(|c|c.is_ascii_hexdigit()) ||
                !e.file_type()?.is_dir() || !e.path().join(".hex-ready").is_file(){continue}
            count+=1;bytes+=size(&e.path());
            if remove {fs::remove_dir_all(e.path())?}
        }
    }
    Ok(json!({"count":count,"bytes":bytes}))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn windows_venv_selection_skips_broken_or_old_interpreters() {
        let choose = |names: &[&str]| {
            choose_windows_python(names.iter().copied().map(PathBuf::from).collect(), |path| {
                path.to_str()?.parse().ok()
            })
        };
        assert_eq!(choose(&["broken", "9", "13", "12"]), Some(PathBuf::from("12")));
        assert_eq!(choose(&["14", "13"]), Some(PathBuf::from("14")));
        assert_eq!(choose(&["broken", "0", "9"]), None);
    }

    #[test]
    fn media_worker_uses_the_profile_interpreter_and_utf8() {
        let home = env::temp_dir().join("Çağıl Test");
        let root = home.join("ai-runtime");
        let package = home.join("Media Center");
        let cmd = media_worker(&root, &home, &package);
        let expected = if cfg!(windows) { "Scripts/python.exe" } else { "bin/python3" };
        assert_eq!(Path::new(cmd.get_program()), root.join(expected));
        assert_eq!(cmd.get_current_dir(), Some(package.as_path()));
        assert!(cmd.get_args().any(|arg| arg == "utf8"));
        let vars: std::collections::HashMap<_,_> = cmd.get_envs()
            .filter_map(|(k, v)| Some((k.to_str()?, v?))).collect();
        assert_eq!(vars["HOME"], home.as_os_str());
        assert_eq!(vars["PYTHONPATH"], package.as_os_str());
        assert_eq!(vars["PYTHONIOENCODING"], "utf-8");
        #[cfg(windows)]
        assert_eq!(vars["USERPROFILE"], home.as_os_str());
    }
}
