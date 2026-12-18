// This worker sees only the normalized local pixels. The editor retains its own original for fallback.
export function cutOutPhoto(bitmap) {
  return new Promise((resolve) => {
    let worker, timer, settled=false, cpuFallback=false;
    const done=(value)=>{
      if(settled){value?.image?.close();return;}
      settled=true;
      clearTimeout(timer);
      worker?.terminate();
      resolve(value);
    };
    try {
      worker=new Worker('/web/photo-pet-cutout-worker.js');
      worker.onmessage=({data})=>{if(typeof data?.photoDiag==='string'){
        // The cold Intel fallback loads a second runtime after WebGL fails.
        // Extend once only, leaving the editor's manual controls usable.
        if(data.photoDiag==='vision-webgl-unavailable'&&!cpuFallback){
          cpuFallback=true;
          clearTimeout(timer);
          timer=setTimeout(()=>done(null),30000);
        }
        return;
      }done(data?.image instanceof ImageBitmap && Array.isArray(data.bounds) && data.bounds.length===4 && data.bounds.every(Number.isFinite) ? data : null);};
      worker.onerror=worker.onmessageerror=()=>done(null);
      timer=setTimeout(()=>done(null),10000);
      worker.postMessage(bitmap,[bitmap]);
    } catch { bitmap.close(); done(null); }
  });
}
