/* Single-use classic worker: the pinned WASM loaders use importScripts. */
const assets='/web/photo-cutout';
const modelAssetPath=assets+'/selfie.tflite';
let phase='start';
function report(stage) { phase=stage; self.postMessage({photoDiag:stage}); }
function isolate(canvas,ctx,w,h,mw,mh,hair,face) {
  const n=mw*mh;
  let found=null;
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
  return found;
}
async function visionMasks(canvas,ctx,w,h) {
  report('import-vision');
  const {FilesetResolver,ImageSegmenter}=await import('/web/photo-cutout/vision.js');
  report('check-simd');
  if(!await FilesetResolver.isSimdSupported()) { report('no-simd'); return null; }
  const vision=await FilesetResolver.forVisionTasks(assets);
  report('create-segmenter');
  const segmenter=await ImageSegmenter.createFromOptions(vision,{baseOptions:{modelAssetPath,delegate:'CPU'},runningMode:'IMAGE',outputCategoryMask:false,outputConfidenceMasks:true});
  try {
    let found=null;
    report('segment');
    segmenter.segment(canvas,({confidenceMasks:m})=>{
      if(m?.length!==6)return;
      found=isolate(canvas,ctx,w,h,m[1].width,m[1].height,m[1].getAsFloat32Array(),m[3].getAsFloat32Array());
    });
    return found;
  } finally {segmenter.close();}
}
async function cpuMasks(canvas,ctx,w,h) {
  // Only the Intel package stages this immutable module. No new CSP permissions,
  // threading, WebGPU, telemetry, or outbound connection is needed.
  report('cpu-import');
  const {loadLiteRt,loadAndCompile,Tensor}=await import('/web/photo-cutout/cpu/core.js');
  report('cpu-load');
  // In an importScripts worker Emscripten otherwise resolves the WASM beside
  // the worker itself, not beside the vendored glue. Permit precisely one file.
  self.Module={locateFile(name){
    if(name!=='litert_wasm_compat_internal.wasm')throw new Error('Unexpected LiteRT WASM asset');
    return assets+'/cpu/'+name;
  }};
  try{await loadLiteRt(assets+'/cpu/litert_wasm_compat_internal.js');}
  finally{self.Module=undefined;}
  let compiled,input,outputs;
  try {
    report('cpu-compile');
    compiled=await loadAndCompile(modelAssetPath,{accelerator:'wasm'});
    const side=256, n=side*side, sample=new OffscreenCanvas(side,side), image=sample.getContext('2d');
    image.drawImage(canvas,0,0,side,side);
    const pixels=image.getImageData(0,0,side,side).data;
    const rgb=new Float32Array(n*3);
    for(let i=0;i<n;i++)for(let c=0;c<3;c++)rgb[i*3+c]=pixels[i*4+c]/127.5-1;
    input=new Tensor(rgb,[1,side,side,3]);
    report('cpu-run');
    outputs=await compiled.run(input);
    const mask=outputs?.length===1?outputs[0].toTypedArray():null;
    if(!(mask instanceof Float32Array)||mask.length!==n*6)throw new Error('Unexpected segmentation tensor');
    const hair=new Float32Array(n),face=new Float32Array(n);
    for(let i=0;i<n;i++){
      const p=i*6;
      let max=-Infinity,min=Infinity,sum=0;
      for(let c=0;c<6;c++){const q=mask[p+c];if(!Number.isFinite(q))throw new Error('Invalid segmentation scores');max=Math.max(max,q);min=Math.min(min,q);sum+=q;}
      if(min>=0&&max<=1&&Math.abs(sum-1)<.015){hair[i]=mask[p+1];face[i]=mask[p+3];}
      else{
        let norm=0;
        for(let c=0;c<6;c++)norm+=Math.exp(mask[p+c]-max);
        hair[i]=Math.exp(mask[p+1]-max)/norm;face[i]=Math.exp(mask[p+3]-max)/norm;
      }
    }
    const result=isolate(canvas,ctx,w,h,side,side,hair,face);
    report(result?'cpu-cutout-found':'cpu-no-confident-mask');
    return result;
  } finally {
    for(const tensor of outputs??[])tensor.delete();
    input?.delete();compiled?.delete();
  }
}
async function cutout(input) {
  report('worker-received');
  const scale=Math.min(1,768/Math.max(input.width,input.height));
  const w=Math.max(1,Math.round(input.width*scale)),h=Math.max(1,Math.round(input.height*scale));
  const canvas=new OffscreenCanvas(w,h),ctx=canvas.getContext('2d');
  try{ctx.drawImage(input,0,0,w,h);}finally{input.close();}
  try{return await visionMasks(canvas,ctx,w,h);}
  catch(err){
    if(!/webgl|glcreate|gl context/i.test(String(err?.message??'')))throw err;
    report('vision-webgl-unavailable');
    return await cpuMasks(canvas,ctx,w,h);
  }
}
self.onmessage=async({data})=>{
  try {
    const result=data instanceof ImageBitmap?await cutout(data):null;
    if(result)self.postMessage(result,[result.image]);else self.postMessage(null);
  }catch(err){
    const kind=/webgl|context|glcreate/i.test(String(err?.message??''))?'webgl':/wasm|WebAssembly/i.test(String(err?.message??''))?'wasm':/fetch|network|load|failed to import/i.test(String(err?.message??''))?'asset-load':'other';
    report('error-'+phase+'-'+kind);
    self.postMessage(null);
  }
};
