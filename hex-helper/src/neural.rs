// SPDX-License-Identifier: AGPL-3.0-only
use crate::common::*;
pub fn python() -> Option<PathBuf> {
    crate::runtime::selected(&data().join("neural-runtime-v1"))
}
pub fn complete(path:&Path)->bool{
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
    worker_with(&py, &path, kind, profile)
}
pub fn worker_with(py:&Path,path:&Path,kind:&str,profile:&str)->Result<LineWorker>{
    LineWorker::translation(Command::new(py).args(["-I","-B","-X","utf8","-u","-c",include_str!("neural.py"),kind]).arg(path).arg(profile)
       .env("HF_HUB_OFFLINE","1").env("TRANSFORMERS_OFFLINE","1").env("TOKENIZERS_PARALLELISM","false"))
}
const PACKAGES:&[&str]=&["torch>=2.6,<3","transformers>=4.53,<5","sentencepiece>=0.2,<1","huggingface_hub>=0.30,<1","protobuf>=4,<7"];
const IMPORTS:&str="import torch,sentencepiece,huggingface_hub,google.protobuf; from transformers import AutoTokenizer,AutoModelForSeq2SeqLM,M2M100ForConditionalGeneration,T5ForConditionalGeneration; assert tuple(map(int,torch.__version__.split('.')[:2]))>=(2,6)";
pub fn repair()->Result<V>{
    crate::runtime::repair(&data().join("neural-runtime-v1"),PACKAGES,IMPORTS,2400)
}
pub fn install(kind:&str,stage:&Path)->Result<V>{
    if python().is_none(){
        let rt=data().join("neural-runtime-v1");
        crate::runtime::setup(&rt,PACKAGES,IMPORTS,2400)?;
    }
    if kind=="neural-runtime" || model(kind).is_some(){return Ok(json!({"reused":true}));}
    let target=private(data().join("translator-models"))?.join(if kind=="nllb" {"nllb-600m"} else {"madlad400-3b-mt"});
    ensure!(!target.exists(),"Incomplete model directory already exists");
    let download=stage.join("model");
    let (rc,_,_)=command(Command::new(python().unwrap()).args(["-I","-c",include_str!("download_neural.py"),kind]).arg(&download),7200,None)?;
    ensure!(rc==0 && complete(&download),"Model download incomplete");
    fs::rename(download,target)?;
    Ok(json!({"ready":true}))
}
