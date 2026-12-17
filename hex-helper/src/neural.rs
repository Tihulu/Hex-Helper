// SPDX-License-Identifier: AGPL-3.0-only
use crate::common::*;
pub fn interpreter(root: &Path) -> PathBuf {
    root.join(if cfg!(windows) {"Scripts/python.exe"} else {"bin/python3"})
}
pub fn python() -> Option<PathBuf> {
    let rt=data().join("neural-runtime-v1");
    if rt.join(".hex-ready").is_file() && executable(&interpreter(&rt)) {return Some(interpreter(&rt));}
    None
}
fn complete(path:&Path)->bool{
    path.join("config.json").is_file()
        && (path.join("tokenizer.json").is_file() || path.join("sentencepiece.bpe.model").is_file() || path.join("spiece.model").is_file())
        && (path.join("model.safetensors").is_file() || path.join("pytorch_model.bin").is_file()
            || ["model.safetensors.index.json","pytorch_model.bin.index.json"].iter().any(|name| {
                let Ok(raw)=fs::read_to_string(path.join(name)) else {return false;};
                let Ok(index)=serde_json::from_str::<V>(&raw) else {return false;};
                index["weight_map"].as_object().is_some_and(|files| !files.is_empty() && files.values().all(|v|v.as_str().is_some_and(|name| !name.contains(['/','\\']) && path.join(name).is_file())))
            }))
}
pub fn model(kind:&str)->Option<PathBuf>{
    let (name,hf)=match kind{"nllb"=>("nllb-600m","models--facebook--nllb-200-distilled-600M"),"madlad"=>("madlad400-3b-mt","models--google--madlad400-3b-mt"),_=>return None};
    let mut dirs=vec![data().join("translator-models").join(name)];
    for (_,cfg) in crate::media::profiles(){dirs.push(PathBuf::from(cfg.s("model_dir")).join("translator-models").join(name));}
    if let Some(root)=env::var_os("HEX_HELPER_TRANSLATION_MODELS"){dirs.push(PathBuf::from(root).join(name));}
    let hfroot=env::var_os("HF_HOME").map(PathBuf::from).unwrap_or_else(||home().join(".cache/huggingface"));
    dirs.extend(fs::read_dir(hfroot.join("hub").join(hf).join("snapshots")).into_iter().flatten().flatten().map(|x|x.path()).take(30));
    dirs.into_iter().find(|p|p.is_absolute()&&complete(p))
}
pub fn worker(kind:&str,profile:&str)->Result<LineWorker>{
    let path=model(kind).context("Install or locate the translation model first")?;
    let py=python().context("Enable the neural translation runtime in AI Market")?;
    LineWorker::spawn(Command::new(py).args(["-I","-u","-c",include_str!("neural.py"),kind]).arg(path).arg(profile)
       .env("HF_HUB_OFFLINE","1").env("TRANSFORMERS_OFFLINE","1"))
}
pub fn install(kind:&str,stage:&Path)->Result<V>{
    if python().is_none(){
        let rt=data().join("neural-runtime-v1");
        ensure!(!rt.exists(),"Incomplete neural runtime. Move the neural-runtime-v1 folder aside and retry.");
        let (rc,_,_)=command(Command::new(exe("python3").or_else(||exe("python")).context("Install Python 3 (with venv) first")?).args(["-I","-c",include_str!("prepare_neural.py"),"runtime"]).arg(&rt),2400,None)?;
        if rc!=0 {let _=fs::remove_dir_all(&rt);bail!("Neural runtime setup failed. Check Python version, disk space and network.");}
        File::create(rt.join(".hex-ready"))?;
    }
    if kind=="neural-runtime" || model(kind).is_some(){return Ok(json!({"reused":true}));}
    let target=private(data().join("translator-models"))?.join(if kind=="nllb" {"nllb-600m"} else {"madlad400-3b-mt"});
    ensure!(!target.exists(),"Incomplete model directory already exists");
    let download=stage.join("model");
    let (rc,_,_)=command(Command::new(python().unwrap()).args(["-I","-c",include_str!("prepare_neural.py"),kind]).arg(&download),7200,None)?;
    ensure!(rc==0 && complete(&download),"Model download incomplete");
    fs::rename(download,target)?;
    Ok(json!({"ready":true}))
}
