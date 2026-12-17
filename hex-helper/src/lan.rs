// SPDX-License-Identifier: AGPL-3.0-only
//! Opt-in text studio for a trusted private network. This listener never
//! routes to the desktop dispatcher. HTTP is not encrypted. Stop the listener
//! to revoke the session and discard its in-memory job.
use crate::{common::*, documents, providers::Hub, studio};
use std::net::{IpAddr, Ipv4Addr, SocketAddrV4, TcpListener, TcpStream, UdpSocket};

const MAX_BODY: usize = 3 << 20;
const MAX_CONNECTIONS: usize = 8;
const TIMEOUT: Duration = Duration::from_secs(12);

fn private_ip(ip: Ipv4Addr) -> bool {
    ip.is_private() || ip.is_loopback()
}

// Select the source address the OS would use. UDP connect sets the destination
// locally and does not send a datagram. The host can select a different NIC.
pub fn suggested_address() -> String {
    let candidate = UdpSocket::bind("0.0.0.0:0").and_then(|s| {
        s.connect("192.168.0.1:9")?;
        s.local_addr()
    });
    if let Ok(addr) = candidate {
        if let IpAddr::V4(ip) = addr.ip() {
            if private_ip(ip) { return ip.to_string() }
        }
    }
    Ipv4Addr::LOCALHOST.to_string()
}

struct Config {
    addr: SocketAddrV4,
    model: String,
    model_port: u16,
}

impl Config {
    fn parse(a: &V) -> Result<Self> {
        let ip: Ipv4Addr = a.req("address")?.parse().context("Enter a private IPv4 address")?;
        ensure!(private_ip(ip), "Choose a private LAN or loopback address");
        let p = port(a)?;
        ensure!(p >= 1024, "Choose a port from 1024 to 65535");
        let model = a.s("model").trim();
        let mp = a.n("modelPort");
        ensure!(model.len() < 300 && !model.chars().any(char::is_control), "Invalid local model ID");
        ensure!((model.is_empty() && mp == 0) ||
            (!model.is_empty() && (1024..=65535).contains(&mp) && mp != p as i64),
            "Set a local model and a different model port, or leave both empty");
        Ok(Self { addr: SocketAddrV4::new(ip,p), model: model.to_owned(), model_port: mp as u16 })
    }

    fn job_args(&self, mut a: V) -> Result<V> {
        // Never forward a client-selected port, API credential, lookup source,
        // filesystem path or any future desktop options to the model pipeline.
        let fields = a.as_object_mut().context("Expected an object")?;
        fields.retain(|name,_| matches!(name.as_str(),
            "provider" | "source" | "title" | "lang" | "size" | "mode" | "output" |
            "theme" | "guidance" | "editRequest" | "enhancements" | "visualDesign" |
            "designSlides" | "designWeb" | "finishDeck" | "allowFullScript" | "refine" | "mask" | "targetSection" | "lockTheme"));
        let local = match a.s("provider") {
            "offline" => false,
            "local" if !self.model.is_empty() => true,
            _ => bail!("Choose offline or the local model enabled by the host"),
        };
        if local {
            a["port"] = json!(self.model_port);
            a["model"] = json!(self.model);
        }
        ensure!(a.s("source").chars().count() <= 90000, "Use up to 90,000 source characters");
        ensure!(a.s("guidance").chars().count() <= 1200 && a.s("editRequest").chars().count() <= 1600,
            "Use up to 1,200 guidance and 1,600 edit characters");
        if a.yes("finishDeck") {
            ensure!(local && a.yes("allowFullScript") && a["refine"].is_object(),
                "Select the host model and approve review of the full text and draft");
        } else {
            ensure!(a["refine"].is_null(), "Use the full-deck review option to enhance a draft");
        }
        Ok(a)
    }
}

#[derive(Default)]
pub struct Lan(Mutex<Option<Running>>);

struct Running {
    session: Arc<Session>,
    listener: thread::JoinHandle<()>,
}

struct Session {
    config: Config,
    secret: String,
    hub: Arc<Hub>,
    queue: Arc<studio::Queue>,
    // A ready result belongs to the browser with the job ticket. Keep
    // it until collected. Abandoned jobs time out without writing any files.
    ticket: Mutex<Option<(String, Instant)>>,
    stopped: AtomicBool,
}

impl Running {
    fn shutdown(self) {
        self.session.stopped.store(true, SeqCst);
        self.session.clear_job(true);
        let _ = self.listener.join();
    }
}

impl Drop for Lan {
    fn drop(&mut self) {
        if let Some(s) = self.0.get_mut().unwrap().take() { s.shutdown() }
    }
}

impl Lan {
    pub fn running(&self) -> bool { self.0.lock().unwrap().is_some() }

    pub fn start(&self, a: &V, hub: Arc<Hub>) -> Result<V> {
        let mut lock = self.0.lock().unwrap();
        ensure!(lock.is_none(), "Stop the LAN studio before changing its settings");
        let config = Config::parse(a)?;
        let tcp = TcpListener::bind(config.addr).context("Cannot listen on this address and port")?;
        tcp.set_nonblocking(true)?;
        let session = Arc::new(Session {
            config, secret: token(), hub, queue: Arc::new(studio::Queue::default()),
            ticket: Mutex::default(), stopped: AtomicBool::new(false),
        });
        let worker = session.clone();
        let listener = thread::Builder::new().name("hex-lan".into()).spawn(move || worker.listen(tcp))?;
        *lock = Some(Running { session, listener });
        drop(lock);
        Ok(self.status())
    }

    pub fn status(&self) -> V {
        let lock = self.0.lock().unwrap();
        let mut addresses = vec![suggested_address()];
        if addresses[0] != "127.0.0.1" { addresses.push("127.0.0.1".into()) }
        let Some(r) = lock.as_ref() else { return json!({"running":false, "addresses":addresses}) };
        let s = &r.session;
        let c = &s.config;
        if !addresses.contains(&c.addr.ip().to_string()) { addresses.push(c.addr.ip().to_string()); }
        json!({"running":true, "url":format!("http://{}/#{}",c.addr,s.secret),
            "address":c.addr.ip().to_string(), "addresses":addresses, "port":c.addr.port(),
            "model":c.model, "modelPort":c.model_port, "busy":s.queue.active()})
    }

    pub fn stop(&self) -> V {
        let mut lock = self.0.lock().unwrap();
        if let Some(s) = lock.take() { s.shutdown() }
        drop(lock);
        self.status()
    }
}

impl Session {
    fn clear_job(&self, force: bool) {
        let mut slot = self.ticket.lock().unwrap();
        if slot.as_ref().is_some_and(|(_, seen)| force || seen.elapsed() >= Duration::from_secs(300)) {
            if let Some((ticket,_)) = slot.take() {
                let _ = self.queue.poll(&json!({"ticket":ticket,"cancel":true}));
            }
        }
    }

    fn dispatch(&self, path: &str, a: V) -> Result<V> {
        ensure!(a.is_object(), "Expected an object");
        ensure!(!self.stopped.load(SeqCst), "Session closed");
        match path {
            "/api/status" => Ok(json!({"version":VERSION, "model":self.config.model, "busy":self.ticket.lock().unwrap().is_some()})),
            "/api/draft" => crate::studio::validate(&a["draft"]),
            "/api/compose" => {
                let args = self.config.job_args(a)?;
                let mut slot = self.ticket.lock().unwrap();
                ensure!(!self.stopped.load(SeqCst), "Session closed");
                ensure!(slot.is_none(), "Another LAN job is running or waiting for collection");
                let started = self.queue.start(self.hub.clone(), args)?;
                *slot = Some((started.req("ticket")?.to_owned(), Instant::now()));
                Ok(started)
            }
            "/api/production" => {
                let mut slot = self.ticket.lock().unwrap();
                let (ticket, seen) = slot.as_mut().context("Job expired")?;
                ensure!(a.req("ticket")? == ticket, "Unknown job");
                *seen = Instant::now();
                if a.yes("retain") && !a.yes("cancel") {
                    return self.queue.peek(ticket);
                }
                let result = self.queue.poll(&a)?;
                if result["state"] != "running" { *slot = None }
                Ok(result)
            }
            "/api/download" => documents::download(&a),
            _ => bail!("Unknown LAN operation"),
        }
    }

    fn listen(self: Arc<Self>, tcp: TcpListener) {
        let mut workers = Vec::<thread::JoinHandle<()>>::new();
        while !self.stopped.load(SeqCst) {
            self.clear_job(false);
            workers.retain(|w| !w.is_finished());
            match tcp.accept() {
                Ok((stream,peer)) => {
                    if !matches!(peer.ip(),IpAddr::V4(ip) if private_ip(ip))
                        || workers.len() >= MAX_CONNECTIONS { continue }
                    let session = self.clone();
                    if let Ok(handle) = thread::Builder::new().spawn(move || {
                        let _ = session.handle(stream);
                    }) { workers.push(handle) }
                }
                Err(_) => thread::sleep(Duration::from_millis(25)),
            }
        }
    }

    fn handle(&self, mut stream: TcpStream) -> io::Result<()> {
        stream.set_read_timeout(Some(Duration::from_secs(4)))?;
        stream.set_write_timeout(Some(Duration::from_secs(4)))?;
        let nonce = hex_id(16);
        let mut kind = "application/json";
        let (code, body) = match read_request(&stream, &self.config.addr.to_string(), &self.secret) {
            Ok((_,None)) => {
                kind = "text/html";
                (200, include_str!("../ui/lan.html")
                    .replace("@@VISUAL_CSS@@", include_str!("../ui/visual.css"))
                    .replace("@@VISUAL_JS@@", include_str!("../ui/visual.js"))
                    .replace("HEX_NONCE",&nonce))
            }
            Ok((path,Some(a))) => match self.dispatch(&path, a) {
                Ok(v) => (200,v.to_string()),
                Err(e) => (400,json!({"error":plain(&e.to_string(),350)}).to_string()),
            },
            Err((code, message)) => (code,json!({"error":message}).to_string()),
        };
        if self.stopped.load(SeqCst) { return Ok(()) }
        let reason = match code { 200=>"OK",403=>"Forbidden",413=>"Payload Too Large",_=>"Bad Request" };
        write!(stream, "HTTP/1.1 {code} {reason}\r\nConnection: close\r\nContent-Type: {kind}; charset=utf-8\r\nContent-Length: {}\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nX-Content-Type-Options: nosniff\r\nCross-Origin-Resource-Policy: same-origin\r\nContent-Security-Policy: default-src 'none'; script-src 'nonce-{nonce}'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'\r\n\r\n", body.len())?;
        stream.write_all(body.as_bytes())
    }
}

// One strict, size-limited HTTP/1.1 request per socket. No redirects, chunked
// transfer, keep-alive or proxy headers. Check authority and bearer before
// allocating a body or decoding JSON. The public page contains no session key.
type Invalid = (u16, &'static str);
const BAD: Invalid = (400,"Malformed request");
const DENIED: Invalid = (403,"Open the current private link from the host");
const LARGE: Invalid = (413,"Request too large");

fn read_request(mut input: impl Read, host: &str, secret: &str)
    -> std::result::Result<(String, Option<V>), Invalid>
{
    let start = Instant::now();
    let mut buf = Vec::new();
    let mut chunk = [0;4096];
    let end = loop {
        if start.elapsed() >= TIMEOUT { return Err(BAD) }
        let n = input.read(&mut chunk).map_err(|_| BAD)?;
        if n == 0 { return Err(BAD) }
        let offset = buf.len().saturating_sub(3);
        buf.extend_from_slice(&chunk[..n]);
        if let Some(i) = buf[offset..].windows(4).position(|w| w == b"\r\n\r\n") {
            break offset + i + 4
        }
        if buf.len() >= 16384 { return Err(LARGE) }
    };
    if end > 16384 { return Err(LARGE) }
    let head = std::str::from_utf8(&buf[..end-4]).map_err(|_| BAD)?;
    let mut lines = head.split("\r\n");
    let mut request = lines.next().ok_or(BAD)?.split(' ');
    let method = request.next().ok_or(BAD)?;
    let path = request.next().ok_or(BAD)?.to_owned();
    if request.next() != Some("HTTP/1.1") || request.next().is_some() { return Err(BAD) }
    let mut headers = std::collections::HashMap::new();
    for line in lines {
        let (k,v) = line.split_once(':').ok_or(BAD)?;
        if k.is_empty() || !k.bytes().all(|c|c.is_ascii_alphanumeric() || c==b'-') ||
            v.chars().any(char::is_control) || headers.insert(k.to_lowercase(),v.trim()).is_some() {
            return Err(BAD)
        }
    }
    let get = |name:&str| headers.get(name).copied();
    let origin = format!("http://{host}");
    if get("host") != Some(host) || get("origin").is_some_and(|o|o!=origin)
        || get("transfer-encoding").is_some() || get("expect").is_some() { return Err(DENIED) }
    if method=="GET" && path=="/" { return Ok((path,None)) }
    let auth = get("authorization").and_then(|a|a.strip_prefix("Bearer ")).ok_or(DENIED)?;
    if method!="POST" || !matches!(path.as_str(),"/api/status"|"/api/draft"|"/api/compose"|"/api/production"|"/api/download")
        || get("origin")!=Some(origin.as_str())
        || get("content-type").and_then(|s|s.split(';').next())!=Some("application/json")
        || secret.len()!=auth.len() || secret.bytes().zip(auth.bytes()).fold(0u8, |d,(a,b)| d|(a^b))!=0
    { return Err(DENIED) }
    let len = get("content-length").and_then(|s|s.parse::<usize>().ok()).ok_or(BAD)?;
    if len > MAX_BODY { return Err(LARGE) }
    while buf.len() < end + len {
        if start.elapsed() >= TIMEOUT { return Err(BAD) }
        let n = input.read(&mut chunk).map_err(|_|BAD)?;
        if n == 0 { return Err(BAD) }
        buf.extend_from_slice(&chunk[..n]);
    }
    if buf.len() != end+len { return Err(BAD) }
    Ok((path,Some(serde_json::from_slice(&buf[end..]).map_err(|_|BAD)?)))
}

#[cfg(test)]
mod tests {
    use super::*;
    const HOST: &str = "192.168.10.10:8123";
    const KEY: &str = "unique-test-token";

    #[test]
    fn only_a_specific_nonpublic_address_and_valid_ports() {
        let mut a = json!({"port":8123});
        for ip in ["127.0.0.1","10.0.0.1","172.16.0.1","192.168.10.10"] {
            a["address"] = json!(ip);
            assert!(Config::parse(&a).is_ok());
        }
        for ip in ["0.0.0.0","localhost","172.32.0.1","8.8.8.8","169.254.1.1","::1"] {
            a["address"] = json!(ip);
            assert!(Config::parse(&a).is_err());
        }
        for p in [0,-1,22,1023,65536] {
            assert!(Config::parse(&json!({"address":"127.0.0.1","port":p})).is_err());
        }
    }

    #[test]
    fn host_controls_the_only_allowed_model_and_review_needs_approval() -> Result<()> {
        let mut a = json!({"address":"127.0.0.1","port":8123});
        let offline = Config::parse(&a)?;
        let mut job = json!({"provider":"local","model":"hijack","port":9999,"key":"secret",
            "illustrate":true, "allowCloud":true, "allowResearchDuring":true, "researchDuring":true,
            "project":"path", "folder":"/tmp", "finishDeck":true, "refine":{}, "targetSection":2});
        assert!(offline.job_args(job.clone()).is_err());
        a["model"] = json!("local-llm");
        assert!(Config::parse(&a).is_err());
        a["modelPort"] = json!(1234);
        let c = Config::parse(&a)?;
        assert!(c.job_args(job.clone()).is_err());
        job["allowFullScript"] = json!(true);
        let cleaned = c.job_args(job.clone())?;
        assert_eq!(cleaned["model"],"local-llm");
        assert_eq!(cleaned["port"],1234);
        assert_eq!(cleaned["targetSection"],2);
        for k in ["key","illustrate","allowCloud","allowResearchDuring","researchDuring","project","folder"] {
            assert!(cleaned.get(k).is_none());
        }
        for p in ["managed","openai","chatgpt","offline"] {
            job["provider"] = json!(p);
            assert!(c.job_args(job.clone()).is_err());
        }
        Ok(())
    }

    #[test]
    fn require_exact_browser_origin_and_token_for_all_lan_operations() {
        let post = format!("POST /api/status HTTP/1.1\r\nHost: {HOST}\r\nOrigin: http://{HOST}\r\nAuthorization: Bearer {KEY}\r\nContent-Type: application/json\r\nContent-Length: 2\r\n\r\n{{}}");
        let parse = |s: &str| read_request(s.as_bytes(),HOST,KEY);
        assert_eq!(parse(&post).unwrap().1,Some(json!({})));
        assert_eq!(parse(&format!("GET / HTTP/1.1\r\nHost: {HOST}\r\n\r\n")).unwrap().1,None);
        for malformed in [
            post.replace(KEY, "different-session"),
            post.replace(&format!("Host: {HOST}"),"Host: other.test"),
            post.replace(&format!("Origin: http://{HOST}\r\n"),""),
            post.replace("Origin: http:", "Origin: https:"),
            post.replace("Content-Type:", "HOST: 127.0.0.1\r\nContent-Type:"),
            post.replace("Content-Length:", "Transfer-Encoding: chunked\r\nContent-Length:"),
            post.replace("application/json","text/plain"),
            post.replace("POST","OPTIONS"),
            post.replace("Content-Length: 2","Content-Length: 5"),
            post.replace("/api/status","/api/status?key=test"),
        ] { assert!(parse(&malformed).is_err()); }
        for route in ["browse","save","archive-video","start","models","lan-start","lan-status",
            "research-plan","studio-image","shutdown","open","read","devices","preview"] {
            assert!(parse(&post.replace("/api/status",&format!("/api/{route}"))).is_err());
        }
        assert_eq!(parse(&post.replace("Content-Length: 2","Content-Length: 4000000")).unwrap_err(),LARGE);
        assert_eq!(parse(&"A".repeat(20000)).unwrap_err(),LARGE);
        let long = post.replace("Length: 2","Length: 15002").replace("{}", &format!("\"{}\"", "a".repeat(15000)));
        assert_eq!(parse(&long).unwrap().1.unwrap().as_str().unwrap().len(),15000);
    }
}
