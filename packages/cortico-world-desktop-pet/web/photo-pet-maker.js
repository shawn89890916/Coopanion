import {buildPhotoPetPackage,loadPhotoPetBody,paintPhotoPetSprite} from './photo-pet-archive.js';

const N=512, MAX_BYTES=20*1024*1024;
const TYPE=/^image\/(jpeg|png|webp|avif|gif)$/i, EXT=/\.(jpe?g|png|webp|avif|gif)$/i;
const SLOTS=['idle','wave','jump'];
const words={
 zh:{title:'照片桌宠',hint:'至少选一张照片。没单独选照片的动作会沿用默认头像',choose:'选择照片',empty:'选择照片后调整头像',crop:'用方向键移动，按加减键缩放',shape:'头像框',round:'圆形',square:'圆角方形',oval:'椭圆',zoom:'缩放',reset:'重置',idle:'默认头像',wave:'打招呼',jump:'跳一下',extra:'给动作单独选照片',remove:'沿用默认头像',auto:'自动抠头像',action:'设为桌宠',close:'关闭',local:'照片在本机处理，不上传',reading:'正在打开照片…',ready:'拖动照片调整位置',autoBusy:'正在本机抠头像…',autoDone:'头像已抠好，可以继续拖动调整',noFace:'这张照片没找到清晰头像，可以手动调整',file:'请选择 PNG、JPG、WebP、AVIF 或 GIF，最大 20 MB',decode:'打不开这张照片，请换一张或缩小后再试',busy:'正在创建并切换桌宠…',failed:'没能设为桌宠，请再试一次', activate:'已经导入，但没能切换。可以在形象列表里选它'},
 en:{title:'Photo Pet',hint:'Add at least one photo. Actions without their own photo use your default',choose:'Choose a photo',empty:'Choose a photo to frame the head',crop:'Use arrows to move the photo and plus or minus to zoom',shape:'Head frame',round:'Circle',square:'Rounded square',oval:'Oval',zoom:'Zoom',reset:'Reset',idle:'Default photo',wave:'Wave',jump:'Hop',extra:'Choose separate photos for actions',remove:'Use default photo',auto:'Automatic cutout',action:'Use as desktop pet',close:'Close',local:'Your photos stay on this device',reading:'Opening photo…',ready:'Drag the photo to frame the head',autoBusy:'Cutting out the head on this device…',autoDone:'Cutout ready. Drag to adjust it',noFace:'No clear head detected. You can frame the photo manually',file:'Choose a PNG, JPG, WebP, AVIF or GIF under 20 MB',decode:'Could not open the photo. Choose another or resize it',busy:'Creating and switching your pet…',failed:'Could not switch to the new pet. Try again', activate:'Imported, but could not select it. You can choose it in the Appearance list'}
};
const newPosition=()=>({z:1,x:0,y:0});
const newSlot=()=>({original:null,cut:null,auto:false,shape:'round',manual:newPosition(),isolated:newPosition(),seq:0,edits:0});
function fileData(file,win){
 return new Promise((resolve,reject)=>{const reader=new win.FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reader.onabort=reject;reader.readAsDataURL(file)});
}
function dispose(entry){entry.seq++;entry.original?.removeAttribute('src');entry.cut?.image?.close?.();entry.original=entry.cut=null}
function canvas(doc,size=N){const c=doc.createElement('canvas');c.width=c.height=size;return c}
function transform(entry){
 const src=entry.auto&&entry.cut?entry.cut.image:entry.original;
 if(!src)return null;
 const w0=src.naturalWidth??src.width,h0=src.naturalHeight??src.height;
 const pos=entry.auto?entry.isolated:entry.manual;
 if(entry.auto){
  const [bx,by,bw,bh]=entry.cut.bounds, ratio=Math.min(N*.88/bw,N*.92/bh)*pos.z;
  pos.x=Math.max(-N*.67,Math.min(N*.67,pos.x));pos.y=Math.max(-N*.67,Math.min(N*.67,pos.y));
  return [src,(N-bw*ratio)/2-bx*ratio+pos.x,(N-bh*ratio)/2-by*ratio+pos.y,w0*ratio,h0*ratio];
 }
 const s=Math.max(N/w0,N/h0)*pos.z,w=w0*s,h=h0*s;
 pos.x=Math.max((N-w)/2,Math.min((w-N)/2,pos.x));pos.y=Math.max((N-h)/2,Math.min((h-N)/2,pos.y));
 return [src,(N-w)/2+pos.x,(N-h)/2+pos.y,w,h];
}
function mask(ctx,shape){
 ctx.beginPath();
 if(shape==='square'){if(ctx.roundRect)ctx.roundRect(8,8,496,496,97);else ctx.rect(8,8,496,496)}
 else ctx.ellipse(256,256,shape==='oval'?198:248,248,0,0,Math.PI*2);
}
function renderHead(ctx,entry){
 ctx.clearRect(0,0,N,N);const px=transform(entry);if(!px)return;
 ctx.save();if(!entry.auto){mask(ctx,entry.shape);ctx.clip()}ctx.drawImage(...px);ctx.restore()
}
/** Trusted wardrobe only; closes and clears photo references when done. */
export function mountPhotoPetMaker({install,cutout},doc=document){
 if(typeof install!=='function')throw new TypeError('Photo pet installer is required');
 const win=doc.defaultView;
 let live=null;
 function open(trigger){
  if(live?.dialog.open)return;
  const opener=trigger?.isConnected?trigger:doc.activeElement, t=words[(doc.documentElement.lang||'zh').toLowerCase().startsWith('en')?'en':'zh'];
  if(!doc.head.querySelector('[data-ppm-style]')){
   const link=doc.createElement('link');link.rel='stylesheet';link.href=new URL('./photo-pet-maker.css',import.meta.url).href;link.dataset.ppmStyle='';doc.head.append(link)
  }
  const dialog=doc.createElement('dialog');dialog.className='ppm';dialog.setAttribute('aria-labelledby','ppm-title');
  dialog.innerHTML=`<div class="ppm-chrome"><div><h2 id="ppm-title">${t.title}</h2><p>${t.hint}</p></div><button class="ppm-close" type="button" aria-label="${t.close}">×</button></div>
  <div class="ppm-columns"><section class="ppm-editor"><div class="ppm-file-wrap"><label class="ppm-choose" for="ppm-photo">${t.choose}</label><input id="ppm-photo" class="ppm-sr" type="file" accept="image/png,image/jpeg,image/webp,image/avif,image/gif"><span class="ppm-edit-label"></span><button class="ppm-drop" type="button" hidden>${t.remove}</button></div><div class="ppm-crop"><canvas width="512" height="512" aria-label="${t.crop}" tabindex="-1"></canvas><span>${t.empty}</span></div>
  <fieldset class="ppm-tools" disabled><legend class="ppm-sr">${t.shape}</legend><label class="ppm-auto" hidden><input type="checkbox">${t.auto}</label><div class="ppm-shapes"><button data-shape="round" aria-pressed="true" type="button">${t.round}</button><button data-shape="square" aria-pressed="false" type="button">${t.square}</button><button data-shape="oval" aria-pressed="false" type="button">${t.oval}</button></div><div class="ppm-zoom"><label for="ppm-zoom">${t.zoom}</label><input id="ppm-zoom" type="range" min="1" max="3" step=".01" value="1"><output for="ppm-zoom">100%</output><button class="ppm-reset" type="button">${t.reset}</button></div></fieldset></section>
  <section class="ppm-preview"><div class="ppm-stage" aria-hidden="true"><span class="ppm-shadow"></span><canvas class="ppm-scene" width="256" height="256"></canvas><span class="ppm-placeholder">✦</span></div>
  <div class="ppm-actions"><button data-motion="wave" type="button">${t.wave}</button><button data-motion="jump" type="button">${t.jump}</button></div></section></div>
  <details class="ppm-extra"><summary>${t.extra}</summary><div role="group" aria-label="${t.extra}"><button data-slot="idle" type="button" aria-pressed="true">${t.idle}</button><button data-slot="wave" type="button" aria-pressed="false">${t.wave}</button><button data-slot="jump" type="button" aria-pressed="false">${t.jump}</button></div></details>
  <p class="ppm-status" role="status" aria-live="polite">${t.local}</p><div class="ppm-footer"><button class="ppm-set" type="button" disabled>${t.action}</button></div>`;
  doc.body.append(dialog);
  const q=sel=>dialog.querySelector(sel), all=sel=>[...dialog.querySelectorAll(sel)];
  const file=q('#ppm-photo'), field=q('.ppm-tools'), frame=q('.ppm-crop canvas'), scene=q('.ppm-scene'), stage=q('.ppm-stage'), status=q('.ppm-status'), apply=q('.ppm-set'), zoom=q('#ppm-zoom'), percent=q('output'), close=q('.ppm-close'), remove=q('.ppm-drop'), autoLabel=q('.ppm-auto'), toggle=autoLabel.querySelector('input'), extra=q('.ppm-extra'), mode=win.matchMedia('(prefers-reduced-motion: reduce)');
  const frameCtx=frame.getContext('2d'), sceneCtx=scene.getContext('2d'), head=canvas(doc), headCtx=head.getContext('2d');
  let selected='idle', pose='idle', busy=false, drag=null, timer=0, alive=true, sceneId=0;
  const slots=Object.fromEntries(SLOTS.map(id=>[id,newSlot()]));
  live={dialog,isBusy:()=>busy};
  const active=()=>slots[selected], position=()=>active().auto?active().isolated:active().manual;
  function say(text,error=false){status.textContent=text;status.dataset.error=String(error)}
  function refresh(){
   const e=active(), hasAny=SLOTS.some(id=>slots[id].original);
   field.disabled=!e.original||busy;file.disabled=busy;close.disabled=busy;apply.disabled=!hasAny||busy;
   frame.tabIndex=e.original&&!busy?0:-1;frame.setAttribute('aria-disabled',String(!e.original||busy));
   dialog.toggleAttribute('data-photo-ready',!!e.original);dialog.toggleAttribute('data-photo-preview',hasAny);
   dialog.setAttribute('aria-busy',String(busy));autoLabel.hidden=!e.cut;toggle.checked=e.auto;
   remove.hidden=selected==='idle'||!e.original;remove.disabled=busy;
   file.setAttribute('aria-label',t.choose+' · '+t[selected]);q('.ppm-edit-label').textContent=t[selected];
   for(const b of all('[data-slot]')){b.setAttribute('aria-pressed',String(b.dataset.slot===selected));b.disabled=busy;b.toggleAttribute('data-framed',!!slots[b.dataset.slot].original)}
   for(const b of all('[data-shape]'))b.setAttribute('aria-pressed',String(!e.auto&&b.dataset.shape===e.shape));
  }
  function firstPhoto(){return slots.idle.original?slots.idle:SLOTS.map(id=>slots[id]).find(e=>e.original)}
  function renderScene(){
   const stamp=++sceneId, action=pose, use=(slots[action]?.original&&slots[action])||firstPhoto();
   void loadPhotoPetBody(action).then(body=>{
    if(!alive||stamp!==sceneId)return;
    if(use)renderHead(headCtx,use);
    paintPhotoPetSprite(sceneCtx,use?head:null,action,body);
   }).catch(()=>{if(alive&&stamp===sceneId)sceneCtx.clearRect(0,0,256,256)});
  }
  function draw(){
   const e=active(), pos=position(), px=transform(e);
   frameCtx.clearRect(0,0,N,N);
   if(px){
    frameCtx.drawImage(...px);
    if(!e.auto){
     mask(frameCtx,e.shape);frameCtx.rect(0,0,N,N);frameCtx.fillStyle='#21153385';frameCtx.fill('evenodd');
     mask(frameCtx,e.shape);frameCtx.strokeStyle='#fff';frameCtx.lineWidth=3;frameCtx.stroke();
    }
   }
   zoom.value=String(pos.z);percent.value=Math.round(pos.z*100)+'%';
   renderScene();
  }
  function select(id){
   selected=id;drag=null;stopMotion();pose=id;refresh();draw();say(active().original?t.ready:t.local)
  }
  function scale(value){
   const p=position(), next=Math.max(1,Math.min(3,value));active().edits++;
   p.x*=next/p.z;p.y*=next/p.z;p.z=next;draw()
  }
  function reset(){
   const e=active();e.edits++;if(e.auto)e.isolated=newPosition();else e.manual=newPosition();draw()
  }
  function validCut(result){
   if(!result?.image||!Array.isArray(result.bounds)||result.bounds.length!==4)return false;
   const [x,y,w,h]=result.bounds;
   return [x,y,w,h].every(Number.isFinite)&&x>=0&&y>=0&&w>1&&h>1&&x+w<=result.image.width&&y+h<=result.image.height;
  }
  async function detect(e,id,n,decoded){
   if(typeof cutout!=='function'||typeof win.createImageBitmap!=='function')return;
   const edits=e.edits;let result=null;
   if(id===selected)say(t.autoBusy);
   try{result=await cutout(await win.createImageBitmap(decoded))}catch{}
   if(!alive||e.seq!==n||e.original!==decoded){
    result?.image?.close?.();return;
   }
   if(!validCut(result)){
    result?.image?.close?.();if(id===selected&&!busy)say(t.noFace);return;
   }
   e.cut=result;if(e.edits===edits&&!busy)e.auto=true;
   if(id===selected&&!busy){refresh();draw();say(e.auto?t.autoDone:t.ready)}
  }
  async function load(input){
   const id=selected,e=slots[id], n=++e.seq;
   if(!input||busy)return;
   if(input.size>MAX_BYTES||(input.type?!TYPE.test(input.type):!EXT.test(input.name))){say(t.file,true);return}
   say(t.reading);
   try{
    const data=await fileData(input,win);if(n!==e.seq||!alive)return;
    const candidate=new win.Image();candidate.src=data;await candidate.decode();
    if(n!==e.seq||!alive){candidate.removeAttribute('src');return}
    if(!candidate.naturalWidth||!candidate.naturalHeight||candidate.naturalWidth*candidate.naturalHeight>50e6)throw Error('Image dimensions');
    e.original?.removeAttribute('src');e.cut?.image?.close?.();e.cut=null;e.auto=false;e.original=candidate;
    e.manual=newPosition();e.isolated=newPosition();e.edits=0;
    refresh();draw();if(id===selected)say(t.ready);
    void detect(e,id,n,candidate);
   }catch{if(n===e.seq&&alive&&id===selected)say(t.decode,true)}
  }
  function stopMotion(){win.clearTimeout(timer);delete stage.dataset.motion}
  mode.addEventListener('change',stopMotion);
  file.addEventListener('change',()=>{const input=file.files?.[0];if(input)void load(input);file.value=''});
  for(const button of all('[data-slot]'))button.addEventListener('click',()=>select(button.dataset.slot));
  extra.addEventListener('toggle',()=>{if(!extra.open&&selected!=='idle'&&!busy)select('idle')});
  remove.addEventListener('click',()=>{if(selected==='idle'||busy)return;dispose(active());slots[selected]=newSlot();refresh();draw();say(t.local)});
  toggle.addEventListener('change',()=>{const e=active();e.edits++;e.auto=!!e.cut&&toggle.checked;refresh();draw()});
  for(const item of all('[data-shape]'))item.addEventListener('click',()=>{const e=active();e.edits++;e.auto=false;e.shape=item.dataset.shape;refresh();draw()});
  zoom.addEventListener('input',()=>scale(Number(zoom.value)));q('.ppm-reset').addEventListener('click',reset);
  frame.addEventListener('keydown',e=>{
   if(!active().original||busy||e.metaKey||e.ctrlKey||e.altKey)return;
   const step=e.shiftKey?20:7,p=position();
   switch(e.key){
    case 'ArrowLeft':p.x-=step;break;case 'ArrowRight':p.x+=step;break;
    case 'ArrowUp':p.y-=step;break;case 'ArrowDown':p.y+=step;break;
    case '+':case '=':e.preventDefault();scale(p.z+.1);return;
    case '-':case '_':e.preventDefault();scale(p.z-.1);return;
    case 'Home':e.preventDefault();reset();return;default:return;
   }e.preventDefault();active().edits++;draw()
  });
  frame.addEventListener('pointerdown',e=>{
   if(!active().original||busy||e.button!==0||drag)return;
   drag={id:e.pointerId,x:e.clientX,y:e.clientY};frame.setPointerCapture(e.pointerId)
  });
  frame.addEventListener('pointermove',e=>{
   if(drag?.id!==e.pointerId)return;
   const s=N/frame.getBoundingClientRect().width,p=position();p.x+=(e.clientX-drag.x)*s;p.y+=(e.clientY-drag.y)*s;
   drag.x=e.clientX;drag.y=e.clientY;active().edits++;draw()
  });
  for(const type of ['pointerup','pointercancel','lostpointercapture'])frame.addEventListener(type,e=>{if(drag?.id===e.pointerId)drag=null});
  for(const button of all('[data-motion]'))button.addEventListener('click',()=>{
   stopMotion();pose=button.dataset.motion;renderScene();
   if(!mode.matches){void stage.offsetWidth;stage.dataset.motion=pose;timer=win.setTimeout(()=>{stopMotion();pose=selected;renderScene()},650);}
  });
  function closeDialog(){if(!busy)dialog.close()}
  close.addEventListener('click',closeDialog);
  dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault()});
  dialog.addEventListener('close',()=>{
   alive=false;drag=null;sceneId++;for(const e of Object.values(slots))dispose(e);
   stopMotion();mode.removeEventListener('change',stopMotion);
   frameCtx.clearRect(0,0,N,N);sceneCtx.clearRect(0,0,256,256);headCtx.clearRect(0,0,N,N);
   dialog.remove();if(live?.dialog===dialog)live=null;(opener?.isConnected?opener:doc.querySelector('.make-photo-pet,.figure[aria-pressed=true]'))?.focus();
  },{once:true});
  apply.addEventListener('click',async()=>{
   if(!firstPhoto()||busy)return;
   drag=null;busy=true;refresh();say(t.busy);const snapshots={};
   for(const id of SLOTS){
    const source=id==='idle'?firstPhoto():slots[id];if(!source.original)continue;
    const snap=canvas(doc);renderHead(snap.getContext('2d'),source);snapshots[id]=snap;
   }
   try{
    const result=await install(()=>buildPhotoPetPackage(snapshots));
    if(result?.installed&&!result.ok){
     busy=false;refresh();say(t.activate,true);apply.disabled=true;close.focus();return;
    }
    if(!result?.ok)throw Error('Import failed');
    busy=false;closeDialog();
   }catch{busy=false;refresh();say(t.failed,true);apply.focus()}
   finally{for(const snap of Object.values(snapshots))snap.width=snap.height=1;}
  });
  refresh();dialog.showModal();file.focus();draw();
  for(const id of ['wave','jump','step-a','step-b'])void loadPhotoPetBody(id).catch(()=>{});
 }
 return {open,close:()=>{if(live?.dialog.open&&!live.isBusy())live.dialog.close()}};
}
