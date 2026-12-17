// SPDX-License-Identifier: AGPL-3.0-only
//! Read a bounded set of Office parts in memory. Never unpack files to disk,
//! open a relationship target, or hand the archive to a desktop application.
use crate::common::*;
use base64::engine::general_purpose::STANDARD;
use std::io::Cursor;

pub fn read(a: &V) -> Result<V> {
    let encoded = a.req("data")?;
    ensure!(encoded.len() <= 2_800_000, "Choose a PPTX up to 2.1 MB");
    let bytes = STANDARD.decode(encoded).context("Invalid PPTX encoding")?;
    let mut zip = zip::ZipArchive::new(Cursor::new(bytes)).context("Invalid PPTX archive")?;
    ensure!(zip.len() <= 1024, "Too many parts in PPTX");
    let xml = regex::Regex::new(
        r"^ppt/(presentation\.xml|_rels/presentation\.xml\.rels|slides/slide[0-9]+\.xml|slides/_rels/slide[0-9]+\.xml\.rels|notesSlides/notesSlide[0-9]+\.xml)$"
    )?;
    let jpeg = regex::Regex::new(r"^ppt/media/photo[0-9]+\.jpg$")?;
    let mut parts = json!({});
    let mut remaining = 4_000_000;
    for i in 0..zip.len() {
        let entry = zip.by_index(i)?;
        let name = entry.name().to_owned();
        ensure!(!name.to_ascii_lowercase().ends_with("vbaproject.bin"), "Macros are unsupported");
        let photo = jpeg.is_match(&name);
        if !photo && !xml.is_match(&name) {
            continue;
        }
        ensure!(parts.get(&name).is_none(), "Duplicate PPTX part");
        if photo && entry.size() > 240_000 {
            continue;
        }
        let limit = remaining.min(if photo { 240_000 } else { 512_000 });
        let size = entry.size();
        ensure!(size <= limit, "PPTX content exceeds the import limit");
        let mut buf = Vec::new();
        entry.take(size + 1).read_to_end(&mut buf)?;
        ensure!(buf.len() as u64 == size, "Incorrect PPTX part size");
        remaining -= size;
        if photo {
            let item = json!({"data": STANDARD.encode(buf)});
            if let Some(valid) = crate::illustrations::validate(&item) {
                parts[&name] = valid;
            }
        } else {
            let text = String::from_utf8(buf).context("Expected UTF-8 Office XML")?;
            // No DTDs or processing instructions, apart from an XML declaration.
            let body = text.trim_start_matches('\u{feff}').trim_start();
            let body = body.strip_prefix("<?xml ").unwrap_or(body);
            ensure!(
                !body.contains("<!DOCTYPE") && !body.contains("<!ENTITY") && !body.contains("<?"),
                "Unsupported XML declaration in PPTX"
            );
            parts[&name] = V::String(text);
        }
    }
    ensure!(parts["ppt/presentation.xml"].is_string()
        && parts["ppt/_rels/presentation.xml.rels"].is_string(), "Missing PowerPoint presentation");
    Ok(parts)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn fixture(name: &str, content: &str) -> V {
        let mut z = zip::ZipWriter::new(Cursor::new(Vec::new()));
        for (path, data) in [
            ("ppt/presentation.xml", "<presentation/>"),
            ("ppt/_rels/presentation.xml.rels", "<Relationships/>"),
            (name, content),
        ] {
            z.start_file(path, zip::write::FileOptions::default()).unwrap();
            z.write_all(data.as_bytes()).unwrap();
        }
        json!({"data":STANDARD.encode(z.finish().unwrap().into_inner())})
    }

    #[test]
    fn only_reads_bounded_slide_parts() {
        let path = "ppt/slides/slide2.xml";
        assert_eq!(read(&fixture(path, "<sld/>")).unwrap()[path], "<sld/>");
        assert!(read(&fixture("ppt/slides/../other.xml", "unrelated")).unwrap()
            .get("ppt/slides/../other.xml").is_none());
        for body in ["<!DOCTYPE sld><sld/>", "<?xml-stylesheet href='x'?>", &"x".repeat(512_001)] {
            assert!(read(&fixture(path, body)).is_err());
        }
        assert!(read(&fixture("ppt/vbaProject.bin", "unsupported")).is_err());
        assert!(read(&fixture("ppt/presentation.xml", "duplicate")).is_err());
        assert!(read(&json!({"data":"x".repeat(2_800_001)})).is_err());
    }
}
