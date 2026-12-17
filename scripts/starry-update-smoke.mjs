/** Hosted-only rehearsal with an ephemeral signing key. No artifact or credential leaves this runner. */
import assert from 'node:assert/strict';
import { createPrivateKey,generateKeyPairSync,sign } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync,mkdirSync,readFileSync,writeFileSync,statSync,cpSync } from 'node:fs';
import { homedir } from 'node:os';
import { join,resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import extract from '@electron-internal/extract-zip';
import release from '../app/starry-release.cjs';
import updater from '../app/starry-updater.cjs';
assert.equal(process.env.GITHUB_ACTIONS,'true');
assert.equal(process.env.STARRY_RUNNER,'github-hosted');
assert.equal(process.env.GITHUB_REPOSITORY,release.REPO);
assert.equal(process.env.GITHUB_REF,'refs/heads/review/starry-autoupdate');
const win=process.platform==='win32';
const target=process.platform+'-'+process.arch;
const temp=join(process.env.RUNNER_TEMP,'starry-update-smoke');
const priv=join(temp,'qa-key');
const pin='app/starry-update.pub';
const work=join(temp,'prior');
const version=JSON.parse(readFileSync('package.json')).version;
const app=win ? work : join(work,'Starry Wolf.app');
const exe=win?join(app,'Starry Wolf.exe'):join(app,'Contents','MacOS','Starry Wolf');
const profile=join(win ? process.env.APPDATA : join(homedir(),'Library','Application Support'),'Starry Wolf');
const file='Starry-Wolf-'+version+'-'+release.TARGETS[target];
const archive=resolve('dist',file);
const root=join(temp,'next');
const signal=join(temp,'install');
const seen=join(temp,'phase');
const check=(condition,name,ms=120000)=> (async()=>{
  const end=Date.now()+ms;
  while(Date.now()<end){ if(await condition())return; await wait(400); }
  throw Error('Timed out: '+name);
})();
if(process.argv[2]==='prepare'){
  assert(!existsSync(profile));
  mkdirSync(temp);
  const {privateKey,publicKey}=generateKeyPairSync('ed25519');
  writeFileSync(priv,privateKey.export({type:'pkcs8',format:'pem'}),{flag:'wx',mode:0o600});
  writeFileSync(pin,publicKey.export({type:'spki',format:'pem'}),{flag:'wx'});
  process.exit(0);
}
if(process.argv[2]==='prior'){
  assert(!existsSync(profile));
  const entry={name:file,size:statSync(archive).size,sha256:await release.hashFile(archive)};
  if(win){
    mkdirSync(root);
    await extract(archive,{dir:root});
    entry.tree=await release.treeDigest(root);
  }
  const payload=JSON.stringify({schema:1,repository:release.REPO,version,channel:'stable',files:{[target]:entry}});
  const signature=sign(null,Buffer.from(payload),createPrivateKey(readFileSync(priv))).toString('base64');
  const tag='starry-wolf-'+version;
  const origin='https://github.com/'+release.REPO+'/releases/';
  const reply={draft:false,prerelease:false,html_url:origin+'tag/'+tag,tag_name:tag,assets:[release.MANIFEST,file].map(name=>({name,state:'uploaded',browser_download_url:origin+'download/'+tag+'/'+name}))};
  const pkg=JSON.parse(readFileSync('package.json'));
  pkg.version='0.2.27';
  writeFileSync('package.json',JSON.stringify(pkg,null,2));
  const source=readFileSync('app/main.cjs','utf8');
  const start="fetch: globalThis.fetch,";
  assert(source.includes(start));
  const patched=source.replace(start,`fetch: async url => {
    if (url===${JSON.stringify(release.LATEST)}) return Response.json(${JSON.stringify(reply)});
    if (url===${JSON.stringify(reply.assets[0].browser_download_url)}) return Response.json(${JSON.stringify({payload,signature})});
    if (url===${JSON.stringify(reply.assets[1].browser_download_url)}) return new Response(require('node:stream').Readable.toWeb(require('node:fs').createReadStream(${JSON.stringify(archive)})));
    throw Error('No network allowed');
  },`).replace('updateStep = step;',`updateStep = step;
    writeFileSync(${JSON.stringify(seen)}, JSON.stringify(step));
    if (step?.phase === 'ready') {
      const timer = setInterval(async () => {
        if (!existsSync(${JSON.stringify(signal)})) return;
        clearInterval(timer);
        if (MAC) { await updater.reveal(); app.quit(); } else applyUpdate();
      },200);
    }`);
  writeFileSync('app/main.cjs',patched);
  // Preserve the first build while the package tool assembles the older fixture.
  cpSync(archive,join(temp,file));
  writeFileSync('app/main.cjs',patched.replace(JSON.stringify(archive),JSON.stringify(join(temp,file))));
  writeFileSync(join(temp,'version'),version);
  process.exit(0);
}
const next=readFileSync(join(temp,'version'),'utf8');
const filename='Starry-Wolf-'+next+'-'+release.TARGETS[target];
const path=join(temp,filename);
assert(!existsSync(profile));
mkdirSync(work);
if(win)await extract(archive,{dir:work});
else {
  const mount=join(temp,'image');
  execFileSync('/usr/bin/hdiutil',['attach','-readonly','-nobrowse','-mountpoint',mount,archive]);
  try {execFileSync('/usr/bin/ditto',[join(mount,'Starry Wolf.app'),app]);}
  finally {execFileSync('/usr/bin/hdiutil',['detach',mount]);}
  execFileSync('/usr/bin/codesign',['--verify','--deep','--strict',app]);
}
const config=join(profile,'home','companion','config.json');
const env={...process.env};
for(const key of Object.keys(env))if(/^(ACTIONS_|GITHUB_|GH_|CORTICO_|COOPANION_|ELECTRON_)/.test(key))delete env[key];
// Exercise a real failed Electron boot, not just a digest error. Install a
// synthetic, signed pre-staged slot which exits before the Core can acknowledge.
if(win){
  const failed='0.2.28';
  assert(release.newer(next,failed) && release.newer(failed,version));
  const dir=updater.stateDir(exe);
  const bad=join(dir,failed);
  mkdirSync(dir);
  cpSync(root,bad,{recursive:true});
  const resources=join(bad,'resources','app');
  const metadata=join(resources,'package.json');
  const pkg=JSON.parse(readFileSync(metadata));
  pkg.version=failed;
  writeFileSync(metadata,JSON.stringify(pkg));
  const observed=join(temp,'failed-before-ready');
  writeFileSync(join(resources,pkg.main),
    "require('node:fs').writeFileSync("+JSON.stringify(observed)+",'trial');require('electron').app.exit(42);");
  const asset={name:'Starry-Wolf-'+failed+'-'+release.TARGETS[target],size:statSync(path).size,sha256:await release.hashFile(path),tree:await release.treeDigest(bad)};
  const payload=JSON.stringify({schema:1,repository:release.REPO,version:failed,channel:'stable',files:{[target]:asset}});
  const signature=sign(null,Buffer.from(payload),createPrivateKey(readFileSync(priv))).toString('base64');
  const receipt=JSON.stringify({version:failed,envelope:{payload,signature}});
  writeFileSync(join(dir,'next.json'),receipt);
  writeFileSync(join(dir,'receipt-'+failed+'.json'),receipt);
  const attempt=spawn(exe,[],{cwd:temp,env,stdio:'ignore'});
  await check(()=>attempt.exitCode!==null && existsSync(observed),'trial failed before ready');
  await wait(1800);
  assert(existsSync(join(dir,'trial.json')) && !existsSync(join(dir,'active.json')));
  assert.equal(await updater.nextLaunch(exe,version,updater.pinnedKey()),null);
  console.log('Verified pre-ready trial failure; reopening the permanent launcher');
}
const child=spawn(exe,[],{cwd:temp,env,stdio:'ignore'});
const query=async()=>{
  try{
    const res=await fetch('http://127.0.0.1:17889/api/webui/providers/world%3Adesktop-pet/panels/pet/state',{method:'POST',headers:{'content-type':'application/json'},body:'{"args":[]}',signal:AbortSignal.timeout(1200),redirect:'error'});
    const state=await res.json();
    return state.connected && state.inWindow && state.onDesktop && state.renderedFigure==='ruian-wolf';
  }catch{return false;}
};
try{
  await check(()=>{assert.equal(child.exitCode,null,'prior app exited');return query();},'active pet');
  const saved=JSON.parse(readFileSync(config,'utf8')).worlds['desktop-pet'].skin.figure;
  assert.equal(saved,'ruian-wolf');
  const marker=join(profile,'home','qa-imported-appearance');
  writeFileSync(marker,'local');
  await check(()=>{
    assert.equal(child.exitCode,null);
    if(!existsSync(seen))return false;
    const step=JSON.parse(readFileSync(seen,'utf8'));
    assert.notEqual(step.phase,'failed','staging failed');
    return step.phase==='ready'&&step.version===next;
  },'verified and ready');
  assert(await query(),'active pet interrupted');
  console.log('Verified background staging for active pet',target,version,next);
  writeFileSync(signal,'apply',{flag:'wx'});
  await check(()=>child.exitCode!==null,'orderly shutdown');
  if(win){
    const dir=updater.stateDir(exe);
    assert(!existsSync(join(dir,'0.2.28')),'failed slot not reclaimed');
    console.log('Verified previous build remained usable and failed slot was reclaimed');
    await check(()=>existsSync(join(dir,'active.json')),'verified restart');
    assert.equal(JSON.parse(readFileSync(join(dir,'active.json'),'utf8')).version,next);
    await check(query,'active pet after upgrade');
    assert.equal(await updater.nextLaunch(exe,version,updater.pinnedKey()),join(dir,next,'Starry Wolf.exe'));
    writeFileSync(join(dir,next,'tamper.fixture'),'post-activation');
    await assert.rejects(updater.nextLaunch(exe,version,updater.pinnedKey()));
    assert(existsSync(exe));
    console.log('Verified Windows restart, authenticated active slot and tamper fallback');
  }else{
    const downloaded=join(profile,'StarryUpdates',filename);
    assert.equal(await release.hashFile(path),await release.hashFile(downloaded));
    assert.match(execFileSync('/usr/bin/xattr',['-p','com.apple.quarantine',downloaded],{encoding:'utf8'}),/^0081;/);
    const mount=join(temp,'next-mount');
    execFileSync('/usr/bin/hdiutil',['attach','-readonly','-nobrowse','-mountpoint',mount,path]);
    try {execFileSync('/usr/bin/codesign',['--verify','--deep','--strict',join(mount,'Starry Wolf.app')]);}
    finally {execFileSync('/usr/bin/hdiutil',['detach',mount]);}
    console.log('Verified exact DMG, quarantine and ad hoc signature; still requires user installation');
  }
  assert.equal(readFileSync(marker,'utf8'),'local');
  assert.equal(JSON.parse(readFileSync(config,'utf8')).worlds['desktop-pet'].skin.figure,saved);
}finally{if(child.exitCode===null)child.kill('SIGTERM');}
