// SPDX-License-Identifier: AGPL-3.0-only
use crate::{
    common::*,
    layout::*,
    studio::{shorten, validate},
};
use std::io::Cursor;
use zip::{write::FileOptions, ZipWriter};
fn escape(t: &str) -> String {
    t.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}
type Archive = ZipWriter<Cursor<Vec<u8>>>;
fn put(z: &mut Archive, name: &str, text: &str) -> Result<()> {
    z.start_file(
        name,
        FileOptions::default().compression_method(zip::CompressionMethod::Stored),
    )?;
    z.write_all(text.as_bytes())?;
    Ok(())
}
fn archive(layout: &[(&str, &str)]) -> Result<Archive> {
    let mut z = ZipWriter::new(Cursor::new(vec![]));
    for (name, value) in layout {
        put(&mut z, name, value)?
    }
    Ok(z)
}
fn refs(s: &V) -> String {
    s["refs"]
        .rows()
        .iter()
        .map(|n| format!("[{n}]"))
        .chain(s["webRefs"].rows().iter().map(|n| format!("[W{n}]")))
        .collect::<Vec<_>>()
        .join(" ")
}
fn labels(d: &V) -> [&'static str; 4] {
    match d.s("lang") {
        "tr" => [
            "Özet",
            "Sonraki adımlar",
            "Kaynak satırları",
            "İnternet kaynakları",
        ],
        "de" => ["Überblick", "Nächste Schritte", "Textquellen", "Webquellen"],
        "es" => ["Resumen", "Próximos pasos", "Fuentes", "Referencias web"],
        "fr" => ["Résumé", "Prochaines étapes", "Sources", "Sources web"],
        _ => ["Summary", "Next steps", "Source passages", "Web sources"],
    }
}
fn parts(d: &V, evidence: bool) -> Vec<(&'static str, String)> {
    let l = labels(d);
    let mut items = vec![
        ("Title", d.s("title").to_owned()),
        ("Heading1", l[0].into()),
        ("Lead", d.s("summary").to_owned()),
    ];
    let mut cited = std::collections::BTreeSet::new();
    for (i, s) in d["sections"].rows().iter().enumerate() {
        items.push(("Heading1", format!("{:02}   {}", i + 1, s.s("title"))));
        let body = s.s("body");
        if !body.is_empty() {
            items.push(("Normal", body.to_owned()))
        }
        for p in s["points"].rows() {
            let t = p.as_str().unwrap_or_default();
            if !body.contains(t) {
                items.push(("Bullet", t.into()))
            }
        }
        if !refs(s).is_empty() {
            items.push(("Reference", refs(s)))
        }
        cited.extend(s["refs"].rows().iter().filter_map(|x| x.as_u64()));
    }
    if !d["actions"].rows().is_empty() {
        items.push(("Heading1", l[1].into()));
        for p in d["actions"].rows() {
            items.push(("Task", p.as_str().unwrap_or_default().into()))
        }
    }
    if !d["web"].rows().is_empty() {
        items.push(("Heading1", l[3].into()));
        for (i, w) in d["web"].rows().iter().enumerate() {
            items.push((
                "Reference",
                format!("[W{}] {}   {}", i + 1, w.s("title"), w.s("url")),
            ))
        }
    }
    if evidence && !cited.is_empty() {
        items.push(("Heading1", l[2].into()));
        for n in cited {
            items.push((
                "Reference",
                format!(
                    "[{n}] {}",
                    d["sources"][(n - 1) as usize].as_str().unwrap_or("")
                ),
            ))
        }
    }
    items
}
fn report(d: &V, ev: bool) -> Result<Vec<u8>> {
    let mut z = archive(DOC)?;
    let mut xml = String::from(DOC_START);
    for (style, t) in
        std::iter::once(("Brand", "HEX HELPER     /     JARVIS".into())).chain(parts(d, ev))
    {
        let prefix = match style {
            "Bullet" => "•   ",
            "Task" => "☐   ",
            _ => "",
        };
        let text = escape(&t).replace('\n', r#"</w:t><w:br/><w:t xml:space="preserve">"#);
        xml += &format!(
            r#"<w:p><w:pPr><w:pStyle w:val="{style}"/></w:pPr><w:r><w:t xml:space="preserve">{prefix}{text}</w:t></w:r></w:p>"#
        )
    }
    xml += DOC_END;
    put(&mut z, "word/document.xml", &xml)?;
    Ok(z.finish()?.into_inner())
}
fn rels(items: &[(&str, String)]) -> String {
    let mut s = String::from(
        r#"<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">"#,
    );
    for (i, (t, p)) in items.iter().enumerate() {
        s += &format!(
            r#"<Relationship Id="rId{}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/{t}" Target="{p}"/>"#,
            i + 1
        )
    }
    s + "</Relationships>"
}
fn rgb(c: &str) -> String {
    format!(r#"<a:solidFill><a:srgbClr val="{c}"/></a:solidFill>"#)
}

// Keep slide text, illustrations and Office's editable accent swatches in sync.
// Model-supplied values are IDs only. All colors and XML names are local.
struct Theme {
    name: &'static str,
    colors: [&'static str; 5], // background, foreground, accent, muted, rule
    concept: [&'static str; 4], // detail, connector, hub, hub label
    bands: [&'static str; 3], // comparison headings with white labels
}
impl Theme {
    fn named(id: &str) -> Self {
        match id {
            "paper" => Self {
                name: "Paper",
                colors: ["F8F5EC", "17263A", "1556A8", "4F6176", "DDE5EF"],
                concept: ["344D64", "237975", "134A56", "FFFFFF"],
                bands: ["124960", "286364", "305888"],
            },
            "forest" => Self {
                name: "Forest",
                colors: ["EEF3E7", "163327", "176141", "4C6656", "C6D9C6"],
                concept: ["315341", "176141", "176141", "FFFFFF"],
                bands: ["17523D", "804525", "425A27"],
            },
            "dusk" => Self {
                name: "Dusk",
                colors: ["241A32", "FFF1E3", "FFB181", "D1BFD9", "56425E"],
                concept: ["E8D5EA", "FFB181", "FFB181", "241A32"],
                bands: ["8B4233", "684582", "814461"],
            },
            "ocean" => Self {
                name: "Ocean",
                colors: ["06293E", "ECFBFF", "52DBE8", "ACD3DF", "205268"],
                concept: ["C3E5ED", "52DBE8", "52DBE8", "06293E"],
                bands: ["106775", "77562A", "28538F"],
            },
            _ => Self {
                name: "Ink",
                colors: ["101B26", "F2F6F5", "65E6C0", "9FB4C4", "243844"],
                concept: ["C4D7E2", "65E6C0", "65E6C0", "102734"],
                bands: ["205776", "14605E", "384F82"],
            },
        }
    }

    fn office_xml(&self) -> String {
        match self.name {
            "Ink" => return INK.to_owned(),
            "Paper" => return PAPER.to_owned(),
            _ => {}
        }
        let [bg, fg, accent, muted, rule] = self.colors;
        let [first, second, third] = self.bands;
        let (dark, light) = if self.name == "Forest" { (fg, bg) } else { (bg, fg) };
        // Reuse the Office font and shape templates, replacing only the
        // color scheme. A repeated RGB value can serve different roles.
        let (head, rest) = INK.split_once("<a:clrScheme ").expect("Office theme header");
        let (_, tail) = rest.split_once("</a:clrScheme>").expect("Office theme footer");
        let mut xml = format!(r#"{}<a:clrScheme name="{}">"#, head.replace("Jarvis", self.name), self.name);
        for (slot, color) in [
            ("dk1", dark), ("lt1", "FFFFFF"), ("dk2", first), ("lt2", light),
            ("accent1", accent), ("accent2", muted), ("accent3", rule),
            ("accent4", first), ("accent5", second), ("accent6", third),
            ("hlink", accent), ("folHlink", muted),
        ] {
            xml += &format!(r#"<a:{slot}><a:srgbClr val="{color}"/></a:{slot}>"#);
        }
        xml + "</a:clrScheme>" + tail
    }
}
struct Page {
    shapes: String,
    id: usize,
}
// Keep the exponent visible for very small and very large values.
// The notes include the unrounded data for each point.
fn chart_number(n: f64) -> String {
    let full = n.to_string();
    if full.len() <= 9 {
        return full;
    }
    if (1e-5..1e8).contains(&n.abs()) {
        let rounded = format!("{n:.5}");
        let trimmed = rounded.trim_end_matches('0').trim_end_matches('.');
        if trimmed.len() <= 9 {
            return trimmed.to_owned();
        }
    }
    format!("{n:.2e}")
}

// The exporter runs on machines without Office fonts. Estimate widths in
// hundredths of an em, allowing extra space for capitals and wide scripts.
fn advance(c: char) -> i32 {
    match c {
        ' ' | '.' | ',' | ':' | ';' | 'i' | 'l' | 'ı' | 'İ' | 'I' | '!' | '\'' => 30,
        'f' | 'j' | 't' | 'r' | '-' | '(' | ')' | '/' => 42,
        '0'..='9' => 53,
        'M' | 'W' | 'w' | 'm' | '%' | '@' | '…' => 96,
        '\u{300}'..='\u{36f}' => 0,
        c if c as u32 >= 0x2e80 => 104,
        c if c.is_uppercase() => 72,
        _ => 57,
    }
}
fn wrap_text(text: &str, width: i32) -> Vec<String> {
    let mut lines = vec![];
    let mut line = String::new();
    let mut used = 0;
    for word in text.split_whitespace() {
        let word_len = word.chars().map(advance).sum::<i32>();
        if !line.is_empty() && used + advance(' ') + word_len > width {
            lines.push(std::mem::take(&mut line));
            used = 0;
        }
        if !line.is_empty() {
            line.push(' ');
            used += advance(' ');
        }
        // Split only words which cannot fit on a line of their own.
        for ch in word.chars() {
            if used + advance(ch) > width && !line.is_empty() {
                lines.push(std::mem::take(&mut line));
                used = 0;
            }
            line.push(ch);
            used += advance(ch);
        }
    }
    if !line.is_empty() {
        lines.push(line);
    }
    lines
}
fn illustration_label(lang: &str) -> &'static str {
    match lang {
        "tr" => "Temsili örnek",
        "de" => "Beispieldaten",
        "es" => "Ejemplo ilustrativo",
        "fr" => "Exemple illustratif",
        _ => "Illustrative example",
    }
}

fn wide_visual(section: &V) -> bool {
    matches!(section["visual"].s("kind"), "concept" | "comparison")
        && (2..=6).contains(&section["visual"]["items"].rows().len())
}

impl Page {
    fn shape(&mut self, box_: [i32; 4], fill: &str, text: &str) {
        self.geometry(box_, fill, text, "rect", "Item")
    }
    fn geometry(&mut self, box_: [i32; 4], fill: &str, text: &str, preset: &str, name: &str) {
        self.id += 1;
        let id = self.id;
        let [x, y, w, h] = box_.map(|n| n * 12700);
        let bg = if fill.is_empty() {
            "<a:noFill/>".into()
        } else {
            rgb(fill)
        };
        let tx = (!text.is_empty() && fill.is_empty()) as u8;
        self.shapes += &format!(
            r#"<p:sp><p:nvSpPr><p:cNvPr id="{id}" name="{name} {id}"/><p:cNvSpPr txBox="{tx}"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="{x}" y="{y}"/><a:ext cx="{w}" cy="{h}"/></a:xfrm><a:prstGeom prst="{preset}"><a:avLst/></a:prstGeom>{bg}<a:ln><a:noFill/></a:ln></p:spPr>{text}</p:sp>"#
        )
    }
    fn center(&mut self, text: &str, rect: [i32; 4], size: i32, c: &str, bold: bool) {
        self.write_text(text, rect, size, c, bold, "ctr")
    }
    fn text(&mut self, text: &str, rect: [i32; 4], size: i32, c: &str, bold: bool) {
        self.write_text(text, rect, size, c, bold, "l")
    }
    fn write_text(&mut self, text: &str, rect: [i32; 4], size: i32, c: &str, bold: bool, align: &str) {
        self.shape(rect, "", &Self::text_xml(text, rect, size, c, bold, align))
    }
    fn text_xml(text: &str, rect: [i32; 4], mut size: i32, c: &str, bold: bool, align: &str) -> String {
        let mut lines;
        loop {
            let width = rect[2] * 100 / size;
            let max = ((rect[3] * 100 / (size * 124)) as usize).max(1);
            lines = wrap_text(text, width);
            if lines.len() <= max {
                break;
            }
            if size <= 14 {
                lines.truncate(max);
                let last = lines.last_mut().unwrap();
                while !last.is_empty() && last.chars().map(advance).sum::<i32>() + advance('…') > width {
                    last.pop();
                }
                last.push('…');
                break;
            }
            size -= 1;
        }
        let mut body = String::from(
            r#"<p:txBody><a:bodyPr wrap="none" anchor="ctr" lIns="0" rIns="0" tIns="0" bIns="0"><a:noAutofit/></a:bodyPr><a:lstStyle/>"#,
        );
        if lines.is_empty() {
            body += "<a:p/>"
        }
        for line in lines {
            body += &format!(
                r#"<a:p><a:pPr algn="{align}"><a:lnSpc><a:spcPts val="{}"/></a:lnSpc><a:buNone/></a:pPr><a:r><a:rPr sz="{}" b="{}">{}<a:latin typeface="Calibri"/></a:rPr><a:t>{}</a:t></a:r></a:p>"#,
                size * 118,
                size * 100,
                bold as i32,
                rgb(c),
                escape(&line)
            )
        }
        body += "</p:txBody>";
        body
    }
    fn connector(&mut self, from: (i32,i32), to: (i32,i32), c: &str, arrow: bool) {
        self.id += 1;
        let id = self.id;
        let ((x1, y1), (x2, y2)) = (from, to);
        let x = x1.min(x2) * 12700;
        let y = y1.min(y2) * 12700;
        let w = (x2-x1).abs() * 12700;
        let h = (y2-y1).abs() * 12700;
        let horizontal = (x2 < x1) as u8;
        let vertical = (y2 < y1) as u8;
        let end = if arrow { r#"<a:tailEnd type="triangle" w="lg" len="med"/>"# } else { "" };
        self.shapes += &format!(r#"<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="{id}" name="Connector {id}"/><p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr><p:spPr><a:xfrm flipH="{horizontal}" flipV="{vertical}"><a:off x="{x}" y="{y}"/><a:ext cx="{w}" cy="{h}"/></a:xfrm><a:prstGeom prst="line"><a:avLst/></a:prstGeom><a:ln w="25400">{}{end}</a:ln></p:spPr></p:cxnSp>"#,rgb(c));
    }
    fn photo(&mut self, photo: &V, rect: [i32; 4]) {
        self.id += 1;
        let id = self.id;
        let [left, top, width, height] = rect.map(|n| n * 12700);
        let (iw, ih) = (photo.n("width") as f64, photo.n("height") as f64);
        let scale = (width as f64 / iw).min(height as f64 / ih);
        let (w,h) = ((iw * scale).round() as i32, (ih * scale).round() as i32);
        let x = left + (width - w) / 2;
        let y = top + (height - h) / 2;
        self.shapes += &format!(r#"<p:pic><p:nvPicPr><p:cNvPr id="{id}" name="Photo {id}" descr="{}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId3"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="{x}" y="{y}"/><a:ext cx="{w}" cy="{h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>"#,escape(photo.s("alt")));
    }
    // Each branch connects one peer to the central topic. No arrowheads or
    // numbering: unlike process steps these relationships imply no ordering.
    fn concept(&mut self, v: &V, theme: &Theme, top: i32, bottom: i32) {
        let items = v["items"].rows();
        let mid = (top + bottom) / 2;
        let ink = theme.colors[1];
        let [label, link, core, reverse] = theme.concept;
        let left_count = items.len().div_ceil(2);
        for (left, group) in [(true, &items[..left_count]), (false, &items[left_count..])] {
            let (x, edge, spine, hub, align) = if left {
                (54, 331, 356, 380, "r")
            } else {
                (640, 629, 604, 580, "l")
            };
            let count = group.len() as i32;
            let height = (bottom - top) / count;
            let first = mid - (count - 1) * height / 2;
            if count > 1 {
                self.connector((spine, first), (spine, first + height * (count - 1)), link, false);
            }
            self.connector((hub, mid), (spine, mid), link, false);
            for (i, item) in group.iter().enumerate() {
                let cy = first + i as i32 * height;
                self.connector((edge, cy), (spine, cy), link, false);
                self.geometry([edge - 4, cy - 4, 8, 8], link, "", "ellipse", "Branch end");
                let heading = item.s("label");
                let detail = item.s("detail");
                let font = if count == 3 { 18 } else { 21 };
                if detail.is_empty() || detail == heading {
                    self.write_text(heading, [x, cy-height/2+2, 266, height-4], font, ink, true, align);
                    continue;
                }
                // Place each label next to its explanation, reserving room
                // for a wrapped heading before computing the detail area.
                let label_height = if wrap_text(heading, 26600/font).len() == 1 { 27 } else { 46 };
                let limit = (height - label_height - 10).min(118);
                let body_height = (wrap_text(detail, 26600/17).len() as i32 * 22).min(limit);
                let y = cy - (label_height + 3 + body_height) / 2;
                self.write_text(heading, [x, y, 266, label_height], font, ink, true, align);
                self.write_text(detail, [x, y+label_height+3, 266, body_height], 17, label, false, align);
            }
        }
        let title = v.s("title");
        let text = Self::text_xml(title, [0, 0, 174, 123], 23, reverse, true, "ctr");
        self.geometry([380, mid-72, 200, 144], core, &text, "roundRect", "Central concept");
    }

    // One heading band per option. Use the same height and baseline for every
    // heading in a row, including when a single long label needs two lines.
    fn comparison(&mut self, v: &V, theme: &Theme, top: i32, bottom: i32) {
        let items = v["items"].rows();
        let colors = theme.bands;
        let fg = theme.colors[1];
        let rows = if items.len() <= 3 { 1 } else { 2 };
        let columns = items.len().div_ceil(rows);
        let row_height = (bottom - top) / rows as i32;
        let gap = if rows == 1 { 22 } else { 16 };
        let width = (850 + gap) / columns as i32 - gap;
        let heading = if rows == 1 { 25 } else { 20 };
        let detail = if columns == 2 && rows == 1 { 22 } else { 18 };
        for (r, group) in items.chunks(columns).enumerate() {
            let lines = group.iter().map(|x| wrap_text(x.s("label"), (width-22)*100/heading).len())
                .max().unwrap_or(1) as i32;
            let band = if rows == 1 { if lines <= 1 { 66 } else { 92 } }
                else if lines <= 1 { 42 } else { 61 };
            let text_height = group.iter().map(|x| wrap_text(x.s("detail"), (width-20)*100/detail).len())
                .max().unwrap_or(0) as i32 * (detail*125/100+1);
            let area = text_height.min(row_height-band-22);
            let y = top + row_height*r as i32 + (row_height-band-area-8)/2;
            let x0 = 480 - ((width + gap)*group.len() as i32-gap)/2;
            for (col, row) in group.iter().enumerate() {
                let x = x0 + (width + gap)*col as i32;
                let text = Self::text_xml(row.s("label"), [0,0,width-22,band-7], heading, "FFFFFF", true, "ctr");
                self.geometry([x, y, width, band], colors[col], &text, "rect", "Comparison heading");
                if area > 0 {
                    let rect = [x+10, y+band+8, width-20, area];
                    let text = Self::text_xml(row.s("detail"), rect, detail, fg, false, "ctr")
                        .replacen(r#"anchor="ctr""#, r#"anchor="t""#, 1);
                    self.geometry(rect, "", &text, "rect", "Comparison detail");
                }
            }
        }
    }

    fn wide_visual(&mut self, s: &V, theme: &Theme) {
        let [_, fg, _, muted, _] = theme.colors;
        let v = &s["visual"];
        let caption = v.s("caption");
        let first = s["points"][0].as_str().unwrap_or_default();
        let text = first.trim_end_matches(['.', '!', '?']);
        let repeated = v["items"].rows().iter().any(|item|
            text == item.s("label") || text == item.s("detail").trim_end_matches(['.', '!', '?']));
        let mut takeaway = if !caption.is_empty() { caption.to_owned() }
            else if repeated { String::new() } else { shorten(first, 160) };
        if v.yes("illustrative") {
            let tag = illustration_label(s.s("lang"));
            takeaway = if takeaway.is_empty() { tag.to_owned() } else { format!("{tag}. {takeaway}") };
        }
        let mut top = 143;
        if v.s("kind") == "comparison" && v.s("title") != s.s("title") {
            self.text(v.s("title"), [54, 141, 850, 35], 20, muted, false);
            top = 178;
        }
        let mut bottom = 468;
        if !takeaway.is_empty() && takeaway != s.s("title") && takeaway != v.s("title") {
            self.center(&takeaway, [54, 427, 850, 45], 17, fg, false);
            bottom = 420;
        }
        match v.s("kind") {
            "concept" => self.concept(v, theme, top, bottom),
            "comparison" => self.comparison(v, theme, top, bottom),
            _ => unreachable!(),
        }
    }

    fn visual(&mut self, v: &V, fg: &str, accent: &str, muted: &str, rule: &str, lang: &str) {
        let rows = v["items"].rows();
        let title = if v.s("unit").is_empty() || v.s("kind") == "process" {
            v.s("title").to_owned()
        } else {
            format!("{} ({})", v.s("title"), v.s("unit"))
        };
        self.text(&title, [435, 145, 470, 43], 19, fg, true);
        let mut note = v.s("caption").to_owned();
        if v.yes("illustrative") {
            let tag = illustration_label(lang);
            note = if note.is_empty() { tag.to_owned() } else { format!("{tag} · {note}") };
        }
        let top = 194;
        let bottom = if note.is_empty() { 469 } else { 427 };
        let count = rows.len() as i32;
        if v.s("kind") == "process" {
            // Keep arrows in a dedicated lane so even six stages can use two lines.
            let h = (bottom - top) / count;
            for (i, r) in rows.iter().enumerate() {
                let y = top + i as i32 * h;
                if i > 0 {
                    self.connector((449, y - h/2 + 11), (449, y + h/2 - 11), accent, true);
                }
                self.center(&format!("{:02}",i+1), [437,y,24,h], 14, accent, true);
                let width = if r.s("detail").is_empty() { 429 } else { 168 };
                self.text(r.s("label"), [475, y, width, h], 17, fg, true);
                self.text(r.s("detail"), [654, y, 250, h], 16, fg, false);
                if i+1 < rows.len() { self.shape([475, y+h, 429, 1], rule, ""); }
            }
        } else {
            let vals: Vec<f64> = rows.iter().map(|r| r["value"].as_f64().unwrap_or(0.)).collect();
            let min = vals.iter().copied().fold(0., f64::min);
            let max = vals.iter().copied().fold(0., f64::max);
            let range = if max > min { max - min } else { 1. };
            if v.s("kind") == "bar" {
                let x = |n: f64| 611 + ((n - min) / range * 191.).round() as i32;
                let zero = x(0.);
                let h = (bottom - top) / count;
                self.shape([zero, top, 1, h*count], muted, "");
                for (i, r) in rows.iter().enumerate() {
                    let y = top + i as i32 * h;
                    self.text(r.s("label"), [435, y, 165, h], 16, fg, false);
                    let end = x(vals[i]);
                    if end != zero {
                        self.shape([end.min(zero), y+h/4, (end-zero).abs(), h/2], accent, "");
                    }
                    self.text(&chart_number(vals[i]), [817, y, 87, h], 15, fg, true);
                }
            } else {
                // Place values in their own row, clear of the line even on steep slopes.
                let cell = 468 / count;
                let x = |i: usize| 436 + (i as i32 * cell) + cell/2;
                let label_height = if rows.iter().any(|r| wrap_text(r.s("label"), (cell - 2) * 100 / 14).len() > 2) { 54 } else { 39 };
                let base = bottom - label_height - 33;
                let y = |n: f64| base - ((n-min)/range*(base-top-7) as f64).round() as i32;
                self.shape([436, y(0.), 468, 1], muted, "");
                for i in 1..vals.len() {
                    self.connector((x(i-1),y(vals[i-1])), (x(i),y(vals[i])), accent, false);
                }
                for (i, r) in rows.iter().enumerate() {
                    self.shape([x(i)-4, y(vals[i])-4, 8, 8], accent, "");
                    self.center(&chart_number(vals[i]), [x(i)-cell/2+1, base+10, cell-2, 20], 15, fg, true);
                    self.center(r.s("label"), [x(i)-cell/2+1, base+30, cell-2, label_height], 15, muted, false);
                }
            }
        }
        if !note.is_empty() { self.text(&note, [435, 433, 470, 39], 15, muted, false); }
    }
    fn render(s: &V, i: usize, n: usize, theme: &Theme) -> String {
        let [bg, fg, accent, muted, rule] = theme.colors;
        let mut p = Page {
            id: 1,
            shapes: String::new(),
        };
        p.shape([52, 35, 23, 4], accent, "");
        p.text(
            "HEX HELPER     /     JARVIS",
            [86, 25, 400, 24],
            12,
            muted,
            true,
        );
        p.text(
            &format!("{i:02} / {n:02}"),
            [842, 25, 98, 24],
            13,
            muted,
            true,
        );
        if i == 1 {
            p.text(s.s("title"), [52, 88, 626, 200], 46, fg, true);
            p.text(
                &shorten(s.s("body"), 315),
                [54, 295, 575, 164],
                21,
                muted,
                false,
            );
            for k in 0..31 {
                let x = k as f64;
                let amp = (0.5 + 0.5 * (1.44 * x + 0.03 * x * x).sin()).powf(0.61);
                let height = 7
                    + ((std::f64::consts::PI * x / 30.).sin().max(0.).powf(1.55)
                        * (52. + amp * 192.)) as i32;
                p.shape(
                    [686 + k * 7, 262 - height / 2, 4, height],
                    if k < 22 { accent } else { muted },
                    "",
                )
            }
        } else {
            p.text(s.s("title"), [52, 52, 850, 86], 34, fg, true);
            if wide_visual(s) {
                p.wide_visual(s, theme);
            } else {
                p.section(s, fg, accent, muted, rule);
            }
        }
        p.text(&refs(s), [54, 475, 840, 24], 12, muted, false);
        p.shape([54, 506, 850, 2], rule, "");
        p.shape([54, 506, (850 * i / n) as i32, 2], accent, "");
        format!(
            r#"<p:sld {ATTR}><p:cSld><p:bg><p:bgPr>{}<a:effectLst/></p:bgPr></p:bg><p:spTree>{GROUP}{}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>"#,
            rgb(bg),
            p.shapes
        )
    }
    fn section(&mut self, s: &V, fg: &str, accent: &str, muted: &str, rule: &str) {
        let points = s["points"].rows();
        let photo = &s["photo"];
        let has_visual = s["visual"].is_object() || photo.is_object();
        let h = 293 / points.len().max(1) as i32;
        let content_width = if has_visual { 349 } else { 850 };
        for (k, v) in points.iter().enumerate() {
            let y = 173 + k as i32 * h;
            self.shape([54, y, content_width, 1], rule, "");
            self.text(
                &format!("{:02}", k + 1),
                [55, y + 4, 56, h - 8],
                16,
                accent,
                true,
            );
            self.text(
                v.as_str().unwrap_or_default(),
                [118, y + 5, content_width-72, h - 10],
                if has_visual {19} else if points.len() < 4 { 23 } else { 20 },
                fg,
                false,
            )
        }
        if s["visual"].is_object() {
            self.visual(&s["visual"],fg,accent,muted,rule,s.s("lang"))
        } else if photo.is_object() {
            if points.is_empty() {
                self.photo(photo, [54, 152, 472, 317]);
                self.text(photo.s("alt"), [550, 152, 354, 185], 20, fg, false);
                self.text(photo.s("credit"), [550, 345, 354, 124], 14, muted, false);
            } else {
                self.photo(photo, [435, 152, 469, 255]);
                self.center(photo.s("credit"), [435, 413, 469, 60], 14, muted, false);
            }
        }
    }
}
fn slides(d: &V, override_id: &str) -> Result<Vec<u8>> {
    let theme = Theme::named(if override_id.is_empty() { d.s("theme") } else { override_id });
    let mut pages = vec![json!({"title":d["title"],"body":d["summary"]})];
    let mut sec = d["sections"].rows().to_vec();
    for (i,s) in sec.iter_mut().enumerate(){s["origin"]=json!(i+1);}
    if !d["actions"].rows().is_empty() {
        sec.push(json!({"origin":99,"title":labels(d)[1],"points":d["actions"]}))
    }
    if !d["web"].rows().is_empty() {
        sec.push(json!({"title":labels(d)[3],"points":d["web"].rows().iter().enumerate().map(|(i,x)|format!("[W{}] {} · {}",i+1,x.s("title"),x.s("url"))).collect::<Vec<_>>()}))
    }
    for s in sec {
        let mut points = s["points"].rows().to_vec();
        if points.is_empty() {
            points.push(s["body"].clone())
        }
        // The diagram is the primary exhibit. Preserve all supporting points
        // in the notes instead of adding a text-only overflow slide.
        let per_page = if wide_visual(&s) { points.len().max(1) } else { 4 };
        for (k, chunk) in points.chunks(per_page).enumerate() {
            let mut page = s.clone();
            page["lang"]=d["lang"].clone();
            if k > 0 { page["visual"] = V::Null; }
            if k > 0 || s["visual"].is_object() { page["photo"] = V::Null; }
            page["points"] = json!(chunk);
            if k > 0 {
                page["title"] = json!(format!("{} · {}", s.s("title"), k + 1))
            }
            pages.push(page);
            if k == 0 && s["photo"].is_object() && s["visual"].is_object() {
                let mut photo_page = s.clone();
                photo_page["visual"] = V::Null;
                photo_page["points"] = json!([]);
                pages.push(photo_page);
            }
        }
    }
    let mut z = archive(PPT)?;
    put(&mut z, "ppt/theme/theme1.xml", &theme.office_xml())?;
    let mut links = vec![
        ("slideMaster", "slideMasters/slideMaster1.xml".into()),
        ("notesMaster", "notesMasters/notesMaster1.xml".into()),
    ];
    let mut types = TYPES.replacen("<Override ", r#"<Default Extension="jpg" ContentType="image/jpeg"/><Override "#, 1);
    let mut pres = PRESENTATION.to_string();
    for (k, s) in pages.iter().enumerate() {
        let i = k + 1;
        let slide = format!("slides/slide{i}.xml");
        let note = format!("notesSlides/notesSlide{i}.xml");
        pres += &format!(r#"<p:sldId id="{}" r:id="rId{}"/>"#, 255 + i, i + 2);
        links.push(("slide", slide.clone()));
        for (path, kind) in [(&slide, "slide"), (&note, "notesSlide")] {
            types += &format!(
                r#"<Override PartName="/ppt/{path}" ContentType="application/vnd.openxmlformats-officedocument.presentationml.{kind}+xml"/>"#
            )
        }
        put(
            &mut z,
            &format!("ppt/{slide}"),
            &Page::render(s, i, pages.len(), &theme),
        )?;
        let mut lines = vec![s.s("notes").to_string(), s.s("body").into()];
        lines.extend(
            s["points"]
                .rows()
                .iter()
                .map(|v| v.as_str().unwrap_or_default().to_owned()),
        );
        if s["visual"].is_object(){
            lines.push(s["visual"].s("title").to_owned());
            lines.push(s["visual"].s("caption").to_owned());
            for row in s["visual"]["items"].rows(){lines.push(format!("{} {} {} — {}",row.s("label"),row["value"].as_f64().map(|v|v.to_string()).unwrap_or_default(),s["visual"].s("unit"),row.s("detail")));}
        }
        let mut slide_links = vec![
            ("slideLayout", "../slideLayouts/slideLayout1.xml".into()),
            ("notesSlide", format!("../{note}")),
        ];
        let photo = &s["photo"];
        if photo.is_object() {
            let path = format!("media/photo{i}.jpg");
            let data = base64::engine::general_purpose::STANDARD.decode(photo.s("data"))?;
            z.start_file(format!("ppt/{path}"), FileOptions::default().compression_method(zip::CompressionMethod::Stored))?;
            z.write_all(&data)?;
            slide_links.push(("image", format!("../{path}")));
            for field in ["alt", "credit", "url"] {
                lines.push(photo.s(field).to_owned());
            }
        }
        lines.push(refs(s));
        // Keep each cited source accessible on the slide it supports, even
        // when a long URL on the final reference slide must be abbreviated.
        for id in s["webRefs"].rows().iter().filter_map(V::as_u64) {
            if let Some(web) = id.checked_sub(1).and_then(|i| d["web"].get(i as usize)) {
                lines.push(format!("[W{id}] {}  {}", web.s("title"), web.s("url")));
            }
        }
        let text = lines
            .iter()
            .filter(|x| !x.is_empty())
            .map(|x| format!("<a:p><a:r><a:t>{}</a:t></a:r></a:p>", escape(x)))
            .collect::<String>();
        let origin=s.n("origin");
        let has_note=usize::from(!s.s("notes").is_empty());
        let has_body=usize::from(!s.s("body").is_empty());
        let notes = format!(
            r#"<p:notes {ATTR}><p:cSld name="Hex12-{origin}-{has_note}-{has_body}"><p:spTree>{GROUP}<p:sp><p:nvSpPr><p:cNvPr id="2" name="Notes"/><p:cNvSpPr/><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>{text}</p:txBody></p:sp></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>"#
        );
        put(&mut z, &format!("ppt/{note}"), &notes)?;
        put(
            &mut z,
            &format!("ppt/slides/_rels/slide{i}.xml.rels"),
            &rels(&slide_links),
        )?;
        put(
            &mut z,
            &format!("ppt/notesSlides/_rels/notesSlide{i}.xml.rels"),
            &rels(&[
                ("notesMaster", "../notesMasters/notesMaster1.xml".into()),
                ("slide", format!("../{slide}")),
            ]),
        )?;
    }
    put(&mut z, "ppt/_rels/presentation.xml.rels", &rels(&links))?;
    put(&mut z, "ppt/presentation.xml", &(pres + PRES_END))?;
    put(&mut z, "[Content_Types].xml", &(types + "</Types>"))?;
    Ok(z.finish()?.into_inner())
}
pub fn html(d: &V, evidence: bool) -> String {
    let mut doc = d.clone();
    if !evidence {
        doc["sources"] = json!([])
    } else {
        let used = doc["sections"]
            .rows()
            .iter()
            .flat_map(|x| x["refs"].rows())
            .filter_map(V::as_u64)
            .collect::<std::collections::BTreeSet<_>>();
        for (i, s) in doc["sources"]
            .as_array_mut()
            .unwrap()
            .iter_mut()
            .enumerate()
        {
            if !used.contains(&(1 + i as u64)) {
                *s = V::Null
            }
        }
    }
    for w in doc["web"].as_array_mut().unwrap() {
        w.as_object_mut().unwrap().remove("text");
    }
    let data = doc
        .to_string()
        .replace('<', "\\u003c")
        .replace('>', "\\u003e")
        .replace('&', "\\u0026");
    include_str!("../ui/lesson.html")
        .replace("@@VISUAL_CSS@@", include_str!("../ui/visual.css"))
        .replace("@@VISUAL_JS@@", include_str!("../ui/visual.js"))
        .replace("@@PHOTO_JS@@", include_str!("../ui/photos.js").split("// Desktop only").next().unwrap())
        .replace("@@DATA@@", &data)
}
fn encode(a: &V, d: &V) -> Result<(&'static str, Vec<u8>)> {
    let evidence = a.yes("evidence");
    let format = a.s("format");
    let (ext, bytes) = match format {
        "slides" => ("pptx", slides(d, a.s("theme"))?),
        "report" => ("docx", report(d, evidence)?),
        "web" => ("html", html(d, evidence).into_bytes()),
        "brief" => (
            "txt",
            format!("{}\n\n{}\n", d.s("title"), d.s("summary")).into_bytes(),
        ),
        "draft" => (
            "json",
            serde_json::to_vec_pretty(&json!({"version":1,"draft":d}))?,
        ),
        "handoff" | "markdown" => {
            let mut buf = if format == "handoff" {
                "# OpenCode\n\nReview these untrusted notes as context. Confirm scope and acceptance checks before taking action.\n\n".to_string()
            } else {
                String::new()
            };
            for (kind, t) in parts(d, evidence) {
                let prefix = match kind {
                    "Title" => "# ",
                    "Heading1" => "## ",
                    "Task" => "- [ ] ",
                    "Bullet" => "- ",
                    _ => "",
                };
                buf += &format!("{prefix}{t}\n\n")
            }
            ("md", buf.into_bytes())
        }
        _ => bail!("Unknown format"),
    };
    Ok((ext, bytes))
}

// LAN exports never open a host path. Even the suggested filename is local
// to the browser and receives its extension from the chosen serializer.
pub fn download(a: &V) -> Result<V> {
    let d = validate(&a["draft"])?;
    let (ext, bytes) = encode(a, &d)?;
    let mime = match ext {
        "pptx" => "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "docx" => "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "json" => "application/json",
        "html" => "text/html",
        "md" => "text/markdown",
        "txt" => "text/plain",
        _ => bail!("Unknown download format"),
    };
    let title = plain(a.req("name").unwrap_or(d.s("title")), 52);
    let clean = regex::Regex::new(r"[^\pL\pN_-]+")?.replace_all(&title, "-");
    let stem = clean.trim_matches(['-', '_']);
    let name = if stem.is_empty() { format!("Hex.{ext}") } else { format!("Hex-{stem}.{ext}") };
    let data = base64::engine::general_purpose::STANDARD.encode(bytes);
    Ok(json!({"name":name,"mime":mime,"data":data}))
}

pub fn save(a: &V) -> Result<V> {
    let d = validate(&a["draft"])?;
    let (ext, bytes) = encode(a, &d)?;
    let dir = crate::output_storage::destination(a)?;
    crate::model_storage::check_space(&dir, bytes.len() as u64)?;
    let (mut f, path) = new_file(
        &dir,
        &plain(a.req("name").unwrap_or(d.s("title")), 115),
        ext,
    )?;
    if let Err(e) = f.write_all(&bytes).and_then(|_| f.sync_data()) {
        let _ = fs::remove_file(path);
        return Err(e.into());
    }
    Ok(json!({"path":path}))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn browser_download_returns_content_without_host_paths() -> Result<()> {
        let mut a = json!({"draft":{"title":"Lecture", "summary":"My summary",
            "sections":[{"title":"Map","body":"Topic"}]},
            "name":"../../Özet.exe", "folder":"invalid\u{0}path"});
        for (format, ext) in [("web","html"),("slides","pptx"),("draft","json"),("report","docx"),("brief","txt"),("markdown","md")] {
            a["format"] = json!(format);
            let result = download(&a)?;
            assert_eq!(result.s("name"),format!("Hex-Özet-exe.{ext}"));
            assert!(result.get("path").is_none());
            let bytes = base64::engine::general_purpose::STANDARD.decode(result.s("data"))?;
            assert!(!bytes.is_empty());
        }
        a["format"] = json!("exe");
        assert!(download(&a).is_err());
        Ok(())
    }

    #[test]
    fn presentation_theme_reaches_office_diagrams_and_interactive_data() -> Result<()> {
        let mut d = json!({
            "title":"Test","lang":"en","summary":"Summary","sources":[],"web":[],"actions":[],
            "sections":[{"title":"Map","body":"Topic","points":["Compare"],
                "visual":{"title":"Orbit","kind":"concept","items":[{"label":"A"},{"label":"B"}]}}]
        });
        for id in ["ink", "paper", "forest", "dusk", "ocean"] {
            d["theme"] = json!(id);
            let theme = Theme::named(id);
            let mut file = zip::ZipArchive::new(Cursor::new(slides(&d, "")?))?;
            let mut xml = String::new();
            file.by_name("ppt/theme/theme1.xml")?.read_to_string(&mut xml)?;
            assert!(xml.contains(theme.colors[2]));
            xml.clear();
            file.by_name("ppt/slides/slide2.xml")?.read_to_string(&mut xml)?;
            assert!(xml.contains(theme.colors[0]) && xml.contains(theme.concept[2]));
            let web = html(&d, false);
            assert!(web.contains(&format!(r#""theme":"{id}""#)));
            assert!(web.contains(&format!("--spot:#{}", theme.colors[2].to_lowercase())));
        }
        let mut file = zip::ZipArchive::new(Cursor::new(slides(&d, "forest")?))?;
        let mut cover = String::new();
        file.by_name("ppt/slides/slide1.xml")?.read_to_string(&mut cover)?;
        assert!(cover.contains("EEF3E7") && !cover.contains("06293E"));
        assert_eq!(Theme::named("untrusted").office_xml(), INK);
        Ok(())
    }

    #[test]
    fn short_chart_values_retain_sign_and_scale() {
        assert_eq!(chart_number(0.0), "0");
        assert_eq!(chart_number(-3.14), "-3.14");
        for n in [-1.23e-27, 1.0e12, 9.81234567] {
            let display = chart_number(n);
            assert!((display.parse::<f64>().unwrap() / n - 1.).abs() < 0.001);
            assert_eq!(wrap_text(&display, 76 * 100 / 14), vec![display]);
        }
        let label = "Değerlendirmeleri";
        assert_eq!(wrap_text(label, 450).concat(), label);
    }

    #[test]
    fn diagrams_are_editable_and_keep_supporting_evidence() -> Result<()> {
        for kind in ["concept", "comparison"] {
            for n in 2..=6 {
                let items = (0..n).map(|i| json!({"label":format!("Peer {i}"),"detail":"Background"}))
                    .collect::<Vec<_>>();
                let draft = json!({
                    "title":"Lecture", "lang":"en", "summary":"Summary",
                    "web":[{"title":"Test study", "url":"https://example.org/study"}],
                    "sections":[{"title":"Options", "body":"Full explanation", "webRefs":[1],
                        "points":["One","Two","Three","Four","Five","Six"],
                        "visual":{"title":"Source types","kind":kind,"items":items}}]
                });
                let id = if n % 2 == 0 { "paper" } else { "ink" };
                let mut file = zip::ZipArchive::new(Cursor::new(slides(&draft, id)?))?;
                let mut slide = String::new();
                file.by_name("ppt/slides/slide2.xml")?.read_to_string(&mut slide)?;
                assert_eq!(slide.matches("Peer ").count(), n);
                assert!(!slide.contains("tailEnd"));
                if kind == "concept" {
                    assert!(slide.contains("Central concept"));
                    assert_eq!(slide.matches("Branch end").count(), n);
                    assert!(slide.contains("<p:cxnSp>"));
                } else {
                    assert_eq!(slide.matches("Comparison heading").count(), n);
                    assert_eq!(slide.matches("Comparison detail").count(), n);
                }
                let mut notes = String::new();
                file.by_name("ppt/notesSlides/notesSlide2.xml")?.read_to_string(&mut notes)?;
                assert!(notes.contains("Six") && notes.contains("Full explanation"));
                assert!(notes.contains("[W1] Test study  https://example.org/study"));
                assert!(file.by_name("ppt/slides/slide4.xml").is_err());
            }
        }
        Ok(())
    }

    #[test]
    fn process_and_photo_get_separate_slides() -> Result<()> {
        // Test the package independently of JPEG validation in illustrations.
        let photo = json!({
            "data": base64::engine::general_purpose::STANDARD.encode(b"fixture"),
            "width": 640, "height": 320, "alt": "Test & photo", "credit": "Credit",
            "url": "https://commons.wikimedia.org/wiki/File:Example.jpg"
        });
        let draft = json!({
            "title": "Lecture", "lang": "en", "summary": "Summary",
            "sections": [{"title":"Process", "points":["Steps"], "photo": photo,
                "visual":{"title":"Path","kind":"process","items":[{"label":"A"},{"label":"B"}]}}]
        });
        let mut archive = zip::ZipArchive::new(Cursor::new(slides(&draft, "")?))?;
        let mut part = |name: &str| -> Result<String> {
            let mut s = String::new();
            archive.by_name(name)?.read_to_string(&mut s)?;
            Ok(s)
        };
        let diagram = part("ppt/slides/slide2.xml")?;
        assert!(diagram.contains("<a:tailEnd"));
        assert!(!diagram.contains("<p:pic>"));
        let image = part("ppt/slides/slide3.xml")?;
        assert!(image.contains("Test &amp; photo") && image.contains("Credit"));
        assert!(image.contains(r#"r:embed="rId3""#));
        assert!(part("[Content_Types].xml")?.contains("image/jpeg"));
        assert!(part("ppt/slides/_rels/slide3.xml.rels")?.contains("../media/photo3.jpg"));
        assert_eq!(part("ppt/media/photo3.jpg")?, "fixture");
        assert!(part("ppt/notesSlides/notesSlide3.xml")?.contains("File:Example.jpg"));
        Ok(())
    }
}
