// SPDX-License-Identifier: AGPL-3.0-only
//! Extract only data files from checksum-verified Argos packages.
use crate::common::*;
use zip::ZipArchive;

const LIMIT: u64 = 1_000_000_000;
pub fn extract(archive: &Path, dest: &Path, pair: &str) -> Result<()> {
    let mut zip=ZipArchive::new(File::open(archive)?)?;
    ensure!(zip.len()<=4096,"Unexpected number of package entries");
    let mut remaining=LIMIT;
    fs::create_dir(dest)?;
    let mut root=None::<String>;
    for i in 0..zip.len() {
        let mut item=zip.by_index(i)?;
        remaining=remaining.checked_sub(item.size()).context("Unexpected language package size")?;
        let name=item.name().trim_end_matches('/');
        let parts=name.split('/').collect::<Vec<_>>();
        ensure!(!parts.iter().any(|s|s.is_empty() || matches!(*s,"."|"..") || s.contains(['\\',':','\0'])),"Unsafe language package path");
        if let Some(prefix)=&root {
            ensure!(prefix==parts[0],"Mixed package roots");
        } else {root=Some(parts[0].to_owned());}
        let mode=item.unix_mode().unwrap_or(0)&0o170000;
        ensure!(matches!(mode,0|0o100000|0o040000),"Unsafe language package member");
        if parts.len()<2 || item.is_dir() || parts[1]=="stanza" {continue;}
        if !matches!(parts[1],"model"|"metadata.json"|"sentencepiece.model"|"README.md"|"LICENSE"){continue;}
        if parts[1]!="model" {ensure!(parts.len()==2,"Unexpected nested language package member");}
        let path=parts[1..].iter().fold(dest.to_path_buf(),|p,part|p.join(part));
        fs::create_dir_all(path.parent().context("Missing archive destination")?)?;
        let mut out=OpenOptions::new().write(true).create_new(true).open(path)?;
        let size=item.size();
        let copied=io::copy(&mut item.by_ref().take(size+1),&mut out)?;
        ensure!(copied==size,"Invalid language package member size");
    }
    let meta=read_json(&dest.join("metadata.json"))?;
    ensure!(format!("{}-{}",meta.req("from_code")?,meta.req("to_code")?)==pair,"Wrong language pair");
    ensure!(dest.join("sentencepiece.model").is_file() && dest.join("model/model.bin").is_file(),"Incomplete language model");
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use zip::{write::FileOptions,CompressionMethod,ZipWriter};
    #[test]
    fn verified_deflated_pair_and_traversal() {
        let dir=env::temp_dir().join(format!("hex-pair-test-{}",hex_id(8)));
        fs::create_dir(&dir).unwrap();
        let archive=dir.join("pair.zip");
        let write=|extra:Option<&str>| {
            let mut w=ZipWriter::new(File::create(&archive).unwrap());
            let opts=FileOptions::default().compression_method(CompressionMethod::Deflated);
            for (p,data) in [("pkg/metadata.json",r#"{"from_code":"tr","to_code":"en"}"#),("pkg/model/model.bin","model"),("pkg/sentencepiece.model","tokenizer"),("pkg/stanza/ignored","ignored")] {
                w.start_file(p,opts).unwrap();w.write_all(data.as_bytes()).unwrap();
            }
            if let Some(path)=extra {w.start_file(path,opts).unwrap();w.write_all(b"bad").unwrap();}
            w.finish().unwrap();
        };
        write(None);
        extract(&archive,&dir.join("valid"),"tr-en").unwrap();
        assert_eq!(fs::read(dir.join("valid/model/model.bin")).unwrap(),b"model");
        assert!(!dir.join("valid/stanza").exists());
        assert!(extract(&archive,&dir.join("wrong"),"en-tr").is_err());
        write(Some("pkg/model/../../../escaped"));
        assert!(extract(&archive,&dir.join("unsafe"),"tr-en").is_err());
        assert!(!dir.join("escaped").exists());
        fs::remove_dir_all(dir).unwrap();
    }
}
