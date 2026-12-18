/* A single-use classic worker: MediaPipe's pinned Emscripten bootstrap uses importScripts. */
let phase='start';
function report(stage) { phase=stage; self.postMessage({photoDiag:stage}); }
async function cutout(input) {
  report('worker-received');
  const scale=Math.min(1,768/Math.max(input.width,input.height));
  const w=Math.max(1,Math.round(input.width*scale)),h=Math.max(1,Math.round(input.height*scale));
  const canvas=new OffscreenCanvas(w,h),ctx=canvas.getContext('2d');
  try {ctx.drawImage(input,0,0,w,h);} finally {input.close();}
  report('import-vision');
  const {FilesetResolver,ImageSegmenter}=await import('/web/photo-cutout/vision.js');
  report('check-simd');
  if(!await FilesetResolver.isSimdSupported()) { report('no-simd'); return null; }
  report('resolve-assets');
  const vision=await FilesetResolver.forVisionTasks('/web/photo-cutout');
  report('create-segmenter');
  const segmenter=await ImageSegmenter.createFromOptions(vision,{baseOptions:{modelAssetPath:'/web/photo-cutout/selfie.tflite',delegate:'CPU'},runningMode:'IMAGE',outputCategoryMask:false,outputConfidenceMasks:true});
  try {
    let found=null;
    report('segment');
    segmenter.segment(canvas, ({confidenceMasks:m})=>{
      report(m?.length===6?'mask-six-classes':'mask-missing');
      if(m?.length!==6)return;
      const mw=m[1].width,mh=m[1].height,n=mw*mh;
      const hair=m[1].getAsFloat32Array(),face=m[3].getAsFloat32Array();
      const alpha=new Float32Array(n);
      let seed=-1,best=0;
      for(let i=0;i<n;i++){
        alpha[i]=Math.max(0,Math.min(1,hair[i]+face[i]));
        const center=1-0.55*Math.hypot((i%mw+.5)/mw-.5,(Math.floor(i/mw)+.5)/mh-.43);
        const score=face[i]*center;
        if(face[i]>=.56&&score>best){seed=i;best=score;}
      }
      if(seed<0)return;
      const queue=new Int32Array(n),used=new Uint8Array(n);
      let k=0,end=1,left=mw,right=-1,top=mh,bottom=-1;queue[0]=seed;used[seed]=1;
      const enqueue=(j)=>{if(j>=0&&j<n&&!used[j]&&alpha[j]>.32){used[j]=1;queue[end++]=j;}};
      while(k<end){
        const i=queue[k++],x=i%mw,y=(i-x)/mw;
        left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
        if(x>0)enqueue(i-1);if(x<mw-1)enqueue(i+1);enqueue(i-mw);enqueue(i+mw);
      }
      if(end<Math.max(20,n*.001)||right-left<5||bottom-top<5)return;
      const mask=new OffscreenCanvas(mw,mh),maskCtx=mask.getContext('2d'),pixels=maskCtx.createImageData(mw,mh);
      for(let i=0;i<n;i++)if(used[i]){
        const t=Math.max(0,Math.min(1,(alpha[i]-.32)/.49));
        pixels.data[4*i+3]=Math.round(255*t*t*(3-2*t));
      }
      maskCtx.putImageData(pixels,0,0);
      ctx.globalCompositeOperation='destination-in';ctx.drawImage(mask,0,0,w,h);
      const x=Math.floor(left*w/mw),y=Math.floor(top*h/mh);
      found={image:canvas.transferToImageBitmap(),bounds:[x,y,Math.ceil((right+1)*w/mw)-x,Math.ceil((bottom+1)*h/mh)-y]};
    });
    report(found?'cutout-found':'no-confident-mask');
    return found;
  } finally {segmenter.close();}
}
self.onmessage=async({data})=>{
  try {
    const result=data instanceof ImageBitmap ? await cutout(data) : null;
    if(result) self.postMessage(result,[result.image]); else self.postMessage(null);
  } catch(err) {
    const message=String(err?.message??'');
    const kind=/webgl|context|glcreate|gl context/i.test(message)?'webgl':/wasm|WebAssembly/i.test(message)?'wasm':/fetch|network|load|failed to import/i.test(message)?'asset-load':'other';
    report('error-'+phase+'-'+kind);
    self.postMessage(null);
  }
};
