/** Rebuild app icons from the licensed original Starry Wolf sprite (no generative redraw).
 * ImageMagick 7, Node 22+, no network. The macOS menu bar uses a one-color alpha silhouette.
 */
const { spawnSync } = require('node:child_process');
const { mkdtempSync, readFileSync, writeFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const root=join(__dirname,'..');
const face=join(root,'packages/cortico-world-desktop-pet/web/ruian-wolf/pet_idle.png');
const iconDir=join(root,'app','icons');
const dir=mkdtempSync(join(tmpdir(),'starry-icons-'));
function convert(args){
 const r=spawnSync('magick',args,{encoding:'utf8'});
 if(r.error||r.status!==0)throw r.error??Error(r.stderr);
}
function tile(size,out,round=true,mono=false){
 const over=Math.round(size*.85);
 const source=[face,'-crop','269x244+84+35','+repage','-resize',over+'x'+over];
 if(mono){
  convert([...source,'-background','none','-gravity','center','-extent',size+'x'+size,'-channel','RGB','-evaluate','set','0','+channel','PNG32:'+out]);
 }else if(round){
  const r=Math.round(size*.235);
  convert(['-size',size+'x'+size,'xc:none','-fill','#392c4d','-stroke','none','-draw','roundrectangle 1,1 '+(size-2)+','+(size-2)+' '+r+','+r,
   '(',...source,')','-gravity','center','-composite','PNG32:'+out]);
 }else convert(['-size',size+'x'+size,'xc:#392c4d','(',...source,')','-gravity','center','-composite','PNG32:'+out]);
}
function ico(entries){
 const head=Buffer.alloc(6+16*entries.length);
 head.writeUInt16LE(1,2);head.writeUInt16LE(entries.length,4);
 let offset=head.length;
 entries.forEach(([size,data],i)=>{
  const p=6+16*i;
  head.writeUInt8(size===256?0:size,p);head.writeUInt8(size===256?0:size,p+1);
  head.writeUInt16LE(1,p+4);head.writeUInt16LE(32,p+6);head.writeUInt32LE(data.length,p+8);head.writeUInt32LE(offset,p+12);
  offset+=data.length;
 });
 return Buffer.concat([head,...entries.map(x=>x[1])]);
}
try{
 tile(512,join(iconDir,'icon.png'));tile(32,join(iconDir,'tray.png'));tile(64,join(iconDir,'tray@2x.png'));
 tile(18,join(iconDir,'trayTemplate.png'),true,true);tile(36,join(iconDir,'trayTemplate@2x.png'),true,true);
 tile(512,join(root,'core','seed','avatar.png'),false);
 const all=[16,20,24,32,40,48,64,128,256].map(n=>{
  const path=join(dir,n+'.png');tile(n,path);return [n,readFileSync(path)];
 });
 writeFileSync(join(iconDir,'icon.ico'),ico(all));
}catch(error){console.error(error);process.exitCode=1}finally{rmSync(dir,{recursive:true,force:true})}
