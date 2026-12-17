// SPDX-License-Identifier: AGPL-3.0-only
//! Keyless publication search, after the caller has approved the search terms.
//! OpenAIRE Graph metadata (CC BY), https://graph.openaire.eu/docs/apis/terms/
//! https://graph.openaire.eu/docs/apis/graph-api/filter-based-queries/research-products/
use crate::{accounts::encode, common::*, studio::shorten};
use regex::Regex;

const ENDPOINT: &str = "https://api.openaire.eu/graph/v4/research-products";

pub fn search(query: &str, language: &str) -> Result<Vec<V>> {
    run(query, language, |url| {
        // The shared client disables redirects. Never visit a returned URL.
        let reply = agent(12).get(url)
            .timeout(Duration::from_secs(12))
            .set("Accept", "application/json")
            .set("User-Agent", concat!("HexHelper/", env!("CARGO_PKG_VERSION"), " (https://github.com/Tihulu/Hex-Helper)"))
            .call();
        let response = match reply {
            Ok(r) | Err(ureq::Error::Status(_, r)) => r,
            Err(_) => bail!("OpenAIRE Graph connection failed. Check the network and TLS settings."),
        };
        let status = response.status();
        if status != 200 { return Ok((status, V::Null)) }
        let bytes = body(response, 1 << 20).context("OpenAIRE Graph reply was incomplete or too large.")?;
        let data = serde_json::from_slice(&bytes).context("OpenAIRE Graph returned invalid metadata.")?;
        Ok((status, data))
    })
}

// A record can contain several versions or translations of its description.
// Keep a single continuous excerpt and never splice different abstracts.
fn excerpt(record: &V, lang: &str, tags: &Regex) -> Option<String> {
    let mut options = record["descriptions"].rows().iter().take(8)
        .filter_map(V::as_str)
        .map(|s| clean(s, 1300, tags))
        .filter(|s| s.chars().count() >= 40)
        .collect::<Vec<_>>();
    options.sort_by_key(|s| std::cmp::Reverse(s.chars().count()));
    if !matches!(lang, "" | "auto") && options.len() > 1 {
        if let Some(i) = options.iter().position(|s| crate::subtitles::detect(s) == Some(lang)) {
            return Some(options.swap_remove(i));
        }
    }
    options.into_iter().next()
}

fn clean(s: &str, limit: usize, tags: &Regex) -> String {
    let clean = tags.replace_all(s, " ").replace("&amp;", "&").replace("&quot;", "\"")
        .replace("&#39;", "'").replace("&nbsp;", " ");
    let clean = clean.chars().filter(|c| !c.is_control() || c.is_whitespace()).collect::<String>();
    shorten(&clean, limit)
}

fn run(query: &str, lang: &str, get: impl FnOnce(&str) -> Result<(u16, V)>) -> Result<Vec<V>> {
    ensure!((1..=350).contains(&query.trim().chars().count()), "Enter up to 350 search characters.");
    let params = encode(&json!({
        "search":query,
        "filter":"type:publication,hasAbstract:true,hasDoi:true",
        "select":"mainTitle,publicationDate,pids,descriptions",
        "page_size":"12"
    }));
    let (status, data) = get(&format!("{ENDPOINT}?{params}"))?;
    match status {
        200 => {}
        429 => bail!("OpenAIRE Graph HTTP 429. Public search limit reached. Try later or choose another source."),
        400 => bail!("OpenAIRE Graph rejected the query. Try shorter keywords."),
        _ => bail!("OpenAIRE Graph HTTP {status}. Try later or choose another source."),
    }
    let rows = data["results"].as_array().context("OpenAIRE Graph returned unexpected metadata.")?;
    let tags = Regex::new(r"</?[A-Za-z][^<>]*>")?;
    let doi = Regex::new(r"^10\.[0-9]{4,9}/[-._;()/:A-Za-z0-9]+$")?;
    let mut seen = std::collections::HashSet::new();
    let mut hits = Vec::new();
    for row in rows.iter().take(12) {
        let id = row["pids"].rows().iter().take(32)
            .filter(|p| p.s("scheme").eq_ignore_ascii_case("doi"))
            .map(|p| p.s("value").trim())
            .find(|id| id.len() <= 512 && doi.is_match(id)
                && !id.split('/').any(|part| matches!(part, "" | "." | "..")));
        let Some(id) = id else { continue };
        let title = clean(row.s("mainTitle"), 135, &tags);
        if title.is_empty() { continue }
        let Some(text) = excerpt(row, lang, &tags) else { continue };
        if !seen.insert(id.to_ascii_lowercase()) { continue }
        let year = row.s("publicationDate").get(..4).filter(|s|s.bytes().all(|c|c.is_ascii_digit()));
        // Preserve attribution in exported citations even when only title and URL are shown.
        let title = match year {
            Some(y) => format!("{title} ({y}) · OpenAIRE Graph"),
            None => format!("{title} · OpenAIRE Graph"),
        };
        hits.push(json!({"title":title,"url":format!("https://doi.org/{id}"),"text":text,"engine":"openaire"}));
        if hits.len() == 8 { break }
    }
    ensure!(!hits.is_empty(), "OpenAIRE Graph found no usable publication excerpts. Try shorter terms or another source.");
    Ok(hits)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn paper(id:&str) -> V {
        json!({"mainTitle":"Stars &amp; planets", "publicationDate":"2024-06-01",
            "descriptions":["Short", "<p>Observed changes in brightness are consistent with an orbiting planet.</p>"],
            "pids":[{"scheme":"pmc","value":"PMC42"},{"scheme":"doi","value":id}],
            "urls":["https://untrusted.invalid/no-download"]})
    }

    #[test]
    fn search_is_scoped_and_preserves_credit_and_doi() -> Result<()> {
        let rows = json!({"results":[paper("10.1234/Example"),paper("10.1234/example"),
            paper("10.1234/../invalid"),paper("https://example.net"),paper("10.1234/a?b")]});
        let hits = run("Güneş & stars", "tr", |url| {
            assert!(url.starts_with("https://api.openaire.eu/graph/v4/research-products?"));
            assert!(url.contains("search=G%C3%BCne%C5%9F+%26+stars"));
            assert!(url.contains("hasAbstract%3Atrue"));
            Ok((200, rows))
        })?;
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0]["url"], "https://doi.org/10.1234/Example");
        assert_eq!(hits[0]["title"], "Stars & planets (2024) · OpenAIRE Graph");
        assert_eq!(hits[0]["engine"], "openaire");
        assert!(hits[0].s("text").starts_with("Observed changes"));
        assert!(!hits[0].to_string().contains("untrusted"));
        Ok(())
    }

    #[test]
    fn title_only_is_not_evidence_and_responses_are_bounded() -> Result<()> {
        let mut rows = vec![paper("10.5678/empty")];
        rows[0]["descriptions"] = V::Null;
        for i in 0..11 {
            let mut item = paper(&format!("10.5678/paper{i}"));
            item["descriptions"] = json!(["Measurement ".repeat(200)]);
            rows.push(item);
        }
        let hits = run("measurements","auto", |_| Ok((200,json!({"results":rows}))))?;
        assert_eq!(hits.len(),8);
        assert_eq!(hits[0]["url"],"https://doi.org/10.5678/paper0");
        assert!(hits.iter().all(|s|s.s("text").chars().count() <= 1300));
        Ok(())
    }

    #[test]
    fn errors_do_not_echo_the_query_or_retry_rate_limits() {
        let msg = run("private words","en", |_| Ok((429,V::Null))).unwrap_err().to_string();
        assert!(msg.contains("429") && !msg.contains("private words"));
        assert!(run(" ","en", |_| panic!("empty query must stay local")).is_err());
        assert!(run("terms","en", |_| Ok((200,json!({"results":[]})))).is_err());
        assert!(run("terms","en", |_| Ok((200,json!({})))).is_err());
    }
}
