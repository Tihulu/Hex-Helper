// SPDX-License-Identifier: AGPL-3.0-only
//! HTTPS and one-device pairing for explicit full application access.
//! An invitation can only open a request. The desktop signs off on the
//! displayed code. The resulting bearer never appears in a URL or status.
use crate::common::*;
use rustls::{ServerConfig,pki_types::{pem::PemObject,CertificateDer,PrivateKeyDer}};
use std::net::IpAddr;

const PAIR_TIME: Duration = Duration::from_secs(180);
const LIMIT: Duration = Duration::from_secs(8*3600);

struct Pair {
    key: String,
    code: String,
    peer: IpAddr,
    approved: bool,
    revoked: bool,
    since: Instant,
    last: Instant,
}

impl Pair {
    fn valid(&self) -> bool {
        !self.revoked && self.since.elapsed() < if self.approved { LIMIT } else { PAIR_TIME }
    }
}

pub struct Control {
    pub tls: Arc<ServerConfig>,
    fingerprint: String,
    generated: bool,
    invitation: String,
    started: Instant,
    pair: Mutex<Option<Pair>>,
}

impl Control {
    pub fn new(addresses: &[String]) -> Result<Self> {
        let (chain,key,generated) = match (env::var_os("HEX_HELPER_TLS_CERT"),env::var_os("HEX_HELPER_TLS_KEY")) {
            (Some(cert),Some(key)) => (fs::read(cert)?,fs::read(key)?,false),
            (None,None) => {
                let san=addresses.iter().map(|ip|format!("IP:{ip}")).collect::<Vec<_>>().join(",");
                let openssl=exe("openssl").context("Full control needs OpenSSL or a configured TLS certificate and key")?;
                // Keep both PEM blocks in memory. Never print the command output.
                let pem=output(Command::new(openssl).args(["req","-x509","-newkey","ec",
                    "-pkeyopt","ec_paramgen_curve:prime256v1","-sha256","-nodes","-days","2",
                    "-subj","/CN=Hex Helper","-addext",&format!("subjectAltName={san}"),
                    "-addext","basicConstraints=critical,CA:FALSE","-addext","extendedKeyUsage=serverAuth",
                    "-keyout","-","-out","-"]),10).context("Failed to generate HTTPS certificate with OpenSSL")?;
                (pem.as_bytes().to_vec(),pem.into_bytes(),true)
            }
            _ => bail!("Set both HEX_HELPER_TLS_CERT and HEX_HELPER_TLS_KEY"),
        };
        let certs=CertificateDer::pem_slice_iter(&chain).collect::<std::result::Result<Vec<_>,_>>()?;
        let leaf=certs.first().context("Missing TLS certificate")?;
        let digest=ring::digest::digest(&ring::digest::SHA256,leaf.as_ref());
        let fingerprint=digest.as_ref().iter().map(|b|format!("{b:02X}")).collect::<Vec<_>>().join(":");
        let private=PrivateKeyDer::from_pem_slice(&key).context("Invalid TLS private key")?;
        // Match the existing client dependency's ring provider on all supported targets.
        #[allow(deprecated)]
        let provider=rustls::crypto::ring::default_provider();
        let tls=ServerConfig::builder_with_provider(Arc::new(provider))
            .with_safe_default_protocol_versions()?.with_no_client_auth().with_single_cert(certs,private)?;
        Ok(Self{tls:Arc::new(tls),fingerprint,generated,invitation:token(),started:Instant::now(),pair:Mutex::default()})
    }

    pub fn status(&self) -> V {
        let pair=self.pair.lock().unwrap();
        let mut info=json!({"fingerprint":self.fingerprint,"generated":self.generated,"state":"expired"});
        match pair.as_ref() {
            None if self.started.elapsed()<Duration::from_secs(600) => info["state"]=json!("inviting"),
            Some(p) if p.valid() => {
                info["peer"]=json!(p.peer.to_string());
                if p.approved {
                    info["state"]=json!("connected");
                    info["last"]=json!(p.last.elapsed().as_secs());
                } else {
                    info["state"]=json!("pending");
                    info["code"]=json!(p.code);
                }
            }
            _=>{}
        }
        info
    }

    pub fn invite(&self) -> &str { &self.invitation }

    pub fn credential(&self) -> String {
        self.pair.lock().unwrap().as_ref().map(|p|p.key.clone()).unwrap_or_else(||self.invitation.clone())
    }

    pub fn approve(&self, code: &str) -> Result<()> {
        let mut guard=self.pair.lock().unwrap();
        let p=guard.as_mut().context("No pairing request")?;
        ensure!(p.valid()&&!p.approved&&p.code==code,"Pairing code mismatch or expired");
        p.approved=true;
        p.since=Instant::now();
        p.last=p.since;
        Ok(())
    }

    pub fn live(&self) -> bool {
        self.pair.lock().unwrap().as_ref().is_some_and(|p|p.approved&&p.valid()&&p.last.elapsed()<Duration::from_secs(18))
    }

    // Recheck the epoch after reading a request, so parallel uses of a
    // consumed invitation or requests still in flight at logout fail closed.
    pub fn authorize(&self, op:&str, key:&str, peer:IpAddr) -> Result<Option<V>> {
        let mut guard=self.pair.lock().unwrap();
        if op=="pair" {
            ensure!(guard.is_none()&&key==self.invitation&&self.started.elapsed()<Duration::from_secs(600),
                "Invitation already used or expired");
            let code=hex_id(4).to_uppercase();
            let key=token();
            let now=Instant::now();
            let result=json!({"code":code,"key":key});
            *guard=Some(Pair{key,peer,code,approved:false,revoked:false,since:now,last:now});
            return Ok(Some(result))
        }
        let p=guard.as_mut().context("Pair on this computer first")?;
        ensure!(p.valid()&&p.key==key&&p.peer==peer,"Connection expired or device changed");
        if op=="disconnect" {
            p.key=token();
            p.revoked=true;
            return Ok(Some(json!({})))
        }
        if op=="paired" {return Ok(Some(json!({"approved":p.approved,"code":p.code})))}
        ensure!(p.approved,"Approve the code on the computer first");
        p.last=Instant::now();
        Ok(None)
    }
}
