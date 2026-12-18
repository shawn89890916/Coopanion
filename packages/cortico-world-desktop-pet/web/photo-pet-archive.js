/* The archive contains only four rendered sprites and this fixed, offline figure. */
export const buildPhotoPetPackage = (() => {
  "use strict";
  const runtime = `export function createPhotoPet(base, { kit, host, loadImage }) {
    const sprite = document.createElementNS("http://www.w3.org/2000/svg","image");
    for (const [k,v] of Object.entries({width:"256",height:"256",preserveAspectRatio:"xMidYMax meet"})) sprite.setAttribute(k,v);
    const files = Object.fromEntries(["idle","wave","step-a","step-b","jump"].map(p=>[p,new URL(p+".png",base).href]));
    let now=0, waveUntil=0, prev=null, reduce=false, cue="wave";
    for(const path of Object.values(files)) if(typeof loadImage==="function") void Promise.resolve(loadImage(path)).catch(()=>{});
    const figure = {
      extent:[52,40,204,256], hits:[[128,110,68],[128,215,42]],
      draw(group,_f,frame) {
        let p="idle";
        if(now<waveUntil) p=cue;
        else if(!reduce && (frame?.mode==="walk"||frame?.mode==="run")) p=Math.floor(now*(frame.mode==="run"?10:6))%2?"step-a":"step-b";
        if(sprite.parentNode!==group)group.appendChild(sprite);
        if(p!==prev){sprite.setAttribute("href",files[p]);prev=p;}
      },
      poke(point) {cue="wave";waveUntil=now+.85;return {part:point.y<151?"head":"body"};}
    };
    const pet=kit.createBody(host,{figure});
    const step=pet.step.bind(pet), act=pet.do.bind(pet), set=pet.set.bind(pet);
    pet.step=(dt,draw)=>{if(Number.isFinite(dt)&&dt>0) now+=Math.min(.12,dt);return step(dt,draw);};
    pet.set=value=>{if(value?.motion) reduce=value.motion==="low" || (value.motion==="system" && document.defaultView?.matchMedia("(prefers-reduced-motion: reduce)").matches===true);return set(value);};
    pet.do=word=>{if(word==="wave"||word==="greet"){cue="wave";waveUntil=now+.85;return true;}if(word==="hop"||word==="jump"){cue="jump";waveUntil=now+.50;}return act(word);};
    return pet;
  };\n`;
  const crcTable=Uint32Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n;});
  function crc(bytes){let n=0xffffffff;for(const b of bytes)n=crcTable[(n^b)&255]^(n>>>8);return (n^0xffffffff)>>>0;}
  function zip(files){
    let pos=0,totalCentral=0;const locals=[],central=[],enc=new TextEncoder();
    for(const [name,body] of files) {
      const n=enc.encode(name),b=typeof body==="string"?enc.encode(body):body,sum=crc(b),lh=new Uint8Array(30+n.length),ch=new Uint8Array(46+n.length);
      const l=new DataView(lh.buffer),c=new DataView(ch.buffer);
      l.setUint32(0,0x04034b50,true);l.setUint16(4,20,true);l.setUint16(12,33,true);l.setUint32(14,sum,true);
      l.setUint32(18,b.length,true);l.setUint32(22,b.length,true);l.setUint16(26,n.length,true);lh.set(n,30);
      c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(14,33,true);c.setUint32(16,sum,true);
      c.setUint32(20,b.length,true);c.setUint32(24,b.length,true);c.setUint16(28,n.length,true);c.setUint32(42,pos,true);ch.set(n,46);
      locals.push(lh,b);central.push(ch);pos+=lh.length+b.length;totalCentral+=ch.length;
    }
    const end=new DataView(new ArrayBuffer(22));
    end.setUint32(0,0x06054b50,true);end.setUint16(8,files.length,true);end.setUint16(10,files.length,true);end.setUint32(12,totalCentral,true);end.setUint32(16,pos,true);
    return new Blob([...locals,...central,end.buffer],{type:"application/zip"});
  }
  const toBytes=canvas=>new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?blob.arrayBuffer().then(b=>resolve(new Uint8Array(b)),reject):reject(new Error("Could not encode pet")), "image/png"));
  async function draw(heads,pose) {
    const canvas=document.createElement("canvas");canvas.width=canvas.height=256;
    const ctx=canvas.getContext("2d",{alpha:true});ctx.imageSmoothingQuality="high";
    const body=await loadPhotoPetBody(pose);
    paintPhotoPetSprite(ctx,heads[pose]||heads.idle,pose,body);
    return toBytes(canvas);
  }
  return async function buildPhotoPetPackage(heads){
    if(!(heads?.idle instanceof HTMLCanvasElement))throw new TypeError("Expected a default portrait");
    // Caller passes immutable render canvases. Original photo files and metadata are never archived.
    const entropy=Array.from(crypto.getRandomValues(new Uint8Array(8)),n=>n.toString(16).padStart(2,"0")).join("");
    const manifest={manifest:2,api:2,id:"photo-"+entropy,version:"1.0.0",name:{zh:"我的照片桌宠",en:"My Photo Pet"},about:{zh:"用本地照片制作的小桌宠",en:"A desktop pet made with a local photo"},entry:"figure.js",export:"createPhotoPet",thumb:"idle.png",vocab:[],parts:[{id:"head",name:{zh:"头",en:"Head"}},{id:"body",name:{zh:"身体",en:"Body"}}]};
    const poses=["idle","wave","step-a","step-b","jump"];
    const images=await Promise.all(poses.map(async p=>[p+".png",await draw(heads,p)]));
    return {zip:zip([["figure.json",JSON.stringify(manifest,null,2)],["figure.js",runtime],...images]),id:manifest.id};
  };
})();

const assets={idle:"idle",wave:"wave","step-a":"walk-a","step-b":"walk-b",jump:"jump"};
const shots={idle:[129,49,254],wave:[132,49,253],"step-a":[128,43,254],"step-b":[128,42,254],jump:[131,34,239]};
const cache=new Map();
export function loadPhotoPetBody(pose){
 if(!assets[pose])return Promise.reject(new Error("Unknown pose"));
 if(!cache.has(pose)){
  const body=new Image();body.src=new URL("./photo-pet-bodies/"+assets[pose]+".webp",import.meta.url).href;
  cache.set(pose,body.decode().then(()=>body).catch(err=>{cache.delete(pose);throw err}));
 }
 return cache.get(pose);
}
export function paintPhotoPetSprite(ctx,head,pose,body){
 ctx.clearRect(0,0,256,256);ctx.drawImage(body,0,0,256,256);
 if(head){const [x,y,w]=shots[pose];ctx.drawImage(head,x/2,y/2,w/2,w/2);}
}
