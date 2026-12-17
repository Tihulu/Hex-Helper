// SPDX-License-Identifier: AGPL-3.0-only
//! Rust-owned installation of private Python ML environments. Python remains
//! the inference ABI for third-party model libraries, not the installer.
use crate::common::*;

pub fn interpreter(root: &Path) -> PathBuf {
    root.join(if cfg!(windows) { "Scripts/python.exe" } else { "bin/python3" })
}

pub fn setup(root: &Path, packages: &[&str], imports: &str, timeout: u64) -> Result<()> {
    ensure!(!root.exists() && !root.is_symlink(),"Incomplete model runtime. Move the existing folder aside and retry.");
    let system=exe("python3").or_else(||exe("python")).context("Install Python 3 (with venv) first")?;
    // The target stays at its final path. Venv scripts embed that path.
    fs::create_dir(root)?;
    let result=(||->Result<()>{
        let (rc,_,err)=command(Command::new(&system).args(["-I","-m","venv","--without-pip"]).arg(root),120,None)?;
        ensure!(rc==0,"Could not create Python environment. {}",plain(err.lines().last().unwrap_or_default(),180));
        let py=interpreter(root);
        ensure!(executable(&py),"Python interpreter missing from the environment");
        let external_pip=command(Command::new(&system).args(["-I","-m","pip","--python"]).arg(&py).arg("--version"),30,None).is_ok_and(|(rc,_,_)|rc==0);
        let mut pip=if external_pip {
            let mut cmd=Command::new(&system);cmd.args(["-I","-m","pip","--python"]).arg(&py);cmd
        } else {
            let (rc,_,err)=command(Command::new(&py).args(["-I","-m","ensurepip"]),90,None)?;
            ensure!(rc==0,"Install python3-venv or python3-pip. {}",plain(err.lines().last().unwrap_or_default(),180));
            let mut cmd=Command::new(&py);cmd.args(["-I","-m","pip"]);cmd
        };
        pip.args(["--isolated","install","--no-input","--only-binary=:all:","--disable-pip-version-check"]).args(packages);
        let (rc,_,err)=command(&mut pip,timeout,None)?;
        ensure!(rc==0,"Package installation failed. {}",plain(err.lines().last().unwrap_or_default(),180));
        let (rc,_,err)=command(Command::new(&py).args(["-I","-c",imports]),90,None)?;
        ensure!(rc==0,"Model libraries could not be imported. {}",plain(err.lines().last().unwrap_or_default(),180));
        atomic(&root.join(".hex-ready"),b"1")?;
        Ok(())
    })();
    if result.is_err(){let _=fs::remove_dir_all(root);}
    result
}
