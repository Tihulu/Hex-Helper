// SPDX-License-Identifier: AGPL-3.0-only
//! Desktop identity, icons and private application-window launcher.
use crate::common::*;
use base64::engine::general_purpose::STANDARD;

#[cfg(target_os = "linux")]
pub const ID: &str = "io.github.Tihulu.HexHelper";
const SVG: &str = include_str!("../ui/icon.svg");

pub fn write_icon(path: &Path, large: bool) -> Result<()> {
    let encoded = if large {
        include_str!("../ui/icon-512.png.b64")
    } else {
        include_str!("../ui/icon-256.png.b64")
    };
    atomic(path, &STANDARD.decode(encoded.trim())?)
}

#[cfg(target_os = "linux")]
fn desktop_exec(path: &Path) -> Result<String> {
    let path=path.to_str().context("Unsupported launcher path")?;
    ensure!(path.starts_with('/') && !path.chars().any(|c| matches!(c,'\n'|'\r'|'\t')), "Use an absolute launcher path");
    let mut result=String::new();
    for c in path.chars() {
        match c {
            '\\' => result.push_str("\\\\\\\\"),
            '"'|'$'|'`' => {result.push_str("\\\\");result.push(c);}
            '%' => result.push_str("%%"),
            _ => result.push(c),
        }
    }
    Ok(result)
}

#[cfg(target_os = "linux")]
pub fn entry(launcher: &Path) -> Result<String> {
    let exec=desktop_exec(launcher)?;
    Ok(format!("[Desktop Entry]\n# Managed by Jarvis Hex Helper\nType=Application\nName=Hex Helper\nGenericName=Live Transcription\nGenericName[tr]=Canlı Altyazı ve Ses Notları\nComment=Turn speech into live captions, presentations and reports\nComment[tr]=Konuşmayı canlı altyazıya, sunuma ve rapora dönüştür\nExec=\"{exec}\" gui\nIcon={ID}\nTerminal=false\nStartupNotify=true\nStartupWMClass={ID}\nCategories=AudioVideo;Audio;\nKeywords=Jarvis;dictation;transcription;voice;MCP;OpenCode;\n"))
}

#[cfg(target_os = "linux")]
pub fn install_icons() -> Result<()> {
    for (size,ext) in [("scalable","svg"),("256x256","png"),("512x512","png")] {
        let dir=share().join("icons/hicolor").join(size).join("apps");
        fs::create_dir_all(&dir)?;
        let p=dir.join(format!("{ID}.{ext}"));
        ensure!(!p.is_symlink(),"Unsafe icon path");
        if ext=="svg" {atomic(&p,SVG.as_bytes())?;} else {write_icon(&p,size=="512x512")?;}
        fs::set_permissions(&p,fs::Permissions::from_mode(0o644))?;
    }
    Ok(())
}

#[cfg(target_os = "linux")]
fn file_uri(path: &Path) -> String {
    let mut url=String::from("file://");
    for b in path.to_string_lossy().bytes() {
        if b.is_ascii_alphanumeric() || matches!(b,b'/'|b'-'|b'_'|b'.'|b'~') {url.push(b as char);}
        else {url.push_str(&format!("%{b:02X}"));}
    }
    url
}

fn launch_page(file: &Path, url: &str) -> Result<()> {
    let icon=STANDARD.encode(SVG.as_bytes());
    atomic(file, format!(r#"<!doctype html><meta charset="utf-8"><meta name="referrer" content="no-referrer"><link rel="icon" href="data:image/svg+xml;base64,{icon}"><meta http-equiv="refresh" content="0;url={url}"><title>Hex Helper</title>"#).as_bytes())
}

#[cfg(target_os = "linux")]
fn flags(cmd: &mut Command, profile: &Path, link: &str) {
    // Separate profile: a running normal browser cannot swallow --class.
    // The two Linux window identities must match the installed desktop file.
    cmd.arg(format!("--class={ID}"))
        .arg(format!("--name={ID}"))
        .arg(format!("--user-data-dir={}",profile.display()))
        .arg("--no-first-run")
        .arg("--no-default-browser-check")
        .arg("--disable-background-mode")
        .arg(format!("--app={link}"))
        .arg("--window-size=1280,840");
}

#[cfg(target_os = "linux")]
fn flatpak_browser(url: &str) -> Result<bool> {
    let Some(flatpak)=exe("flatpak") else {return Ok(false)};
    for id in ["com.brave.Browser","org.chromium.Chromium","com.google.Chrome"] {
        let exists=Command::new(&flatpak).args(["info",id]).stdout(Stdio::null()).stderr(Stdio::null()).status().is_ok_and(|s|s.success());
        if !exists {continue}
        // Both the app and host can read only this app-specific private folder.
        // Never put the engine bearer token in a process argument or grant home access.
        let root=home().join(".var/app").join(id);

        let root=private(root)?;
        let app_data=private(root.join("data"))?;
        let store=private(app_data.join("hex-helper-desktop"))?;
        atomic(&store.join(".hex-helper"),b"Jarvis Hex Helper")?;
        let file=store.join("open.html");
        launch_page(&file,url)?;
        let profile=private(store.join("profile"))?;
        let mut cmd=Command::new(&flatpak);
        cmd.args(["run",id]);
        flags(&mut cmd,&profile,&file_uri(&file));
        spawn_background(&mut cmd)?;
        return Ok(true)
    }
    Ok(false)
}

pub fn open() -> Result<()> {
    crate::launch(true)?;
    let info=read_json(&crate::server::discovery())?;
    let file=run().join("open.html");
    let url=format!("http://127.0.0.1:{}/#{}", port(&info)?, check_key(info.req("token")?)?);
    launch_page(&file,&url)?;
    #[cfg(target_os = "linux")]
    {
        let link=file_uri(&file);
        let preference=env::var("HEX_HELPER_BROWSER").unwrap_or_default();
        if preference=="native" || (preference.is_empty() && (env::var_os("WAYLAND_DISPLAY").is_some() || env::var_os("DISPLAY").is_some())) {
            match crate::native_window::open(&url) {
                Ok(()) => return Ok(()),
                Err(e) if preference=="native" => return Err(e),
                Err(e) => eprintln!("Native desktop unavailable; using browser window: {e}"),
            }
        }
        if preference=="flatpak" {
            ensure!(flatpak_browser(&url)?,"No supported Flatpak browser found");
            return Ok(())
        }
        if preference!="default" {
            if let Some(app)=["brave-browser","brave-browser-stable","google-chrome","google-chrome-stable","chromium","chromium-browser"].iter().find_map(|s|exe(s)) {
                let profile=private(data().join("desktop-ui-profile"))?;
                let mut cmd=Command::new(app);
                flags(&mut cmd,&profile,&link);
                return spawn_background(&mut cmd)
            }
            if flatpak_browser(&url)? {return Ok(())}
        }
        open_default(link)
    }
    #[cfg(not(target_os = "linux"))]
    open_default(&file)
}

#[cfg(test)]
mod tests {
    #[test]
    #[cfg(target_os = "linux")]
    fn identity_and_escaping() {
        use super::*;
        let content=entry(Path::new("/home/test space/100%/hex-helper")).unwrap();
        assert!(content.contains("Exec=\"/home/test space/100%%/hex-helper\" gui"));
        assert!(content.contains(&format!("StartupWMClass={ID}")));
        assert!(content.contains(&format!("Icon={ID}")));
        let mut cmd=Command::new("chromium");
        flags(&mut cmd,Path::new("/tmp/a b"),"file:///tmp/open.html");
        let args=cmd.get_args().map(|x|x.to_string_lossy().to_string()).collect::<Vec<_>>();
        assert!(args.contains(&format!("--class={ID}")));
        assert!(args.contains(&"--user-data-dir=/tmp/a b".to_owned()));
        assert_eq!(file_uri(Path::new("/tmp/ığ #?%")),"file:///tmp/%C4%B1%C4%9F%20%23%3F%25");
    }
}
