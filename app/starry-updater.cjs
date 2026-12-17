/** The original portable folder remains the launcher and last-resort fallback.
 * Only an authenticated build that reaches Core ready becomes the active slot.
 */
const fs = require('node:fs');
const fsp = fs.promises;
const { join, dirname, basename } = require('node:path');
const { createPublicKey, randomUUID } = require('node:crypto');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { LATEST, MANIFEST, TARGETS, check, newer, releaseVersion, verifyManifest, releaseFile, json, download, treeDigest, hashFile, directory } = require('./starry-release.cjs');

const FOLDER = '.starry-wolf-updates';
const PROGRAM = 'Starry Wolf.exe';
function pinnedKey() {
  try {
    const key = createPublicKey(fs.readFileSync(join(__dirname,'starry-update.pub')));
    if (key.asymmetricKeyType === 'ed25519') return key;
  } catch { /* Unsigned builds retain the manual link. */ }
  return null;
}
function launcher(exe) {
  const dir = dirname(exe);
  return basename(dirname(dir)) === FOLDER && newer(basename(dir),'0.0.0')
    ? join(dirname(dirname(dir)),PROGRAM) : exe;
}
function stateDir(exe) { return join(dirname(launcher(exe)), FOLDER); }
function read(file) {
  const st = fs.lstatSync(file);
  check(st.isFile() && st.size < 16384);
  return JSON.parse(fs.readFileSync(file,'utf8'));
}
function write(dir,name,meta) {
  const st = fs.lstatSync(dir);
  check(st.isDirectory() && !st.isSymbolicLink());
  const tmp = join(dir,randomUUID()+'.tmp');
  fs.writeFileSync(tmp,JSON.stringify(meta),{flag:'wx',mode:0o600,flush:true});
  fs.renameSync(tmp, join(dir,name));
}
async function verifiedSlot(dir, data, key, floor) {
  await directory(dir);
  check(newer(data.version,floor));
  const asset = verifyManifest(data.envelope,key,data.version,'win32-x64');
  const root = join(dir,data.version);
  check(await treeDigest(root) === asset.tree,'Changed update');
  const meta = JSON.parse(await fsp.readFile(join(root,'resources','app','package.json'),'utf8'));
  check(meta.name === 'navopath-starry-wolf' && meta.version === data.version && meta.coopanion?.channel === 'portable');
  const exe = join(root,PROGRAM);
  check((await fsp.lstat(exe)).isFile());
  return exe;
}
async function nextLaunch(exe, current, key) {
  const dir = stateDir(exe);
  await directory(dir);
  let active;
  try {
    active = read(join(dir,'active.json'));
    verifyManifest(active.envelope,key,active.version,'win32-x64');
  } catch { active = null; }
  const floor = active && newer(active.version,current) ? active.version : current;
  const pending = join(dir,'next.json');
  if (fs.existsSync(pending)) {
    try {
      const data = read(pending);
      // A crash before acknowledgement leaves the previous active version selected.
      fs.renameSync(pending,join(dir,'trial.json'));
      return await verifiedSlot(dir,data,key,floor);
    } catch { /* use the previous verified version */ }
  }
  if (active && newer(active.version,current)) return verifiedSlot(dir,active,key,current);
  return null;
}
async function acknowledge(exe, version, key) {
  if (exe === launcher(exe)) return;
  const dir = stateDir(exe);
  await directory(dir);
  const trial = join(dir,'trial.json');
  if (!fs.existsSync(trial)) return;
  const data = read(trial);
  if (data.version !== version) return;
  verifyManifest(data.envelope,key,version,'win32-x64');
  let old;
  try { old = read(join(dir,'active.json')); } catch { /* first slot */ }
  if (old && !newer(version,old.version)) return;
  write(dir,'active.json',data);
  await fsp.unlink(trial);
  // Only remove a previous, intact installation. Unrecognized files are never deleted.
  if (old) {
    const oldExe = await verifiedSlot(dir,old,key,'0.0.0');
    if (dirname(oldExe) !== dirname(exe)) await fsp.rm(dirname(oldExe),{recursive:true});
  }
}
// A receipt only identifies a potential cache entry. Authenticate it and recheck the
// actual content before pruning. Foreign, edited, or linked files stay untouched.
async function prune(dir,key,target,keep) {
  const excluded = new Set(keep);
  await directory(dir);
  for (const name of ['active.json','next.json']) {
    try { excluded.add(read(join(dir,name)).version); } catch { /* no slot */ }
  }
  for (const name of await fsp.readdir(dir)) {
    if (!/^receipt-\d+\.\d+\.\d+\.json$/.test(name)) continue;
    try {
      const receipt=join(dir,name);
      const data=read(receipt);
      if (excluded.has(data.version) || name !== 'receipt-'+data.version+'.json') continue;
      const asset=verifyManifest(data.envelope,key,data.version,target);
      if (target === 'win32-x64') {
        const folder=join(dir,data.version);
        if (fs.existsSync(folder)) {
          await verifiedSlot(dir,data,key,'0.0.0');
          await fsp.rm(folder,{recursive:true});
        }
      } else {
        const file=join(dir,asset.name);
        if (fs.existsSync(file)) {
          check(await hashFile(file) === asset.sha256);
          await fsp.unlink(file);
        }
      }
      await fsp.unlink(receipt);
    } catch { /* retry locked files on a later check */ }
  }
}
async function quarantine(file) {
  const stamp = Math.floor(Date.now()/1000).toString(16);
  await promisify(execFile)('/usr/bin/xattr',['-w','com.apple.quarantine','0081;'+stamp+';Starry Wolf;'+randomUUID(),file]);
}
function standalone({app, shell, tell, enabled:initial, fetch, key, target = process.platform+'-'+process.arch,
                    exe = process.execPath, extract = async (file, dir) => (await import('@electron-internal/extract-zip')).default(file,{dir}),
                    mark = quarantine, interval = 6*3600_000}) {
  check(Object.hasOwn(TARGETS,target));
  const win = target === 'win32-x64';
  const current = app.getVersion();
  const dir = win ? stateDir(exe) : join(app.getPath('userData'),'StarryUpdates');
  let active, timer, ready, busy = false, rerun = false;
  async function stage(signal, data, asset, url) {
    try { await fsp.mkdir(dir,{mode:0o700}); } catch (e) { if (e.code !== 'EEXIST') throw e; }
    await directory(dir);
    const dst = join(dir,win ? data.version : asset.name);
    if (fs.existsSync(dst)) {
      if (win) await verifiedSlot(dir,data,key,current);
      else { check(await hashFile(dst) === asset.sha256); await mark(dst); }
      return dst;
    }
    const tmp = await fsp.mkdtemp(join(dir,'download-'));
    try {
      const archive = join(tmp,asset.name);
      await download(fetch,url,signal,archive,asset);
      signal.throwIfAborted();
      if (win) {
        const dest = join(tmp,data.version);
        await fsp.mkdir(dest);
        await extract(archive,dest);
        await verifiedSlot(tmp,data,key,current);
        signal.throwIfAborted();
        await fsp.rename(dest,dst);
      } else {
        await mark(archive);
        signal.throwIfAborted();
        await fsp.rename(archive,dst);
      }
      return dst;
    } finally {
      await fsp.rm(tmp,{recursive:true,force:true}).catch(()=>{});
    }
  }
  async function poll() {
    if (!active || ready) return;
    if (busy) { rerun = true; return; }
    busy = true;
    const {signal} = active;
    let version;
    try {
      const release = await json(fetch,LATEST,signal,512*1024);
      version = releaseVersion(release,current);
      if (!version || signal.aborted) return;
      if (win && fs.existsSync(join(dir,'trial.json'))) {
        await directory(dir);
        const trial = read(join(dir,'trial.json'));
        if (trial.version === version) {
          tell({phase:'failed',version,reason:'previous-start'});
          return;
        }
      }
      const envelope = await json(fetch,releaseFile(release,MANIFEST),signal,16*1024);
      const asset = verifyManifest(envelope,key,version,target);
      const url = releaseFile(release,asset.name);
      if (fs.existsSync(dir)) await prune(dir,key,target,[version,current]).catch(()=>{});
      if (signal.aborted) return;
      tell({phase:'downloading',version});
      const data = {version,envelope};
      const dst = await stage(signal,data,asset,url);
      if (signal.aborted) return;
      write(dir,'receipt-'+version+'.json',data);
      ready = {data,asset,dst};
      tell({phase:'ready',version});
    } catch {
      if (!signal.aborted && version) tell({phase:'failed',version,reason:'Starry Wolf'});
    } finally {
      busy = false;
      if (rerun) { rerun = false; void poll(); }
    }
  }
  function setEnabled(enabled) {
    if (!!active === enabled) return;
    if (enabled) {
      active = new AbortController();
      timer = setInterval(poll,interval);
      timer.unref();
      void poll();
    } else {
      clearInterval(timer);
      active.abort();
      active = null;
      ready = null;
      tell(null);
    }
  }
  setEnabled(initial);
  return {
    setEnabled, poll, hasUpdate:()=>!!ready,
    async reveal() {
      if (!ready || win) return;
      const item = ready;
      try {
        await directory(dir);
        check(await hashFile(item.dst) === item.asset.sha256);
        await mark(item.dst);
        if (ready === item) shell.showItemInFolder(item.dst);
      } catch {
        if (ready === item) { ready = null; tell({phase:'failed',version:item.data.version,reason:'Starry Wolf'}); }
      }
    },
    installOnQuit(restart=false) {
      if (!ready || !win) return false;
      try { write(dir,'next.json',ready.data); }
      catch { return false; }
      ready = null;
      if (restart) app.relaunch({execPath:launcher(exe),args:[]});
      return false; // Electron can exit now; only the next launch selects the new build.
    }
  };
}
module.exports = {prune,standalone,pinnedKey,launcher,stateDir,nextLaunch,acknowledge};
