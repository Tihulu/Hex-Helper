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
pub fn startup_issue(code:&str)->Option<&'static str>{
    Some(match code {
        "torch_import"=>"PyTorch failed to initialize. Repair the neural runtime.",
        "transformers_import"=>"Transformers model classes failed to load. Repair the neural runtime.",
        "cuda_import"=>"PyTorch CUDA library conflict. Repair the neural runtime.",
        "native_import"=>"Incompatible native libraries. Repair the neural runtime.",
        "vision"=>"Incompatible torchvision in the shared Python environment. Repair the neural runtime.",
        "audio_import"=>"Incompatible librosa in the shared Python environment. Repair the neural runtime.",
        "hub"=>"Incompatible huggingface-hub. Repair the neural runtime.",
        "numpy"=>"Incompatible NumPy. Repair the neural runtime.",
        "tokenizers_import"=>"Tokenizers library conflict. Repair the neural runtime.",
        "protobuf"=>"Protobuf failed to load. Repair the neural runtime.",
        "sentencepiece"=>"SentencePiece failed to load. Repair the neural runtime.",
        _=>return None,
    })
}

pub fn diagnose(a:&V)->Result<V>{
    let kind=a.req("kind")?;
    ensure!(matches!(kind,"nllb"|"madlad"),"Unknown translation model");
    let path=model(kind).context("Model files missing or incomplete. Check the model folder.")?;
    let py=python().context("Enable the Hex Helper neural runtime first")?;
    let mut cmd=Command::new(&py);
    cmd.args(["-I","-B","-X","utf8","-u","-c",include_str!("neural.py"),kind])
        .arg(&path).args(["light","--diagnose"]).env_remove("HEX_HELPER_MODEL_KEY");
    let (rc,out,err)=command(&mut cmd,60,None)?;
    let v:V=serde_json::from_str(out.lines().last().unwrap_or_default()).unwrap_or_default();
    if rc!=0 || v.is_null(){bail!("{}",crate::common::translation_failure(err.as_bytes()))}
    if let Some(reason)=startup_issue(v.s("reason")){bail!("{reason}")}
    ensure!(v.s("reason")!="weights","Tokenizer files missing or invalid. Check the model folder.");
    ensure!(v.yes("ready"),"Python runtime check failed");
    Ok(json!({"ready":true,"cuda":v.yes("cuda"),"mps":v.yes("mps"),"private":py.starts_with(data())}))
}

pub fn worker_with(py:&Path,path:&Path,kind:&str,profile:&str)->Result<LineWorker>{
    LineWorker::translation(Command::new(py).args(["-I","-B","-X","utf8","-u","-c",include_str!("neural.py"),kind]).arg(path).arg(profile)
       .env("HF_HUB_OFFLINE","1").env("TRANSFORMERS_OFFLINE","1").env("TOKENIZERS_PARALLELISM","false"))
}
const PACKAGES:&[&str]=&["torch>=2.6,<3","transformers>=4.53,<5","sentencepiece>=0.2,<1","huggingface_hub>=0.30,<1","protobuf>=4,<7"];
const IMPORTS:&str="import os; os.environ.update(USE_TF='0',USE_FLAX='0',USE_TORCH='1'); import torch,sentencepiece,huggingface_hub,google.protobuf; from transformers import AutoTokenizer,AutoModelForSeq2SeqLM,M2M100ForConditionalGeneration,T5ForConditionalGeneration; assert tuple(map(int,torch.__version__.split('.')[:2]))>=(2,6)";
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
