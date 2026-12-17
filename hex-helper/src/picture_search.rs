// SPDX-License-Identifier: AGPL-3.0-only
//! Opt-in image search. Search results and the model never supply a download URL.
//! Always derive preview paths from validated identifiers, without redirects.
use crate::{accounts::encode, common::*, illustrations};
use base64::engine::general_purpose::STANDARD;

const OPENVERSE: &str = "https://api.openverse.org/v1/images/";
const NASA: &str = "https://images-api.nasa.gov/search?";
const ASSETS: &str = "https://images-assets.nasa.gov/image/";
const MAX_PREVIEW: u64 = 180_000;

struct Candidate {
    photo: V,
    preview: String,
}

fn uuid(id: &str) -> bool {
    id.len() == 36 && id.bytes().enumerate().all(|(i, b)| match i {
        8 | 13 | 18 | 23 => b == b'-',
        _ => b.is_ascii_hexdigit(),
    })
}

fn related(query: &str, title: &str, keywords: &[V]) -> bool {
    let title = fold(title);
    let mut terms = query.split_whitespace()
        .filter(|s| s.chars().count() > 1)
        .map(fold)
        .filter(|s| !matches!(s.as_str(), "and" | "with" | "the" | "for" | "of" | "in" | "on"));
    terms.any(|term| {
        title.contains(&term) || keywords.iter().take(80).any(|tag| {
            let text = tag.as_str().unwrap_or_else(|| tag.s("name"));
            fold(&cut(text, 100)).contains(&term)
        })
    })
}

fn openverse(row: &V, query: &str) -> Option<Candidate> {
    let id = row.s("id");
    let title = plain(row.s("title"), 160);
    if !uuid(id) || row.yes("mature") || title.is_empty()
        || !related(query, &title, row["tags"].rows()) {
        return None;
    }
    let creator = plain(row.s("creator"), 90);
    let license = match row.s("license") {
        "cc0" => "CC0 1.0".to_owned(),
        "pdm" => "Public Domain Mark".to_owned(),
        "by" if !creator.is_empty() => {
            let version = row.s("license_version");
            if !matches!(version, "1.0" | "2.0" | "2.5" | "3.0" | "4.0") {
                return None;
            }
            // Do not silently substitute a generic license for a ported one.
            let expected = format!("creativecommons.org/licenses/by/{version}/");
            let url = row.s("license_url");
            let declared = url.strip_prefix("https://").or_else(|| url.strip_prefix("http://"))?;
            if declared.trim_end_matches('/') != expected.trim_end_matches('/') {
                return None;
            }
            format!("CC BY {version} · https://{expected}")
        }
        _ => return None,
    };
    let credit = [creator.as_str(), &license, "Openverse"]
        .into_iter().filter(|s| !s.is_empty()).collect::<Vec<_>>().join(" · ");
    Some(Candidate {
        photo: json!({"alt":title, "credit":credit, "url":format!("https://openverse.org/image/{id}")}),
        preview: format!("{OPENVERSE}{id}/thumb/"),
    })
}

fn nasa(row: &V, query: &str) -> Option<Candidate> {
    let data = &row["data"][0];
    let id = data.s("nasa_id");
    let title = plain(data.s("title"), 160);
    if id.is_empty() || id.len() > 96
        || !id.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-'))
        || data.s("media_type") != "image" || title.is_empty()
        || !related(query, &title, data["keywords"].rows()) {
        return None;
    }
    let desc = data.s("description");
    if desc.contains('©') || fold(desc).contains("copyright") {
        return None;
    }
    // NASA's collection includes third-party material. Keep the photographer
    // and source without assuming a blanket public-domain license.
    let by = [data.s("photographer"), data.s("secondary_creator"),
        desc.rsplit_once("Credit:").map_or("", |(_, by)| by.trim())]
        .into_iter().find(|s| !s.trim().is_empty()).unwrap_or_default();
    let creator = plain(by, 100);
    let credit = ["NASA Image and Video Library", creator.as_str(), id]
        .into_iter().filter(|s| !s.is_empty()).collect::<Vec<_>>().join(" · ");
    let asset = format!("{ASSETS}{id}/{id}");
    let thumb = format!("{asset}~thumb.jpg");
    let small = format!("{asset}~small.jpg");
    let has = |s: &str| row["links"].rows().iter().any(|link| {
        let href = link.s("href");
        href == s || href.strip_prefix("http:") == s.strip_prefix("https:")
    });
    let preview = if !has(&small) && has(&thumb) { thumb } else { small };
    Some(Candidate {
        photo: json!({"alt":title, "credit":credit, "url":format!("https://images.nasa.gov/details/{id}")}),
        preview,
    })
}

fn retrieve(url: &str, preview: bool) -> Result<Vec<u8>> {
    ensure!(url.starts_with(OPENVERSE) || url.starts_with(NASA) || url.starts_with(ASSETS),
        "Unsupported image source");
    let request = |accept:&str| agent(10).get(url)
        .timeout(Duration::from_secs(12))
        .set("Accept", accept)
        .set("User-Agent", concat!("HexHelper/",env!("CARGO_PKG_VERSION")," (https://github.com/Tihulu/Hex-Helper)"))
        .call();
    // Thumbnail proxies can negotiate as a JSON endpoint before returning
    // image bytes. Accept the response generically and validate actual bytes.
    let response=match request(if preview {"*/*"} else {"application/json"}) {
        Err(ureq::Error::Status(406,_)) if !preview => request("*/*"),
        r=>r,
    }.map_err(|e| match e {
            ureq::Error::Status(429, _) => anyhow!("Image service rate limit reached. Try again later."),
            ureq::Error::Status(code, _) => anyhow!("Image service HTTP {code}"),
            _ => anyhow!("Cannot connect to image service. Check the network."),
        })?;
    ensure!(response.status() == 200, "Image service returned an unexpected response");
    body(response, if preview { MAX_PREVIEW } else { 1 << 20 })
}

pub fn search(provider: &str, query: &str, seen: &[String], tick: &impl Fn() -> Result<()>) -> Result<Option<V>> {
    run(provider, query, seen, tick, retrieve)
}

// Injectable transport keeps tests independent of network and API quotas.
fn run(
    provider: &str, query: &str, seen: &[String], tick: &impl Fn() -> Result<()>,
    get: impl Fn(&str, bool) -> Result<Vec<u8>>,
) -> Result<Option<V>> {
    ensure!((3..=100).contains(&query.chars().count())
        && query.chars().all(|c| c.is_alphanumeric() || matches!(c, ' ' | '-')), "Invalid image query");
    let url = match provider {
        "openverse" => format!("{OPENVERSE}?{}", encode(&json!({
            "q":query, "license":"cc0,pdm,by", "page_size":"10", "extension":"jpg"
        }))),
        "nasa" => format!("{NASA}{}", encode(&json!({"q":query, "media_type":"image", "page_size":"10"}))),
        _ => bail!("Unknown image provider"),
    };
    tick()?;
    let result: V = serde_json::from_slice(&get(&url, false)?)
        .context("Image service returned unreadable metadata")?;
    let rows = if provider == "openverse" { &result["results"] } else { &result["collection"]["items"] };
    ensure!(rows.is_array(), "Missing image search results");
    let candidates = rows.rows().iter().take(10)
        .filter_map(|row| if provider == "openverse" { openverse(row, query) } else { nasa(row, query) })
        .filter(|c| !seen.iter().any(|url| url == c.photo.s("url")));
    let mut last_error = None;
    for mut item in candidates.take(3) {
        tick()?;
        match get(&item.preview, true) {
            Ok(raw) => {
                item.photo["data"] = json!(STANDARD.encode(raw));
                if let Some(photo) = illustrations::validate(&item.photo) {
                    return Ok(Some(photo));
                }
                last_error = Some(anyhow!("No supported JPEG preview was available"));
            }
            Err(e) => last_error = Some(e),
        }
    }
    match last_error {
        Some(e) => Err(e),
        None => Ok(None),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    const ID: &str = "0172abec-4647-4e16-a4cf-e0b359bdb153";
    fn row() -> V {
        json!({"id":ID,"title":"Recording setup","tags":[{"name":"microphone"}],"license":"by",
            "license_version":"4.0","license_url":"https://creativecommons.org/licenses/by/4.0/",
            "creator":"Example Author","thumbnail":"https://example.invalid/never-fetch"})
    }

    #[test]
    fn openverse_credits_and_restrictions() {
        let c = openverse(&row(), "microphone").unwrap();
        assert_eq!(c.preview, format!("{OPENVERSE}{ID}/thumb/"));
        assert_eq!(c.photo.s("url"), format!("https://openverse.org/image/{ID}"));
        assert!(c.photo.s("credit").contains("Example Author · CC BY 4.0 · https://creativecommons.org/licenses/by/4.0/"));
        assert!(openverse(&row(), "telescope").is_none());
        for (k,v) in [("id",json!("../private")),("mature",json!(true)),("creator",json!("")),
                      ("license",json!("by-nc")),("license_url",json!("https://example.invalid/"))] {
            let mut r = row();
            r[k] = v;
            assert!(openverse(&r, "microphone").is_none());
        }
    }

    #[test]
    fn nasa_credit_and_preview_are_bounded() {
        let mut r = json!({"data":[{"nasa_id":"PIA24439","media_type":"image",
            "title":"Martian surface","keywords":["Mars"],"photographer":"Example Author"}],
            "links":[{"href":"https://example.invalid/never-fetch"}]});
        let c = nasa(&r, "Mars").unwrap();
        assert_eq!(c.preview, format!("{ASSETS}PIA24439/PIA24439~small.jpg"));
        assert_eq!(c.photo.s("url"), "https://images.nasa.gov/details/PIA24439");
        assert!(c.photo.s("credit").contains("Example Author"));
        assert!(!c.photo.s("credit").contains("public domain"));
        r["data"][0]["nasa_id"] = json!("%2fother");
        assert!(nasa(&r,"Mars").is_none());
    }

    #[test]
    fn attach_verified_preview_and_credit() {
        // A 24 by 16 grayscale test JPEG.
        let jpeg = concat!(
            "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgG",
            "BgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/wAALCAAQ",
            "ABgBAREA/8QAFQABAQAAAAAAAAAAAAAAAAAAAAn/xAAUEAEAAAAAAAAAAAAAAAAAAAAA",
            "/9oACAEBAAA/AKpgA//Z"
        );
        let result = run("openverse", "recording setup", &[], &|| Ok(()), |url, preview| {
            if preview {
                assert_eq!(url, format!("{OPENVERSE}{ID}/thumb/"));
                return Ok(STANDARD.decode(jpeg)?);
            }
            Ok(json!({"results":[row()]}).to_string().into_bytes())
        }).unwrap().unwrap();
        assert_eq!((result.n("width"), result.n("height")), (24,16));
        assert_eq!(result.s("url"), format!("https://openverse.org/image/{ID}"));
        assert_eq!(result.s("data"), jpeg);
        assert!(result.s("credit").contains("Example Author"));
        assert!(result["thumbnail"].is_null());
    }

    #[test]
    fn skip_duplicates_and_check_cancel_before_fetching_a_preview() {
        let fetch = |url: &str, preview| {
            assert_eq!(preview, false);
            assert!(url.starts_with(OPENVERSE));
            assert!(url.contains("q=recording+setup"));
            Ok(json!({"results":[row()]}).to_string().into_bytes())
        };
        let seen = [format!("https://openverse.org/image/{ID}")];
        assert!(run("openverse", "recording setup", &seen, &|| Ok(()), fetch).unwrap().is_none());
        let count = std::cell::Cell::new(0);
        let tick = || {
            count.set(count.get() + 1);
            ensure!(count.get() == 1, "Cancelled");
            Ok(())
        };
        assert_eq!(run("openverse","recording setup",&[],&tick,fetch).unwrap_err().to_string(), "Cancelled");
        assert!(run("openverse", "me@example.net", &[], &|| Ok(()), fetch).is_err());
    }
}
