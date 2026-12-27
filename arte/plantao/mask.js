// Desenha as máscaras (formas, sulcos e rostos) em 384 px
const {chromium}=require('playwright'),fs=require('fs');const j=JSON.parse(fs.readFileSync('m.json'));
(async()=>{const b=await chromium.launch(),p=await b.newPage();const o=await p.evaluate(async j=>{const r={};for(const k in j){const i=new Image();i.src='data:image/svg+xml,'+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -2 68 68" width="384" height="384">${j[k]}</svg>`);await i.decode();const c=document.createElement('canvas');c.width=c.height=384;c.getContext('2d').drawImage(i,0,0);r[k]=c.toDataURL().split(',')[1]}return r},j);
for(const k in o)fs.writeFileSync('out/'+k+'.png',Buffer.from(o[k],'base64'));await b.close()})()
