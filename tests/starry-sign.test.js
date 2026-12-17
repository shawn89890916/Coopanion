import { createHash, generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { it, expect } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import release from '../app/starry-release.cjs';
import { prepare, seal } from '../scripts/starry-release-sign.mjs';
const hash = value => createHash('sha256').update(value).digest('hex');
it('binds the approved checksums and extracted Windows tree to a separate signing identity',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'signed-release-'));
  try {
    const {publicKey,privateKey}=generateKeyPairSync('ed25519');
    const other=generateKeyPairSync('ed25519');
    const version='0.2.40';
    const zip=zipSync({
      'Starry Wolf.exe':strToU8('fixture'),
      'resources/app/package.json':strToU8(JSON.stringify({version,name:'navopath-starry-wolf',coopanion:{channel:'portable'}})),
      'resources/app/app/starry-update.pub':strToU8(publicKey.export({type:'spki',format:'pem'})),
    });
    const sums=[];
    for (const suffix of Object.values(release.TARGETS)){
      const name='Starry-Wolf-'+version+'-'+suffix;
      const data=suffix.endsWith('.zip')?zip:Buffer.from(suffix);
      writeFileSync(join(dir,name),data);
      sums.push(hash(data)+'  '+name);
    }
    writeFileSync(join(dir,'SHA256SUMS'),sums.join('\n'));
    const body=await prepare(dir,version,publicKey);
    const signed=JSON.parse(seal(body,version,hash(body),privateKey,publicKey));
    for(const target of Object.keys(release.TARGETS))expect(release.verifyManifest(signed,publicKey,version,target).size).toBeGreaterThan(0);
    expect(()=>seal(body+' ',version,hash(body),privateKey,publicKey)).toThrow();
    expect(()=>seal(body,version,hash(body),other.privateKey,publicKey)).toThrow();
    await expect(prepare(dir,version,other.publicKey)).rejects.toThrow();
    writeFileSync(join(dir,'Starry-Wolf-'+version+'-mac-x64.dmg'),'bad');
    await expect(prepare(dir,version,publicKey)).rejects.toThrow();
  }finally{rmSync(dir,{force:true,recursive:true});}
});
