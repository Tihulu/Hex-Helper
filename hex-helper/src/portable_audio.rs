// SPDX-License-Identifier: AGPL-3.0-only
//! Enumerating sources never starts a ScreenCaptureKit or WASAPI stream.
#[cfg(target_os = "macos")]
fn system_helper() -> Option<std::path::PathBuf> {
    let path = crate::common::mac_contents()?.join("Helpers/hex-system-audio");
    crate::common::executable(&path).then_some(path)
}
use crate::common::*;
#[cfg(windows)]
fn wasapi_helper() -> Option<PathBuf> {
    // Load only the copy shipped alongside this executable, never from cwd.
    let path = env::current_exe().ok()?.parent()?.join("runtimes/hex-wasapi.exe");
    executable(&path).then_some(path)
}

#[cfg(any(windows, test))]
fn wasapi_devices(raw: &str, fallback: (Vec<V>, Vec<V>)) -> (Vec<V>, Vec<V>) {
    let (mut mics, mut monitors) = (vec![], vec![]);
    // Each line contains a stable WASAPI ID and a tab-separated UTF-8 name.
    // Use endpoint direction, never a guess based on a localized device name.
    for line in raw.lines() {
        let Some((id, name)) = line.split_once('\t') else {
            continue;
        };
        if name.trim().is_empty() || line.chars().any(|c| c.is_control() && c != '\t') {
            continue;
        }
        let is = |kind: &str| {
            id == kind || id.strip_prefix(kind)
                .and_then(|tail| tail.strip_prefix(':'))
                .is_some_and(|key| !key.is_empty())
        };
        let entry = json!({"id":id, "name":format!("WASAPI · {}", plain(name, 240))});
        if is("wasapi:mic") {
            mics.push(entry);
        } else if is("wasapi:system") {
            monitors.push(entry);
        }
    }
    // Keep saved DirectShow IDs selectable, including if native discovery fails.
    mics.extend(fallback.0);
    monitors.extend(fallback.1);
    (mics, monitors)
}

fn parse(raw: &str, mac: bool) -> (Vec<V>, Vec<V>) {
    let mut mics = vec![];
    let mut monitors = vec![];
    let av = regex::Regex::new(r"\[(\d+)\]\s+(.+)$").unwrap();
    let ds = regex::Regex::new(r#""([^"]+)"\s+\(audio\)"#).unwrap();
    let mut sound = false;
    for line in raw.lines() {
        let (id, name) = if mac {
            if line.contains("AVFoundation audio devices:") {
                sound = true;
                continue;
            }
            if line.contains("AVFoundation video devices:") {
                sound = false;
                continue;
            }
            if !sound {
                continue;
            }
            let Some(cap) = av.captures(line) else {
                continue;
            };
            (format!("av:{}", &cap[1]), cap[2].split("  [uid:").next().unwrap_or_default().trim().to_owned())
        } else {
            let Some(cap) = ds.captures(line) else {
                continue;
            };
            (format!("ds:{}", &cap[1]), cap[1].to_owned())
        };
        let lower = name.to_lowercase();
        let entry = json!({"id":id,"name":name});
        if [
            "stereo mix",
            "stereomix",
            "blackhole",
            "loopback",
            "cable output",
            "what u hear",
            "soundflower",
            "monitor of",
            "stereo karışımı",
        ]
        .iter()
        .any(|tag| lower.contains(tag))
        {
            monitors.push(entry)
        } else {
            mics.push(entry)
        }
    }
    (mics, monitors)
}
#[cfg(not(target_os = "linux"))]
pub fn devices() -> V {
    let mac = cfg!(target_os = "macos");
    let source = if mac { "avfoundation" } else { "dshow" };
    let log = exe("ffmpeg")
        .and_then(|path| {
            let mut cmd = Command::new(path);
            cmd.args([
                "-nostdin",
                "-hide_banner",
                "-f",
                source,
                "-list_devices",
                "true",
                "-i",
                if mac { "" } else { "dummy" },
            ]);
            command(&mut cmd, 8, None).ok().map(|(_, _, err)| err)
        })
        .unwrap_or_default();
    let (mics, monitors) = parse(&log, mac);
    #[cfg(windows)]
    let (mics, monitors) = {
        let listing = wasapi_helper()
            .and_then(|path| output(Command::new(path).arg("--list"), 5).ok())
            .unwrap_or_default();
        wasapi_devices(&listing, (mics, monitors))
    };
    #[cfg(target_os = "macos")]
    let monitors = {
        let mut available = monitors;
        if system_helper().is_some() {
            available.insert(0, json!({"id":"mac:system","name":"macOS · System audio (ScreenCaptureKit)"}));
        }
        available
    };
    let default = mics.first().map(|v| v.s("id")).unwrap_or_default();
    let monitor = monitors.first().map(|v| v.s("id")).unwrap_or_default();
    let error = if mics.is_empty() && monitors.is_empty() {
        if cfg!(windows) {
            "Check Windows sound devices, microphone access and the extracted runtimes folder. DirectShow needs FFmpeg."
        } else {
            "Install FFmpeg and allow microphone access. Browser video captions work independently."
        }
    } else {
        ""
    };
    json!({"devices":mics,"monitors":monitors,"default":default,"monitor":monitor,"error":error,"cli":crate::media::hex().is_some(),"api":crate::media::api().exists()})
}
#[cfg(not(target_os = "linux"))]
pub fn input(id: &str) -> Result<Command> {
    #[cfg(windows)]
    if id.starts_with("wasapi:") {
        let path = wasapi_helper().context("Extract the entire Windows ZIP, including runtimes/hex-wasapi.exe")?;
        let mut command = Command::new(path);
        command.args(["--capture", id]);
        return Ok(command);
    }
    #[cfg(target_os = "macos")]
    if id == "mac:system" {
        let mut command = Command::new(system_helper().context("System audio helper unavailable")?);
        command.arg("--capture");
        return Ok(command);
    }
    let mut c = Command::new(exe("ffmpeg").context("Install FFmpeg")?);
    c.args(["-nostdin", "-hide_banner", "-loglevel", "error"]);
    if let Some(index) = id.strip_prefix("av:") {
        c.args(["-f", "avfoundation", "-i", &format!(":{index}")]);
    } else {
        let name = id.strip_prefix("ds:").context("Select a microphone")?;
        c.args(["-f", "dshow", "-i", &format!("audio={name}")]);
    }
    c.args(["-vn", "-ac", "1", "-ar", "16000", "-f", "s16le", "pipe:1"]);
    Ok(c)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn wasapi_routes_by_endpoint_and_keeps_directshow() {
        let fallback = parse("\"USB mic\" (audio)\n\"Stereo Mix\" (audio)", false);
        let raw = concat!(
            "wasapi:mic\tDefault: Mikrofon\r\n",
            "wasapi:mic:{1}\tLoopback named input\r\n",
            "wasapi:system\tDefault: Hoparlör\r\n",
            "wasapi:system:{2}\tKulaklık\r\n",
            "wasapi:systemNotValid\tignored\nwasapi:mic:\tignored\nmalformed\n"
        );
        let (mics, monitors) = wasapi_devices(raw, fallback.clone());
        assert_eq!(mics.len(), 3);
        assert_eq!(monitors.len(), 3);
        assert_eq!(mics[0]["id"], "wasapi:mic");
        assert_eq!(mics[1]["id"], "wasapi:mic:{1}");
        assert_eq!(mics[2]["id"], "ds:USB mic");
        assert_eq!(monitors[0]["id"], "wasapi:system");
        assert_eq!(monitors[1]["name"], "WASAPI · Kulaklık");
        assert_eq!(monitors[2]["id"], "ds:Stereo Mix");
        assert_eq!(wasapi_devices("", fallback.clone()), fallback);
    }

    #[test]
    fn capture_sources() {
        let (audio,mix)=parse("AVFoundation video devices:\n[0] Camera\nAVFoundation audio devices:\n[1] USB mic  [uid:123] [serial:456]\n[2] BlackHole 2ch",true);
        assert_eq!(audio.len(), 1);
        assert_eq!(audio[0]["id"], "av:1");
        assert_eq!(audio[0]["name"], "USB mic");
        assert_eq!(mix.len(), 1);
        let (audio,mix)=parse("[dshow] \"HD video\" (video)\n[dshow] \"Capture\" (audio)\n[dshow] \"Stereo Mix\" (audio)",false);
        assert_eq!(audio.len(), 1);
        assert_eq!(audio[0]["id"], "ds:Capture");
        assert_eq!(mix.len(), 1);
    }
}
