// SPDX-License-Identifier: AGPL-3.0-only
fn main() {
    println!("cargo:rerun-if-changed=ui/icon-256.png.b64");
    #[cfg(windows)]
    {
        use base64::{engine::general_purpose::STANDARD, Engine};
        use std::{env,fs,path::PathBuf};
        let image=STANDARD.decode(include_str!("ui/icon-256.png.b64").trim()).expect("Embedded icon");
        // ICO header with a 256×256 PNG image, supported by current Windows.
        let mut ico=vec![0,0,1,0,1,0,0,0,0,0,1,0,32,0];
        ico.extend_from_slice(&(image.len() as u32).to_le_bytes());
        ico.extend_from_slice(&22u32.to_le_bytes());
        ico.extend_from_slice(&image);
        let path=PathBuf::from(env::var_os("OUT_DIR").unwrap()).join("hex-helper.ico");
        fs::write(&path,ico).expect("Write application icon");
        winresource::WindowsResource::new()
            .set_icon(path.to_str().expect("Icon path"))
            .set("ProductName","Hex Helper")
            .set("FileDescription","Hex Helper desktop studio")
            .compile().expect("Embed Hex Helper Windows resources");
    }
}
