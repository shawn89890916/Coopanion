import { beforeEach, afterEach, it, expect } from 'vitest';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { zipSync } from 'fflate';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { prune, standalone, stateDir, nextLaunch, acknowledge, launcher } = require('../app/starry-updater.cjs');
const { LATEST, MANIFEST, REPO, TARGETS, treeDigest, newer, verifyManifest, releaseVersion } = require('../app/starry-release.cjs');
const { publicKey:key,privateKey } = generateKeyPairSync('ed25519');
const version = '0.2.40';
const tag = 'starry-wolf-'+version;
const origin = 'https://github.com/'+REPO+'/releases/';
const envelope = data => {
  const payload=JSON.stringify(data);
  return { payload, signature:sign(null,Buffer.from(payload),privateKey).toString('base64') };
};
let root, exe, run;
beforeEach(()=>{
  root=mkdtempSync(join(tmpdir(),'starry-tests-'));
  exe=join(root,'Starry Wolf.exe');
  writeFileSync(exe,'old');
  writeFileSync(join(root,'untouched.txt'),'mine');
});
afterEach(()=>{
  run?.setEnabled(false);
  run=null;
  rmSync(root,{force:true,recursive:true});
});
function fixture(dir,version="0.2.40") {
  mkdirSync(join(dir,'resources','app'),{recursive:true});
  writeFileSync(join(dir,'Starry Wolf.exe'),'new');
  writeFileSync(join(dir,'resources','app','package.json'),JSON.stringify({name:'navopath-starry-wolf',version,coopanion:{channel:'portable'}}));
}
async function setup(target='win32-x64',edit=()=>{},options={},version='0.2.40') {
  const tag='starry-wolf-'+version;
  const dir=join(root,'fixture');
  fixture(dir,version);
  const file={name:'Starry-Wolf-'+version+'-'+TARGETS[target],tree:await treeDigest(dir),size:5,sha256:createHash('sha256').update('bytes').digest('hex')};
  const plan={schema:1,channel:'stable',repository:REPO,version,files:{[target]:file}};
  const release={draft:false,prerelease:false,tag_name:tag,html_url:origin+'tag/'+tag,assets:[MANIFEST,file.name].map(name=>({state:'uploaded',name,browser_download_url:origin+'download/'+tag+'/'+name}))};
  const responses = {release, signed:envelope(plan), bytes:'bytes'};
  edit(responses);
  const steps=[], shown=[], restarts=[];
  const fetch=async url=>{
    if(url===LATEST)return Response.json(responses.release);
    if(url===origin+'download/'+tag+'/'+MANIFEST)return Response.json(responses.signed);
    if(url===origin+'download/'+tag+'/'+file.name)return responses.bytes instanceof Response ? responses.bytes : new Response(responses.bytes);
    throw Error('unexpected origin');
  };
  run=standalone({target,exe,key,fetch,app:{ getVersion:()=> '0.2.29',getPath:()=>root,relaunch:x=>restarts.push(x) },
    shell:{showItemInFolder:x=>shown.push(x)},mark:async()=>{},extract:async(_,d)=>fixture(d,version),enabled:true,tell:s=>steps.push(s),...options});
  await expect.poll(()=>steps.at(-1)?.phase).toMatch(/ready|failed/);
  return {steps,shown,restarts,release,plan,signed:responses.signed};
}
it('activates after quit, promotes after a healthy start, and does not move user files',async()=>{
  const {restarts}=await setup();
  expect(run.hasUpdate()).toBe(true);
  expect(await nextLaunch(exe,'0.2.29',key)).toBeNull();
  run.installOnQuit(true);
  expect(restarts).toEqual([{execPath:exe,args:[]}]);
  const next=await nextLaunch(exe,'0.2.29',key);
  expect(readFileSync(next,'utf8')).toBe('new');
  expect(launcher(next)).toBe(exe);
  await acknowledge(next,version,key);
  expect(await nextLaunch(exe,'0.2.29',key)).toBe(next);
  expect(readFileSync(exe,'utf8')).toBe('old');
  expect(readFileSync(join(root,'untouched.txt'),'utf8')).toBe('mine');
});
it('does not retry a failed boot on the next launch',async()=>{
  await setup(); run.installOnQuit(false);
  expect(await nextLaunch(exe,'0.2.29',key)).toBeTruthy();
  expect(await nextLaunch(exe,'0.2.29',key)).toBeNull();
});
it('rejects a changed executable before launch',async()=>{
  await setup(); run.installOnQuit(false);
  writeFileSync(join(stateDir(exe),version,'Starry Wolf.exe'),'changed');
  expect(await nextLaunch(exe,'0.2.29',key)).toBeNull();
});
it('does not mark a downloaded release for install after disable',async()=>{
  await setup(); run.setEnabled(false);run.installOnQuit(true);
  expect(existsSync(join(stateDir(exe),'next.json'))).toBe(false);
});
it.each(['darwin-arm64','darwin-x64'])('reveals a verified %s disk image only on explicit action',async target=>{
  const {shown,restarts}=await setup(target);
  expect(shown).toHaveLength(0);await run.reveal();
  expect(shown[0]).toMatch(/\.dmg$/);
  expect(readFileSync(shown[0],'utf8')).toBe('bytes');
  run.installOnQuit(true);expect(restarts).toHaveLength(0);
  writeFileSync(shown[0],'wrong');await run.reveal();expect(shown).toHaveLength(1);
});
it.each(['signature','wrong digest','over limit','short','url','redirect'])('rejects %s',async failure=>{
  const {steps}=await setup('win32-x64',r=>{
    if(failure==='signature')r.signed.payload+=' ';
    if(failure==='wrong digest')r.bytes='wrong';
    if(failure==='over limit')r.bytes='too long';
    if(failure==='short')r.bytes='s';
    if(failure==='url')r.release.assets[1].browser_download_url='https://evil.invalid/';
    if(failure==='redirect')r.bytes=new Response(null,{status:302,headers:{location:'https://evil.invalid/'}});
  });
  expect(steps.at(-1).phase).toBe('failed');
  expect(run.hasUpdate()).toBe(false);
});
it('checks channel, product, architecture, version and safe paths even with a valid signature',async()=>{
  const {release,plan,signed}=await setup();
  for(const changed of [{draft:true},{prerelease:true},{tag_name:'v0.2.40'},{html_url:origin+'tag/other'}])expect(releaseVersion({...release,...changed},'0.2.29')).toBeNull();
  for(const v of ['0.2.40','0.2.39','0.2.99-rc','00.2.99','2.3.4/../'])expect(newer(v,version)).toBe(false);
  expect(()=>verifyManifest(signed,key,version,'darwin-x64')).toThrow();
  for(const changed of [{repository:'other/x'},{version:'0.2.41'},{channel:'beta'},{files:{'win32-x64':{...plan.files['win32-x64'],name:'../evil'}}}])expect(()=>verifyManifest(envelope({...plan,...changed}),key,version,'win32-x64')).toThrow();
});
it('rejects a linked slot',async()=>{
  const d=join(root,'trap');mkdirSync(d);symlinkSync(d,stateDir(exe),'junction');
  await expect(nextLaunch(exe,'0.2.29',key)).rejects.toThrow();
});
it('fails closed on a zip traversal',async()=>{
  const zip=zipSync({'../escape':new Uint8Array([1])});
  const {steps}=await setup('win32-x64',r=>{
    const data=JSON.parse(r.signed.payload);
    Object.assign(data.files['win32-x64'],{size:zip.length,sha256:createHash('sha256').update(zip).digest('hex')});
    r.bytes=zip;r.signed=envelope(data);
  },{extract:async(path,dir)=>{ const module=await import('@electron-internal/extract-zip');await module.default(path,{dir}); }});
  expect(steps.at(-1).phase).toBe('failed');
  expect(existsSync(join(root,'escape'))).toBe(false);
});
it('upgrades twice through the same launcher while preserving settings and excluding the active slot from cleanup',async()=>{
  await setup();
  run.installOnQuit(false);
  const first=await nextLaunch(exe,'0.2.29',key);
  await acknowledge(first,version,key);
  run.setEnabled(false);
  const second='0.2.41';
  await setup('win32-x64',()=>{},{exe:first,app:{getVersion:()=>version,relaunch:data=>captured.push(data)}},second);
  const captured=[];
  expect(existsSync(first)).toBe(true);
  run.installOnQuit(true);
  expect(captured[0].execPath).toBe(exe);
  const final=await nextLaunch(exe,'0.2.29',key);
  await acknowledge(final,second,key);
  expect(await nextLaunch(exe,'0.2.29',key)).toBe(final);
  expect(existsSync(first)).toBe(false);
  expect(readFileSync(join(root,'untouched.txt'),'utf8')).toBe('mine');
});
it('reports an unsuccessful start and skips the same version without another restart',async()=>{
  await setup();run.installOnQuit(false);
  await nextLaunch(exe,'0.2.29',key);run.setEnabled(false);
  const {steps}=await setup();
  expect(steps).toEqual([{phase:'failed',version,reason:'previous-start'}]);
  expect(run.hasUpdate()).toBe(false);
});
it.each(Object.keys(TARGETS))('prunes only intact signed cached %s files',async target=>{
  await setup(target);
  run.setEnabled(false);
  const win=target==='win32-x64';
  const dir=win?stateDir(exe):join(root,'StarryUpdates');
  const file=win?join(dir,version,'Starry Wolf.exe'):join(dir,'Starry-Wolf-'+version+'-'+TARGETS[target]);
  const contents=readFileSync(file);
  writeFileSync(file,'local edit');
  await prune(dir,key,target,[]);
  expect(readFileSync(file,'utf8')).toBe('local edit');
  writeFileSync(file,contents);
  await prune(dir,key,target,[]);
  expect(existsSync(file)).toBe(false);
});
