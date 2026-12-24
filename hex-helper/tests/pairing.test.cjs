// SPDX-License-Identifier: AGPL-3.0-only
// Reference matrices from ReportLab QRCode(5,1), QR8bitByte and makeImpl(false,0).
const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict");
const make=vm.runInNewContext(fs.readFileSync(require.resolve("../ui/pairing.js"),"utf8")+"\nprivateLinkMatrix");
for(const [url,digest] of [
 ["http://192.168.178.20:8765/#"+"s".repeat(43),"a89591c4b92da78dc4ce00d9513390f50b084aa9ee4e3dbd6308c4fbefeb447a"],
 ["http://100.127.255.254:65535/#"+"Z".repeat(43),"5ce86ce2dd8b9b0e6cc00c4d785b48adf8b80ae0159d3eca85be7f88994504c0"]
]){
 const pixels=make(url).flat();
 assert.equal(pixels.length,37*37);
 assert(pixels.every(x=>x===1||x===0));
 assert.equal(require("node:crypto").createHash("sha256").update(Buffer.from(pixels)).digest("hex"),digest)
}
assert.throws(()=>make("a".repeat(107)));
console.log("LAN and Tailscale private link QR matrices OK");
