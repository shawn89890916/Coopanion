/** Prepare on an isolated build runner. Sign the approved plan separately, without running package code. */
import { createHash, createPrivateKey, createPublicKey, sign } from 'node:crypto';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import release from '../app/starry-release.cjs';

const { check, hashFile, newer, verifyManifest, treeDigest, TARGETS, REPO, MANIFEST } = release;
const digest = body => createHash('sha256').update(body).digest('hex');
const text = path => readFile(path,'utf8');
const planName = 'starry-plan.json';

export async function prepare(dir, version, pin) {
  check(newer(version,'0.0.0'));
  const sums = (await text(join(dir,'SHA256SUMS'))).trim().split(/\r?\n/);
  const files = {};
  for (const [target,suffix] of Object.entries(TARGETS)) {
    const name = 'Starry-Wolf-'+version+'-'+suffix;
    const path = join(dir,name);
    const sha256 = await hashFile(path);
    const size = (await stat(path)).size;
    check(sums.filter(line => line.endsWith('  '+name)).length === 1 && sums.includes(sha256+'  '+name),'Unapproved release file');
    files[target]={name,sha256,size};
    if (target === 'win32-x64') {
      const {default:extract} = await import('@electron-internal/extract-zip');
      const tmp = await mkdtemp(join(tmpdir(),'starry-release-'));
      try {
        await extract(path,{dir:tmp});
        files[target].tree=await treeDigest(tmp);
        const app = join(tmp,'resources','app');
        const meta = JSON.parse(await text(join(app,'package.json')));
        check(meta.name === 'navopath-starry-wolf' && meta.version === version && meta.coopanion?.channel === 'portable');
        check(createPublicKey(await text(join(app,'app','starry-update.pub'))).equals(pin),'Incorrect update key in package');
        check((await stat(join(tmp,'Starry Wolf.exe'))).isFile());
      } finally {
        await rm(tmp,{recursive:true,force:true});
      }
    }
  }
  return JSON.stringify({schema:1,repository:REPO,version,channel:'stable',files});
}
export function seal(payload, version, expectedDigest, privateKey, pin) {
  check(payload.length < 8192 && digest(payload) === expectedDigest,'Release plan differs from approved checksum');
  check(privateKey.asymmetricKeyType === 'ed25519' && createPublicKey(privateKey).equals(pin),'Signing identity mismatch');
  const envelope = {payload, signature:sign(null,Buffer.from(payload),privateKey).toString('base64')};
  for (const target of Object.keys(TARGETS)) verifyManifest(envelope,pin,version,target);
  return JSON.stringify(envelope)+'\n';
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [mode,directory,approved] = process.argv.slice(2);
  const dir = resolve(directory);
  const pin = createPublicKey(await text('app/starry-update.pub'));
  const {version} = JSON.parse(await text('package.json'));
  if (mode === 'prepare') {
    check(!process.env.STARRY_UPDATE_KEY);
    const payload = await prepare(dir,version,pin);
    await writeFile(join(dir,planName),payload,{flag:'wx'});
    console.log('Review plan SHA-256:',digest(payload));
  } else {
    check(mode === 'sign' && process.env.GITHUB_ACTIONS === 'true' && process.env.GITHUB_REPOSITORY === REPO &&
      process.env.GITHUB_REF === 'refs/heads/release/starry-signer' && process.env.GITHUB_REF_PROTECTED === 'true');
    const privateKey=createPrivateKey({key:Buffer.from(process.env.STARRY_UPDATE_KEY,'base64'),type:'pkcs8',format:'der'});
    delete process.env.STARRY_UPDATE_KEY;
    const result = seal(await text(join(dir,planName)),version,approved,privateKey,pin);
    await writeFile(join(dir,MANIFEST),result,{flag:'wx'});
    console.log('Signed',MANIFEST,'for',version);
  }
}
