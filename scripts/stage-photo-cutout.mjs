// Build-time vendoring only. The installed photo maker has no Internet dependency.
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile,rename} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {gunzipSync} from 'node:zlib';

const root=fileURLToPath(new URL('../',import.meta.url));
const dest=join(root,'packages/cortico-world-desktop-pet/web/photo-cutout');
const cache=process.env.STARRY_CUTOUT_BUILD_CACHE || join(root,'build','photo-cutout-cache');
const urlVision='https://registry.npmjs.org/@mediapipe/tasks-vision/-/tasks-vision-0.10.32.tgz';
const urlModel='https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/1/selfie_multiclass_256x256.tflite';
const urlLicense='https://raw.githubusercontent.com/google-ai-edge/mediapipe/v0.10.32/LICENSE';
const known={
  'vision.js':'de83c48ff329717a27aeb528d5ef5f47f077c628a5302dc483aca5b513e7464b',
  'vision_wasm_internal.js':'6f6b86509cf9e163ea1cfec7edc8cf53732699c04781e4c21c557c1ba402310e',
  'vision_wasm_internal.wasm':'cb3ec20026a9aecc2a81a93c25630ceb5389297ddb7a5f0bd61dd09cde606b9b',
  'selfie.tflite':'c6748b1253a99067ef71f7e26ca71096cd449baefa8f101900ea23016507e0e0',
  'LICENSE.txt':'8707eef0533987efc5b155d64761eeb6e20793f50b9bd1a68dad1cf4719d0ed8',
};
const projections={
  'package/vision_bundle.mjs':'vision.js',
  'package/wasm/vision_wasm_internal.js':'vision_wasm_internal.js',
  'package/wasm/vision_wasm_internal.wasm':'vision_wasm_internal.wasm'
};
const sha=(bytes,alg='sha256')=>createHash(alg).update(bytes).digest('hex');
const read=(p)=>readFile(p).catch(e=>{if(e.code==='ENOENT')return null;throw e;});
const same=(bytes,expected,alg='sha256')=>!!bytes&&sha(bytes,alg)===expected;
const put=async(path,bytes)=>{
  const tmp=path+'.staging-'+process.pid;
  await writeFile(tmp,bytes);
  await rename(tmp,path);
};
async function cached(name,url,expected,alg='sha256'){
  const path=join(cache,name),old=await read(path);
  if(same(old,expected,alg))return old;
  const response=await fetch(url,{signal:AbortSignal.timeout(60000),redirect:'error'});
  if(!response.ok)throw new Error(`Photo cutout asset ${name}: HTTP ${response.status}`);
  const data=Buffer.from(await response.arrayBuffer());
  if(data.length>64*1024*1024 || !same(data,expected,alg))throw new Error(`Photo cutout asset ${name} integrity mismatch`);
  await put(path,data);return data;
}
const licenseNotice=`Starry Wolf includes two local photo-cutout components from Google.
- MediaPipe Tasks Vision 0.10.32, Copyright The MediaPipe Authors, Apache License 2.0.
  Source: https://github.com/google-ai-edge/mediapipe/tree/v0.10.32
  Package: ${urlVision}
  Module vision_bundle.mjs renamed vision.js. The package's source maps and the
  non-SIMD runtime are not included; the three included program files are unmodified.
- MediaPipe Selfie Multiclass Segmentation (256×256, float32, v1), Adel Ahmadyan, Google,
  Apache License 2.0. Model weights are unchanged: ${urlModel}
  Model card: https://storage.googleapis.com/mediapipe-assets/Model%20Card%20Multiclass%20Segmentation.pdf
See LICENSE.txt for the Apache License, Version 2.0. The original photo is processed on-device.
`;
await mkdir(dest,{recursive:true});
await mkdir(cache,{recursive:true});
if(!(await Promise.all(Object.keys(projections).map(async k=>same(await read(join(dest,projections[k])),known[projections[k]])))).every(Boolean)){
  const tgz=await cached('vision-0.10.32.tgz',urlVision,'ded88066798a9686274576283b774a96d4d41a7a9e0b0cc2e25574dee634bc2b04f9abde253c84550c991ce95019036c8cafa0447ce47fdab4f02f7d426d8ad1','sha512');
  const tar=gunzipSync(tgz,{maxOutputLength:64*1024*1024});
  const found=new Map();
  // The archive is already pinned. Read only our allowlisted regular files; never extract paths.
  for(let i=0;i+512<=tar.length;i+=512){
    if(tar[i]===0)break;
    const name=tar.subarray(i,i+100).toString().replace(/\0.*$/s,'');
    const size=Number.parseInt(tar.subarray(i+124,i+136).toString().replace(/\0.*$/s,'').trim(),8);
    if(!Number.isSafeInteger(size)||size<0||i+512+size>tar.length)throw new Error('Invalid MediaPipe tar data');
    const target=Object.hasOwn(projections,name)?projections[name]:null;
    if(target){
      if(found.has(target)||![0,48].includes(tar[i+156]))throw new Error('Unexpected MediaPipe tar file');
      const bytes=tar.subarray(i+512,i+512+size);
      if(!same(bytes,known[target]))throw new Error('Invalid MediaPipe asset '+target);
      found.set(target,bytes);
    }
    i+=Math.ceil(size/512)*512;
  }
  if(found.size!==Object.keys(projections).length)throw new Error('Incomplete MediaPipe tar');
  for(const [target,bytes] of found)await put(join(dest,target),bytes);
}
for(const [target,remote,cacheFile] of [['selfie.tflite',urlModel,'selfie.tflite'],['LICENSE.txt',urlLicense,'LICENSE']]){
  if(!same(await read(join(dest,target)),known[target]))await put(join(dest,target),await cached(cacheFile,remote,known[target]));
}
await writeFile(join(dest,'NOTICE.txt'),licenseNotice);
console.log('Staged pinned local photo-cutout model and SIMD runtime');
