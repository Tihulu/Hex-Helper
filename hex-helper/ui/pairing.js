// SPDX-License-Identifier: AGPL-3.0-only
// One bounded QR format for an ASCII private URL. Version 5-L, byte mode,
// one Reed-Solomon block, mask 0. No request goes to a QR service.
function privateLinkMatrix(url){
 const bytes=Array.from(url,c=>c.charCodeAt(0));
 if(bytes.length>106||bytes.some(x=>x>127))throw Error("Invalid private link");
 const data=[64|(bytes.length>>4)];
 let low=bytes.length<<4;
 for(const x of bytes){data.push((low&255)|(x>>4));low=x<<4}
 data.push(low&255);
 for(let pad=0;data.length<108;pad++)data.push(pad%2?17:236);
 function mul(a,b){
  let product=0;
  while(b){if(b&1)product^=a;b>>=1;a=(a<<1)^((a&128)?285:0)}
  return product
 }
 let g=[1];
 for(let i=0,root=1;i<26;i++,root=mul(root,2)){
  g.push(0);
  for(let j=g.length-1;j>0;j--)g[j]^=mul(g[j-1],root)
 }
 const coded=data.concat(Array(26).fill(0));
 for(let i=0;i<data.length;i++){
  const factor=coded[i];
  for(let j=0;j<g.length;j++)coded[i+j]^=mul(g[j],factor)
 }
 coded.splice(0,data.length,...data);
 const n=37,m=Array.from({length:n},()=>Array(n).fill(null));
 function square(x,y,r,ink){
  for(let i=-r;i<=r;i++)for(let j=-r;j<=r;j++)
   if(m[y+i]&&m[y+i][x+j]===null)m[y+i][x+j]=Number(ink(Math.max(Math.abs(i),Math.abs(j))))
 }
 for(const [x,y] of [[3,3],[33,3],[3,33]])square(x,y,4,d=>d!==2&&d!==4);
 square(30,30,2,d=>d!==1);
 for(let i=8;i<n-8;i++)m[i][6]=m[6][i]=1-i%2;
 for(let i=0;i<15;i++){
  const b=(0x77c4>>i)&1;
  m[i<6?i:i<8?i+1:n-15+i][8]=b;
  m[8][i<8?n-1-i:i===8?7:14-i]=b
 }
 m[n-8][8]=1;
 let bit=0,up=true;
 for(let x=n-1;x>0;x-=2){
  if(x===6)x--;
  for(let i=0;i<n;i++){
   const y=up?n-1-i:i;
   for(let j=x;j>=x-1;j--)if(m[y][j]===null){
    m[y][j]=((coded[bit>>3]>>(7-bit%8))&1)^Number((y+j)%2===0);
    bit++
   }
  }
  up=!up
 }
 return m
}
function privateLinkCode(url){
 const matrix=privateLinkMatrix(url),canvas=document.createElement("canvas");
 canvas.width=canvas.height=(matrix.length+8)*6;
 const ctx=canvas.getContext("2d");
 ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.fillStyle="#000";
 matrix.forEach((row,y)=>row.forEach((ink,x)=>{if(ink)ctx.fillRect((x+4)*6,(y+4)*6,6,6)}));
 canvas.style.maxWidth="100%";canvas.style.height="auto";canvas.style.margin="12px auto";
 canvas.style.display="block";canvas.setAttribute("aria-label","QR");
 return canvas
}
