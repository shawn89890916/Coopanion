import { existsSync, readdirSync, readFileSync, mkdtempSync, cpSync, writeFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { figurePacks } from '../packages/cortico-world-desktop-pet/src/packs.ts';
import { starryBrandName } from '../console/starry-brand.ts';
import { sidebarBrand } from '../console/rail/brand.ts';

const root=fileURLToPath(new URL('../',import.meta.url)), pack=join(root,'packages/cortico-world-desktop-pet/web/lxk');
it('ships one offline LXK choice and leaves a previously imported LXK as the same choice',()=>{
 const fresh=figurePacks([]);
 const builtin=fresh.packs.filter(p=>p.id==='lxk');
 expect(builtin).toHaveLength(1);
 expect(builtin[0]).toMatchObject({id:'lxk',base:'/web/lxk/',builtin:true,manifest:{version:'2.0.0'}});
 expect(fresh.packs.some(p=>p.id==='ruian-wolf')).toBe(true);
 expect(readdirSync(join(pack,'poses'))).toHaveLength(24);
 const tmp=mkdtempSync(join(tmpdir(),'lxk-existing-')), old=join(tmp,'lxk');
 cpSync(pack,old,{recursive:true});
 const cfg=join(old,'figure.json'), json=JSON.parse(readFileSync(cfg,'utf8'));
 json.version='1.0.0';writeFileSync(cfg,JSON.stringify(json));
 const upgrade=figurePacks([tmp]);
 expect(upgrade.packs.filter(p=>p.id==='lxk')).toHaveLength(1);
 expect(upgrade.packs.find(p=>p.id==='lxk')).toMatchObject({base:'/packs/lxk/',builtin:false,manifest:{version:'1.0.0'}});
 expect(JSON.parse(readFileSync(cfg,'utf8')).version).toBe('1.0.0');
 expect(upgrade.problems).toEqual([]);
});
it('uses the original wolf brand in the rail and a multi-resolution shell asset',()=>{
 expect(starryBrandName('zh-Hant')).toBe('星星小狼');
 expect(starryBrandName('en')).toBe('Starry Wolf');
 const { document }=new JSDOM().window;
 const life=new AbortController();
 const node=sidebarBrand(document,life.signal);
 life.abort();
 expect(node.getAttribute('aria-label')).toBe(node.textContent);
 expect(node.querySelector('image')?.getAttribute('href')).toBe('starry-wolf.png');
 const ico=readFileSync(join(root,'app/icons/icon.ico'));
 const entries=Array.from({length:ico.readUInt16LE(4)},(_,i)=>ico.readUInt8(6+16*i)||256);
 expect(entries).toEqual([16,20,24,32,40,48,64,128,256]);
 for(const file of ['icon.png','tray.png','tray@2x.png','trayTemplate.png','trayTemplate@2x.png']){
  expect(existsSync(join(root,'app/icons',file))).toBe(true);
 }
});
