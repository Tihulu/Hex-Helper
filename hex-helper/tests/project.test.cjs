// SPDX-License-Identifier: AGPL-3.0-only
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const ui=name=>fs.readFileSync(path.join(__dirname,"..","ui",name),"utf8");
const context=vm.createContext({touched:false});
vm.runInContext(ui("project.js"),context);
const read=text=>JSON.parse(JSON.stringify(context.parseSavedProject(text)));
const makeHtml=d=>ui("lesson.html").replace("@@DATA@@",()=>JSON.stringify(d)
 .replaceAll("<","\\u003c").replaceAll(">","\\u003e").replaceAll("&","\\u0026"));
const draft={
 title:"Ölçümler",summary:"∆t < 2 s",theme:"forest",lang:"tr",
 sections:[{title:"Gecikme",body:"İki ayrı kayıt",notes:"</script><script>touched=true</script>",
  refs:[2,3,5],webRefs:[1],visual:{kind:"comparison"},photo:{alt:"<img src=x>",credit:"Lab"}}],
 sources:["One","Two","Three","Four","Five"],web:[{title:"Data",url:"https://example.org"}]
};

assert.deepEqual(read("\uFEFF"+JSON.stringify({version:1,draft})),draft);
const html=makeHtml(draft).replace(/<body\b[^>]*>/,'$&<script>touched=true</script>');
assert.ok(html.includes("<script>touched=true</script>"));
assert.deepEqual(read(html),draft);
assert.equal(context.touched,false);

const partial=read(makeHtml({...draft,sources:[null,"Two",null,"", "Five"]}));
assert.deepEqual(partial.sources,["Two","Five"]);
assert.deepEqual(partial.sections[0].refs,[1,2]);
assert.deepEqual(partial.sections[0].webRefs,[1]);
for(const sources of [[],undefined]){
 const omitted=read(makeHtml({...draft,sources}));
 assert.deepEqual(omitted.sources,[]);
 assert.deepEqual(omitted.sections[0].refs,[]);
 assert.equal(omitted.sections[0].notes,draft.sections[0].notes)
}

const marker='<script id="data" type="application/json">';
for(const invalid of [
 "",JSON.stringify({version:12,draft}),JSON.stringify({version:1}),JSON.stringify(draft),
 "<!doctype html><script>touched=true</script>",html+marker+"{}</script>",
 html.replace(marker,marker+"touched=true;"),html.replace(marker,marker+"<img src=x>"),
 html.slice(0,html.indexOf(marker)+marker.length),makeHtml({...draft,sources:[{}]}),
 makeHtml({...draft,sections:[null]}),makeHtml({...draft,sections:[{title:"X",refs:{}}]})
])assert.throws(()=>read(invalid));
assert.equal(context.touched,false);
console.log("Passed saved-project import tests");
