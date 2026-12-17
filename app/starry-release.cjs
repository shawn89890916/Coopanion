/** Only stable, signed artifacts for this product and machine can be staged. */
const { createHash, verify } = require('node:crypto');
const fs = require('node:fs/promises');
const { createReadStream, createWriteStream } = require('node:fs');
const { join } = require('node:path');
const { pipeline } = require('node:stream/promises');
const { Transform } = require('node:stream');

const REPO = 'shawn89890916/Coopanion';
const ORIGIN = 'https://github.com/' + REPO + '/releases/';
const LATEST = 'https://api.github.com/repos/' + REPO + '/releases/latest';
const MANIFEST = 'Starry-Wolf-update-v1.json';
const MAX_BYTES = 524288000;
const HEX = /^[a-f0-9]{64}$/;
const VERSION = /^(?:0|[1-9]\d{0,6})\.(?:0|[1-9]\d{0,6})\.(?:0|[1-9]\d{0,6})$/;
const TARGETS = { 'win32-x64': 'win-x64-portable.zip', 'darwin-arm64': 'mac-arm64.dmg', 'darwin-x64': 'mac-x64.dmg' };

function check(ok, message = 'Invalid update') { if (!ok) throw Error(message); }
function newer(a, b) {
  if (![a,b].every(x => typeof x === 'string' && VERSION.test(x))) return false;
  const now = b.split('.').map(Number);
  for (const [i,v] of a.split('.').map(Number).entries()) if (v !== now[i]) return v > now[i];
  return false;
}
function releaseVersion(release, current) {
  if (!release || release.draft !== false || release.prerelease !== false || typeof release.tag_name !== 'string') return null;
  const version = release.tag_name.slice('starry-wolf-'.length);
  return release.tag_name === 'starry-wolf-' + version && release.html_url === ORIGIN + 'tag/' + release.tag_name && newer(version, current) ? version : null;
}
function verifyManifest(envelope, key, version, target) {
  const { payload, signature } = envelope;
  check(typeof payload === 'string' && payload.length < 8192 && typeof signature === 'string' && signature.length === 88);
  check(key.asymmetricKeyType === 'ed25519' && verify(null, Buffer.from(payload), key, Buffer.from(signature,'base64')), 'Invalid update signature');
  const plan = JSON.parse(payload);
  check(VERSION.test(version) && plan.version === version && plan.repository === REPO && plan.schema === 1 && plan.channel === 'stable');
  check(Object.hasOwn(TARGETS, target));
  const asset = plan.files[target];
  check(asset.name === 'Starry-Wolf-' + version + '-' + TARGETS[target] && Number.isSafeInteger(asset.size) && asset.size > 0 && asset.size <= MAX_BYTES);
  check(typeof asset.sha256 === 'string' && HEX.test(asset.sha256));
  if (target === 'win32-x64') check(typeof asset.tree === 'string' && HEX.test(asset.tree));
  return asset;
}
function releaseFile(release, name) {
  const matches = release.assets.filter(f => f.name === name);
  const url = ORIGIN + 'download/' + release.tag_name + '/' + name;
  check(matches.length === 1 && matches[0].state === 'uploaded' && matches[0].browser_download_url === url);
  return url;
}
async function response(fetch, url, abort, timeout) {
  const signal = AbortSignal.any([abort, AbortSignal.timeout(timeout)]);
  for (let n = 0; n <= 3; n++) {
    const res = await fetch(url, { signal, redirect: 'manual', credentials: 'omit', cache: 'no-store' });
    if (res.status === 200 && res.body) return res;
    await res.body?.cancel();
    check([301,302,303,307,308].includes(res.status) && res.headers.has('location'));
    const next = new URL(res.headers.get('location'), url);
    check(next.protocol === 'https:' && !next.port && !next.username && !next.password &&
      ['release-assets.githubusercontent.com','objects.githubusercontent.com'].includes(next.hostname));
    url = next.href;
  }
  throw Error('Redirect limit');
}
async function json(fetch, url, signal, limit) {
  const res = await response(fetch,url,signal,20000);
  let bytes = 0;
  const body = [];
  for await (const chunk of res.body) {
    bytes += chunk.length;
    check(bytes <= limit);
    body.push(chunk);
  }
  return JSON.parse(Buffer.concat(body).toString('utf8'));
}
async function hashFile(path) {
  const file = await fs.lstat(path);
  check(file.isFile() && !file.isSymbolicLink() && file.nlink === 1);
  const hash = createHash('sha256');
  for await (const data of createReadStream(path)) hash.update(data);
  return hash.digest('hex');
}
async function download(fetch,url,signal,path,asset) {
  const res = await response(fetch,url,signal,20*60*1000);
  let bytes = 0;
  const hash = createHash('sha256');
  const meter = new Transform({ transform(chunk, enc, next) {
    bytes += chunk.length;
    if (bytes > asset.size) return next(Error('Unexpected file size'));
    hash.update(chunk);
    next(null,chunk);
  }});
  await pipeline(res.body, meter, createWriteStream(path,{flags:'wx',mode:0o600}), {signal});
  check(bytes === asset.size && hash.digest('hex') === asset.sha256,'Download integrity check failed');
}
async function directory(path) {
  const stat = await fs.lstat(path);
  check(stat.isDirectory() && !stat.isSymbolicLink());
}
async function treeDigest(root) {
  const files = [];
  const walk = async (dir, prefix) => {
    await directory(dir);
    for (const name of (await fs.readdir(dir)).sort()) {
      check(!/[\\/:*?"<>|\x00-\x1f]|[. ]$/.test(name));
      const file = join(dir,name);
      const rel = prefix + name;
      const stat = await fs.lstat(file);
      if (stat.isDirectory()) await walk(file,rel + '/');
      else files.push([rel,file]);
      check(files.length < 100000);
    }
  };
  await walk(root,'');
  const hash = createHash('sha256');
  let count = 0;
  const rows = [];
  async function worker() {
    while (count < files.length) {
      const i = count++;
      const [path,file] = files[i];
      rows[i] = JSON.stringify([path,await hashFile(file)]);
    }
  }
  await Promise.all(Array.from({length: 12}, worker));
  for (const row of rows) hash.update(row + '\n');
  return hash.digest('hex');
}
module.exports = { LATEST, REPO, MANIFEST, TARGETS, check, newer, releaseVersion, verifyManifest, releaseFile, json, download, treeDigest, hashFile, directory };
