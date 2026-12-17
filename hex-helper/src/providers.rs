// SPDX-License-Identifier: AGPL-3.0-only
use crate::{
    accounts::{encode, fetch, https, Accounts},
    common::*,
};
#[derive(Default)]
pub struct Runtime {
    proc: Option<Managed>,
    port: u16,
    kind: String,
}
impl Runtime {
    pub fn info(&mut self) -> V {
        let running = self
            .proc
            .as_mut()
            .is_some_and(|p| matches!(p.0.try_wait(), Ok(None)));
        if !running {
            self.proc = None;
            self.kind.clear();
            self.port = 0
        }
        json!({"running":running,"kind":self.kind,"port":self.port,"installed":{"ollama":exe("ollama").is_some(),"gguf":exe("llama-server").is_some()}})
    }
    pub fn start(&mut self, a: &V) -> Result<V> {
        ensure!(!self.info().yes("running"), "Stop the active model first");
        let port = std::net::TcpListener::bind("127.0.0.1:0")?
            .local_addr()?
            .port();
        let kind = a.req("kind")?;
        let mut c = match kind {
            "ollama" => {
                let mut cmd = Command::new("ollama");
                cmd.arg("serve")
                    .env("OLLAMA_HOST", format!("127.0.0.1:{port}"))
                    .env("OLLAMA_NO_CLOUD", "1")
                    .env_remove("OLLAMA_ORIGINS");
                if a["compute"] == "cpu" {
                    cmd.env("CUDA_VISIBLE_DEVICES", "-1");
                }
                cmd
            }
            "gguf" => {
                let mut cmd = Command::new("llama-server");
                let path = expand(a.s("path")).canonicalize()?;
                ensure!(
                    path.is_file()
                        && path
                            .extension()
                            .is_some_and(|s| s.eq_ignore_ascii_case("gguf")),
                    "Select a GGUF file"
                );
                let mut h = [0; 4];
                File::open(&path)?.read_exact(&mut h)?;
                ensure!(h == *b"GGUF", "Invalid GGUF model");
                cmd.arg("-m").arg(path).args([
                    "--host",
                    "127.0.0.1",
                    "--port",
                    &port.to_string(),
                    "--alias",
                    "hex-helper",
                    "-c",
                    "16384",
                ]);
                match a.s("compute") {
                    "cpu" => {
                        cmd.args(["-ngl", "0"]);
                    }
                    "gpu" => {
                        cmd.args(["-ngl", "999"]);
                    }
                    _ => {}
                }
                cmd
            }
            _ => bail!("Choose Ollama or llama.cpp"),
        };
        self.proc = Some(Managed(detached(&mut c).spawn()?));
        self.kind = kind.into();
        self.port = port;
        Ok(self.info())
    }
    pub fn stop(&mut self) -> V {
        self.proc = None;
        self.info()
    }
}
pub fn local(a: &V, route: &str, payload: Option<&V>) -> Result<V> {
    let port = port(a)?;
    let mut r = agent(if payload.is_some() { 240 } else { 10 }).request(
        if payload.is_some() { "POST" } else { "GET" },
        &format!("http://127.0.0.1:{port}/v1/{route}"),
    );
    if let Ok(key) = a.req("key") {
        r = r.set("Authorization", &format!("Bearer {}", check_key(key)?))
    }
    let result = if let Some(v) = payload {
        r.set("Content-Type", "application/json")
            .send_string(&v.to_string())
    } else {
        r.call()
    };
    match result {
        Ok(res) if res.status() == 200 => read_response(res),
        Err(ureq::Error::Status(n, res)) => {
            let detail = read_response(res).unwrap_or_default();
            let message = detail["error"].s("message").to_lowercase() + &detail.s("message").to_lowercase() + &detail.s("error").to_lowercase();
            let why = if message.contains("not loaded") || message.contains("not running") { "Load the selected model in Jan/LM Studio first." }
            else if message.contains("not found") || message.contains("unknown model") || message.contains("does not exist") { "The server rejected the model ID. Rescan models." }
            else if message.contains("context") || message.contains("too long") || message.contains("token limit") { "Context limit exceeded. Reduce the source or increase the server context." }
            else if message.contains("system") && (message.contains("role") || message.contains("support")) { "system role unsupported" }
            else if message.contains("embedding") || message.contains("chat template") { "Choose a chat/instruction model, not an embedding or base model." }
            else if n == 401 || n == 403 { "Check the local API key." }
            else if n == 503 || n == 429 { "Model server busy or unavailable." }
            else { "Check the selected model is loaded and supports chat. See the server log." };
            bail!("Local model HTTP {n}. {why}")
        },
        _ => bail!("Start the local server on 127.0.0.1:{port}"),
    }
}
pub fn is_local(p: &str) -> bool {
    matches!(p, "local" | "managed")
}
pub fn cloud(p: &str) -> bool {
    matches!(
        p,
        "openai"
            | "chatgpt"
            | "gemini"
            | "google-account"
            | "claude"
            | "claude-account"
            | "router"
            | "router-account"
            | "deepseek"
    )
}
pub struct Hub {
    pub accounts: Arc<Mutex<Accounts>>,
    pub runtime: Mutex<Runtime>,
}
impl Hub {
    pub fn new(origin: String) -> Result<Self> {
        Ok(Self {
            accounts: Arc::new(Mutex::new(Accounts::init(origin)?)),
            runtime: Mutex::default(),
        })
    }
    pub fn info(&self) -> V {
        json!({"accounts":self.accounts.lock().unwrap().info(),"runtime":self.runtime.lock().unwrap().info()})
    }
    fn check(&self, a: &V) -> Result<()> {
        if a["provider"] == "managed" {
            let rt = self.runtime.lock().unwrap().info();
            ensure!(
                rt.yes("running") && rt["port"] == a["port"],
                "Restart the managed local model"
            )
        }
        Ok(())
    }
    pub fn catalog(&self, a: &V) -> Result<V> {
        let p = a.s("provider");
        self.check(a)?;
        let v = if is_local(p) {
            local(a, "models", None)?
        } else {
            ensure!(
                cloud(p) && p != "google-account",
                "Enter a supported model ID"
            );
            let key = self.accounts.lock().unwrap().key(a)?;
            let bearer = format!("Bearer {key}");
            let h = [("Authorization", bearer.as_str())];
            match p {
                "chatgpt" | "openai" => fetch("https://api.openai.com/v1/models", &h, None)?,
                "gemini" => fetch(
                    "https://generativelanguage.googleapis.com/v1beta/models?pageSize=500",
                    &[("x-goog-api-key", &key)],
                    None,
                )?,
                "claude" | "claude-account" => fetch(
                    "https://api.anthropic.com/v1/models?limit=100",
                    &anthropic(p, &key, &bearer),
                    None,
                )?,
                "deepseek" => fetch("https://api.deepseek.com/models", &h, None)?,
                _ => fetch("https://openrouter.ai/api/v1/models", &h, None)?,
            }
        };
        let entries = if v["models"].is_array() {
            v["models"].rows()
        } else {
            v["data"].rows()
        };
        let mut out = vec![];
        for m in entries.iter().take(2500) {
            if p == "gemini"
                && !m["supportedGenerationMethods"]
                    .rows()
                    .iter()
                    .any(|v| v == "generateContent")
            {
                continue;
            }
            if p == "chatgpt" && m["visibility"].is_string() && m["visibility"] != "list" {
                continue;
            }
            let id = if p == "gemini" {
                m.s("name").trim_start_matches("models/")
            } else {
                m.req("id").or_else(|_| m.req("slug")).or_else(|_|m.req("name")).unwrap_or_default()
            };
            if id.is_empty() {
                continue;
            }
            let label = m
                .req("display_name")
                .or_else(|_| m.req("displayName"))
                .or_else(|_| m.req("name"))
                .unwrap_or(id);
            let lower = id.to_lowercase();
            let embedding = lower.contains("embed") || m["type"] == "embedding";
            let non_text = embedding || matches!(m.s("type"), "image" | "audio" | "moderation")
                || (matches!(p, "chatgpt" | "openai") && ["whisper", "tts-", "dall-e", "gpt-image", "moderation", "realtime", "audio", "transcribe", "sora"].iter().any(|tag| lower.contains(tag)));
            let recommended = m.yes("recommended") || m.yes("is_default");
            if !out.iter().any(|v: &V| v["id"] == id) {
                out.push(json!({"id":id,"label":label,"embedding":embedding,"nonText":non_text,"recommended":recommended}));
            }
        }
        Ok(V::Array(out))
    }
    pub fn complete(&self, a: &V, system: &str, user: &str) -> Result<String> {
        let model = a.req("model")?.trim();
        ensure!(
            !model.is_empty() && model.len() < 300,
            "Select a text model"
        );
        let p = a.s("provider");
        let message = json!({"role":"user","content":user});
        let mut payload = json!({"model":model,"messages":[{"role":"system","content":system},message],"stream":false});
        let text = if is_local(p) {
            self.check(a)?;
            let result = match local(a, "chat/completions", Some(&payload)) {
                Err(e) if e.to_string().contains("system role unsupported") => {
                    // Older chat templates accept only user/assistant roles.
                    payload["messages"] = json!([{"role":"user","content":format!("{system}\n\nSOURCE:\n{user}")}]);
                    local(a, "chat/completions", Some(&payload))?
                }
                other => other?,
            };
            result["choices"][0]["message"].s("content").to_owned()
        } else {
            ensure!(
                cloud(p) && a.yes("allowCloud"),
                "Approve the cloud destination first"
            );
            let key = self.accounts.lock().unwrap().key(a)?;
            let bearer = format!("Bearer {key}");
            let h = [("Authorization", bearer.as_str())];
            match p {
                "chatgpt" | "openai" => {
                    let bytes = https(
                        "https://api.openai.com/v1/responses",
                        &h,
                        Some(
                            &json!({"model":model,"input":[message],"instructions":system,"stream":true,"store":false}),
                        ),
                        false,
                    )?;
                    sse(&bytes)?
                }
                "claude" | "claude-account" => {
                    let res = fetch(
                        "https://api.anthropic.com/v1/messages",
                        &anthropic(p, &key, &bearer),
                        Some(
                            &json!({"model":model,"max_tokens":6400,"system":system,"messages":[message]}),
                        ),
                    )?;
                    res["content"]
                        .rows()
                        .iter()
                        .filter(|r| r["type"] == "text")
                        .map(|r| r.s("text"))
                        .collect()
                }
                "google-account" | "gemini" => {
                    let model = model.trim_start_matches("models/");
                    ensure!(
                        regex::Regex::new(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,139}$")?.is_match(model),
                        "Invalid model ID"
                    );
                    let body = json!({"systemInstruction":{"parts":[{"text":system}]},"contents":[{"role":"user","parts":[{"text":user}]}]});
                    let res = if p == "gemini" {
                        fetch(&format!("https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"),&[("x-goog-api-key",&key)],Some(&body))?
                    } else {
                        let project = a.s("project");
                        ensure!(
                            regex::Regex::new(r"^[a-z0-9][a-z0-9-]{4,60}$")?.is_match(project),
                            "Enter Google Cloud project ID"
                        );
                        fetch(&format!("https://aiplatform.googleapis.com/v1/projects/{project}/locations/global/publishers/google/models/{model}:generateContent"),&[h[0],("x-goog-user-project",project)],Some(&body))?
                    };
                    res["candidates"][0]["content"]["parts"]
                        .rows()
                        .iter()
                        .filter(|x| !x.yes("thought"))
                        .map(|x| x.s("text"))
                        .collect()
                }
                _ => {
                    let url = if p == "deepseek" {
                        payload["thinking"] = json!({"type":"disabled"});
                        "https://api.deepseek.com/chat/completions"
                    } else {
                        "https://openrouter.ai/api/v1/chat/completions"
                    };
                    fetch(url, &h, Some(&payload))?["choices"][0]["message"]
                        .s("content")
                        .to_owned()
                }
            }
        };
        ensure!(
            !text.trim().is_empty(),
            "No text returned. Check model and size."
        );
        Ok(text.trim().to_owned())
    }
}
fn anthropic<'a>(p: &str, key: &'a str, bearer: &'a str) -> [(&'a str, &'a str); 2] {
    [
        if p == "claude" {
            ("x-api-key", key)
        } else {
            ("Authorization", bearer)
        },
        ("anthropic-version", "2026-10-21"),
    ]
}
fn sse(bytes: &[u8]) -> Result<String> {
    let mut text = String::new();
    for l in std::str::from_utf8(bytes)?.lines() {
        let Some(line) = l.strip_prefix("data:") else {
            continue;
        };
        if line.trim() == "[DONE]" {
            break;
        }
        let ev: V = serde_json::from_str(line)?;
        match ev.s("type") {
            "response.output_text.delta" => text.push_str(ev.s("delta")),
            "response.completed"
                if ev["response"].req("status").unwrap_or("completed") == "completed" =>
            {
                return Ok(text)
            }
            "error" | "response.incomplete" | "response.failed" => {
                bail!("The model could not finish. Check context, plan and quota.")
            }
            _ => {}
        }
    }
    bail!("Incomplete response")
}
pub fn valid_url(url: &str) -> bool {
    url.len() <= 2048
        && url.starts_with("https://")
        && !url.contains(['\\', '"', '<', '>', '\n', '\r', ' '])
        && url[8..]
            .split('/')
            .next()
            .is_some_and(|h| h.contains('.') && !h.contains('@'))
}
fn citation(title: &str, url: &str, extract: &str) -> V {
    let t = plain(title, 160);
    let body = plain(extract, 1300);
    json!({"title":t,"url":url,"text":body})
}
// Keep planning bounded even for long lecture transcripts. Sample several
// evenly spaced passages, not just the introduction.
pub(crate) fn research_sample(text:&str)->(String,bool){
    let chars:Vec<_>=text.chars().collect();
    if chars.len()<=20000{return (text.to_owned(),false)}
    let mut passages=vec![];
    for i in 0..4{
        let at=(chars.len()-5000)*i/3;
        passages.push(chars[at..at+5000].iter().collect::<String>());
    }
    (passages.join("\n\n[... omitted passages ...]\n\n"),true)
}
pub(crate) fn parse_research_plan(text:&str)->Result<Vec<V>>{
    let start=text.find('{').context("Model did not return a research plan JSON object")?;
    let end=text.rfind('}').context("Model did not return a complete research plan")?;
    ensure!(end>=start,"Invalid research plan JSON");
    let v:V=serde_json::from_str(&text[start..=end]).context("Model returned invalid research plan JSON")?;
    ensure!(v["queries"].is_array(),"Model did not return queries");
    let mut queries=vec![];
    let mut seen=std::collections::HashSet::new();
    for q in v["queries"].rows().iter().take(12){
        let query=plain(q.s("query"),350);
        if query.chars().count()<3||query.contains('@')||query.contains("http://")||query.contains("https://")||!seen.insert(fold(&query)){continue}
        queries.push(json!({"query":query,"reason":plain(q.s("reason"),240)}));
        if queries.len()==4{break}
    }
    Ok(queries)
}
pub fn research(a: &V) -> Result<V> { research_with_hub(a, None) }
pub fn research_with_hub(a: &V, hub: Option<&Hub>) -> Result<V> {
    ensure!(a.yes("allowSearch"), "Confirm the search query first");
    if let Some(engines) = a.get("engines") {
        ensure!(engines.is_array() && (1..=3).contains(&engines.rows().len()), "Choose 1–3 sources");
        let mut selected = Vec::new();
        for e in engines.rows() {
            let engine = e.as_str().context("Invalid source")?;
            ensure!(matches!(engine, "wiki" | "crossref" | "openai") && !selected.contains(&engine), "Invalid or duplicate search provider");
            selected.push(engine);
        }
        let mut groups = Vec::new();
        let mut errors = Vec::new();
        for engine in selected {
            let mut args = a.clone();
            args["engine"] = json!(engine);
            match research_one(&args, hub) {
                Ok(v) => groups.push(v["items"].rows().to_vec()),
                Err(e) => errors.push(json!({"engine":engine,"message":e.to_string()})),
            }
        }
        let mut items = Vec::new();
        let mut seen = std::collections::HashSet::new();
        // Round-robin so one provider cannot crowd out every other provider.
        for n in 0..8 {
            for group in &groups {
                if let Some(v) = group.get(n) {
                    if items.len() < 16 && seen.insert(v.s("url").trim_end_matches('/').to_owned()) {
                        items.push(v.clone());
                    }
                }
            }
        }
        return Ok(json!({"items":items,"errors":errors}));
    }
    research_one(a, hub)
}
// Wikipedia's Action API can return matching pages without a usable intro.
// The REST search endpoint also supplies excerpts from the body of the article.
// Keep the same approved terms and provider, even when changing editions.
fn wikipedia(query: &str, language: &str) -> Result<Vec<V>> {
    let client = agent(8);
    let start = Instant::now();
    wiki_search(query, language, |url| {
        let remaining = Duration::from_secs(14).saturating_sub(start.elapsed());
        ensure!(remaining >= Duration::from_millis(100), "Wikipedia could not respond in time. Try again later.");
        let response = client.get(url)
            .set("User-Agent", concat!("HexHelper/", env!("CARGO_PKG_VERSION"), " (https://github.com/Tihulu/Hex-Helper)"))
            .set("Accept", "application/json")
            .timeout(remaining.min(Duration::from_secs(8)))
            .call();
        let response = match response {
            Ok(r) | Err(ureq::Error::Status(_, r)) => r,
            Err(_) => bail!("Wikipedia could not be reached. Check the network and TLS settings."),
        };
        let status = response.status();
        if status != 200 {
            return Ok((status, V::Null));
        }
        let bytes = body(response, 1 << 20).context("Wikipedia returned an incomplete or oversized response.")?;
        let data = serde_json::from_slice(&bytes).context("Wikipedia returned an invalid response. Try again later.")?;
        Ok((status, data))
    })
}

fn wiki_search(query: &str, language: &str, mut load: impl FnMut(&str) -> Result<(u16, V)>) -> Result<Vec<V>> {
    let lang = match language {
        "tr" | "de" | "es" | "fr" => language,
        _ => "en",
    };
    let action = encode(&json!({
        "action":"query","format":"json","formatversion":"2","generator":"search",
        "gsrsearch":query,"gsrlimit":"5","prop":"extracts|info","exintro":"1",
        "explaintext":"1","inprop":"url","exchars":"1150","exlimit":"5"
    }));
    let rest = encode(&json!({"q":query,"limit":"5"}));
    let mut routes = vec![(lang, false), (lang, true)];
    if lang != "en" {
        routes.push(("en", true));
    }
    let mut error = None;
    for (edition, from_rest) in routes {
        let origin = format!("https://{edition}.wikipedia.org");
        let url = if from_rest {
            format!("{origin}/w/rest.php/v1/search/page?{rest}")
        } else {
            format!("{origin}/w/api.php?{action}")
        };
        let (status, data) = match load(&url) {
            Ok(reply) => reply,
            Err(e) => {
                error = Some(e);
                continue;
            }
        };
        match status {
            200 => {}
            401 | 403 => bail!("Wikipedia HTTP {status}. Access denied. Check network restrictions or select another source."),
            429 | 503 => bail!("Wikipedia HTTP {status}. Service busy or rate limited. Try again later."),
            _ => {
                error = Some(anyhow!("Wikipedia HTTP {status}. Try again later or choose another source."));
                continue;
            }
        }
        if !data["error"].is_null() {
            if matches!(data["error"].s("code"), "ratelimited" | "maxlag" | "readonly" | "blocked" | "readapidenied") {
                bail!("Wikipedia rejected the request. Try later or choose another source.");
            }
            error = Some(anyhow!("Wikipedia rejected the search. Try shorter keywords."));
            continue;
        }
        let mut pages = if from_rest { data["pages"].rows() } else { data["query"]["pages"].rows() }
            .iter().collect::<Vec<_>>();
        if !from_rest {
            pages.sort_by_key(|page| page.n("index"));
        }
        let mut hits = vec![];
        for page in pages.into_iter().take(5) {
            let title = page.s("title").trim();
            if title.is_empty() || page.yes("missing") {
                continue;
            }
            let excerpt = if from_rest {
                // REST marks search terms with spans. Keep evidence as plain text.
                page.s("excerpt").replace("<span class=\"searchmatch\">", "").replace("</span>", "")
                    .replace("&quot;", "\"").replace("&#039;", "'").replace("&#39;", "'")
                    .replace("&lt;", "<").replace("&gt;", ">").replace("&amp;", "&")
            } else {
                page.s("extract").to_owned()
            };
            if excerpt.trim().is_empty() {
                continue;
            }
            let page_url = if !from_rest && page.s("fullurl").starts_with(&format!("{origin}/wiki/")) && valid_url(page.s("fullurl")) {
                page.s("fullurl").to_owned()
            } else {
                let key = title.replace(' ', "_");
                let slug = form_urlencoded::byte_serialize(key.as_bytes()).collect::<String>();
                format!("{origin}/wiki/{slug}")
            };
            if valid_url(&page_url) {
                hits.push(citation(title, &page_url, &excerpt));
            }
        }
        if !hits.is_empty() {
            return Ok(hits);
        }
    }
    Err(error.unwrap_or_else(|| anyhow!("Wikipedia found no matching excerpts. Try shorter keywords or another source.")))
}

fn research_one(a: &V, hub: Option<&Hub>) -> Result<V> {
    ensure!(a.yes("allowSearch"), "Confirm the search query first");
    let query = plain(a.req("query")?, 350);
    ensure!(!query.is_empty(), "Enter a search term");
    let mut hits = vec![];
    match a.s("engine") {
        "wiki" => hits = wikipedia(&query, a.s("lang"))?,
        "crossref" => {
            let qs = encode(
                &json!({"query.bibliographic":query,"rows":"6","select":"DOI,title,abstract,published,container-title"}),
            );
            let v = fetch(&format!("https://api.crossref.org/works?{qs}"), &[], None)?;
            let tags = regex::Regex::new("<[^>]+>")?;
            for w in v["message"]["items"].rows() {
                let title = w["title"][0].as_str().unwrap_or_default();
                let meta = format!(
                    "{} · {}. {}",
                    w["container-title"][0].as_str().unwrap_or("Crossref"),
                    w["published"]["date-parts"][0][0],
                    tags.replace_all(w.s("abstract"), "")
                );
                hits.push(citation(
                    title,
                    &format!("https://doi.org/{}", w.s("DOI")),
                    &meta,
                ));
            }
        }
        "openai" => {
            ensure!(
                matches!(a.s("provider"), "openai" | "chatgpt"),
                "Choose an OpenAI model with web search support"
            );
            let key = if a["provider"] == "chatgpt" {
                hub.context("Connect the ChatGPT account in the desktop app")?.accounts.lock().unwrap().key(a)?
            } else { check_key(a.req("key")?)?.to_owned() };
            let v = fetch(
                "https://api.openai.com/v1/responses",
                &[("Authorization", &format!("Bearer {key}"))],
                Some(
                    &json!({"model":a.req("model")?,"store":false,"tools":[{"type":"web_search"}],"tool_choice":"required","instructions":"Research the query. Use reliable sources. Return short factual sentences with inline source citations in the query language.","input":query}),
                ),
            )?;
            for out in v["output"].rows() {
                for part in out["content"].rows() {
                    let text = part.s("text");
                    for ann in part["annotations"]
                        .rows()
                        .iter()
                        .filter(|i| i["type"] == "url_citation")
                    {
                        let before = cut(text, (ann.n("start_index").max(0) as usize).min(100_000));
                        let context = before.trim().rsplit('\n').next().unwrap_or("");
                        let excerpt = if context.is_empty() { text } else { context };
                        hits.push(citation(ann.s("title"), ann.s("url"), excerpt))
                    }
                }
            }
        }
        _ => bail!("Unknown search provider"),
    }
    let mut seen = std::collections::HashSet::new();
    hits.retain(|v| {
        valid_url(v.s("url"))
            && !v.s("title").is_empty()
            && !v.s("text").is_empty()
            && seen.insert(v.s("url").to_owned())
    });
    hits.truncate(8);
    for hit in &mut hits { hit["engine"] = json!(a.s("engine")); }
    ensure!(
        !hits.is_empty(),
        "No usable citations. Try a more specific query or another source."
    );
    Ok(json!({"items":hits}))
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn wiki_prefers_ranked_intros_and_escapes_titles() {
        let hits = wiki_search("a & b", "tr", |url| {
            assert!(url.starts_with("https://tr.wikipedia.org/w/api.php?"));
            assert!(url.contains("gsrsearch=a+%26+b"));
            Ok((200, json!({"query":{"pages":[
                {"index":2,"title":"Köln #2", "extract":"Second article"},
                {"index":1,"title":"A", "fullurl":"https://tr.wikipedia.org/wiki/A", "extract":"First article"}
            ]}})))
        }).unwrap();
        assert_eq!(hits[0]["text"], "First article");
        assert_eq!(hits[1]["url"], "https://tr.wikipedia.org/wiki/K%C3%B6ln_%232");
    }

    #[test]
    fn wiki_uses_rest_then_english_with_the_same_query() {
        let mut urls = vec![];
        let hits = wiki_search("public term", "tr", |url| {
            urls.push(url.to_owned());
            Ok((200, match urls.len() {
                1 => json!({"query":{"pages":[{"title":"Missing intro"}]}}),
                2 => json!({"pages":[]}),
                _ => json!({"pages":[{"title":"Public term","excerpt":"<span class=\"searchmatch\">Public</span> &amp; private"}]}),
            }))
        }).unwrap();
        assert_eq!(urls.len(), 3);
        assert!(urls[1].starts_with("https://tr.wikipedia.org/w/rest.php/v1/search/page?"));
        assert!(urls[2].starts_with("https://en.wikipedia.org/w/rest.php/v1/search/page?"));
        assert!(urls.iter().all(|u| u.contains("public+term")));
        assert_eq!(hits[0]["text"], "Public & private");
        assert_eq!(hits[0]["url"], "https://en.wikipedia.org/wiki/Public_term");
    }

    #[test]
    fn wiki_honors_rate_limits_and_distinguishes_empty_results() {
        let mut count = 0;
        let err = wiki_search("private phrase", "unknown", |url| {
            assert!(url.starts_with("https://en.wikipedia.org/"));
            count += 1;
            Ok((429, V::Null))
        }).unwrap_err().to_string();
        assert_eq!(count, 1);
        assert!(err.starts_with("Wikipedia HTTP 429"));
        assert!(!err.contains("private phrase"));
        let empty = wiki_search("other", "en", |_| Ok((200, json!({"pages":[]}))))
            .unwrap_err().to_string();
        assert!(empty.starts_with("Wikipedia found no matching excerpts."));
    }

    #[test]
    fn sse_requires_end() {
        let data = b"data: {\"type\":\"response.output_text.delta\",\"delta\":\"OK\"}\n";
        assert!(sse(data).is_err());
        assert_eq!(
            sse(&[&data[..], b"data: {\"type\":\"response.completed\"}\n"].concat()).unwrap(),
            "OK"
        )
    }
    #[test]
    fn unsafe_url() {
        for u in [
            "javascript:alert(0)",
            "https://u@a.com/",
            "file:///tmp/x",
            "https://a.com/\"><p>",
        ] {
            assert!(!valid_url(u))
        }
    }
}
