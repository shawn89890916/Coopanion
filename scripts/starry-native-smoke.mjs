/** Fresh hosted CI runner only. The app under test is the extracted, unmodified distributable. */
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { strict as assert } from 'node:assert';
import { setTimeout as sleep } from 'node:timers/promises';
import { finishFirstRun, checkPackagedWalk } from './starry-first-run.mjs';
assert.equal(process.env.GITHUB_ACTIONS, 'true');
assert.equal(process.env.STARRY_RUNNER, 'github-hosted');
assert.equal(process.env.GITHUB_REPOSITORY, 'shawn89890916/Coopanion');
assert.ok(['darwin', 'win32'].includes(process.platform));
const exe = resolve(process.argv[2]);
const win = process.platform === 'win32';
assert.equal(basename(exe), win ? 'Starry Wolf.exe' : 'Starry Wolf');
const profile = join(win ? process.env.APPDATA : join(homedir(), 'Library', 'Application Support'), 'Starry Wolf');
const retention = process.env.STARRY_VERIFY_RETAINED === '1';
assert.equal(existsSync(profile), retention, 'Use only the disposable hosted profile for the requested test');
const config = join(profile, 'home', 'companion', 'config.json');
const before = retention ? JSON.parse(readFileSync(config,'utf8')).worlds['desktop-pet'] : null;
const guider = join(profile,'home','companion','guide.json');
const guideBefore = retention ? readFileSync(guider,'utf8') : null;
const env = { ...process.env };
for (const key of Object.keys(env)) if (/^(ACTIONS_|GITHUB_|GH_|CORTICO_|COOPANION_|ELECTRON_)/.test(key)) delete env[key];
const child = spawn(exe, ['--remote-debugging-port=0', '--remote-debugging-address=127.0.0.1', ...(process.env.STARRY_NATIVE_DPR ? ['--force-device-scale-factor='+process.env.STARRY_NATIVE_DPR] : [])], { env, stdio: 'ignore', cwd: process.env.RUNNER_TEMP });
let observed;
const query = () => fetch('http://127.0.0.1:17889/api/webui/providers/world%3Adesktop-pet/panels/pet/state', {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"args":[]}',
  signal: AbortSignal.timeout(1400), redirect: 'error',
});
try {
  let testingLxk = false;
  for (let i = 0; i < 120; i++) {
    if (child.exitCode !== null) throw Error('Application exited during startup: ' + child.exitCode);
    await sleep(500);
    if (!existsSync(config)) continue;
    try {
      const response = await query();
      if (!response.ok) { observed = { status: response.status }; continue; }
      const { connected, inWindow, onDesktop, skin, renderedFigure, dressUrl, url } = await response.json();
      observed = { connected, inWindow, onDesktop, selected: skin?.figure, renderedFigure };
      if(retention && connected && inWindow && onDesktop && skin?.figure === before.skin.figure && renderedFigure === skin.figure){
        testingLxk = true;
        const after = JSON.parse(readFileSync(config,'utf8')).worlds['desktop-pet'];
        assert.equal(after.skin.figure, before.skin.figure);
        assert.equal(after.window.scale, before.window.scale);
        assert.equal(readFileSync(guider,'utf8'), guideBefore);
        await checkPackagedWalk(profile, url, skin.figure);
        console.log('0.2.30 -> 0.2.31 Windows profile verified:', JSON.stringify({ skin:after.skin.figure, scale:after.window.scale }));
        const petURL = new URL(dressUrl);
        assert.equal(petURL.hostname, '127.0.0.1');
        for (const target of ['lxk','ruian-wolf']) {
          const pick = await fetch(new URL('/api/skin', petURL), {
            method:'POST', headers:{'content-type':'application/json',origin:petURL.origin},
            body:JSON.stringify({skin:{figure:target}}), signal:AbortSignal.timeout(4000),redirect:'error',
          });
          assert.ok(pick.ok, 'Native wardrobe accepted ' + target);
          let ready = null;
          for(let poll=0;poll<40;poll++){
            const cur=await (await query()).json();
            if(cur.skin?.figure===target && cur.renderedFigure===target && cur.inWindow){ready=cur;break;}
            await sleep(220);
          }
          assert.ok(ready, 'Upgraded executable rendered ' + target);
          await checkPackagedWalk(profile,ready.url,target);
        }
        process.exitCode=0;
        break;
      }
      if (connected && inWindow && onDesktop && renderedFigure === 'ruian-wolf' && skin?.figure === 'ruian-wolf') {
        const settings = JSON.parse(readFileSync(config, 'utf8'));
        assert.equal(settings.worlds['desktop-pet'].skin.figure, 'ruian-wolf');
        testingLxk = true;
        await finishFirstRun(profile, url);
        const done = join(profile, 'home', 'companion', 'guide.json');
        for (let j = 0; !existsSync(done) && j < 20; j++) await sleep(150);
        assert.ok(existsSync(done), 'Finished the real welcome without an account or download');
        const afterGuide = await (await query()).json();
        assert.equal(afterGuide?.skin?.figure, 'ruian-wolf', 'Confirming the current look does not switch figures');
        const testWalk = process.env.STARRY_CHECK_PACKAGED_WALK === '1';
        if (testWalk) await checkPackagedWalk(profile, url, 'ruian-wolf');
        const petURL = new URL(dressUrl);
        assert.equal(petURL.hostname, '127.0.0.1');
        const get = (path, options = {}) => fetch(new URL(path, petURL), { signal: AbortSignal.timeout(4000), ...options, redirect: 'error' });
        const catalogResponse = await get('/api/figures');
        assert(catalogResponse.ok);
        const catalog = await catalogResponse.json();
        const lxk = catalog.find((p) => p.id === 'lxk');
        assert.equal(lxk?.base, '/web/lxk/');
        assert.equal(lxk.removable, false);
        const thumb = await get(lxk.base + lxk.thumb);
        assert.equal(thumb.headers.get('content-type'), 'image/webp');
        assert.equal(Buffer.from(await thumb.arrayBuffer()).toString('ascii', 8, 12), 'WEBP');
        const picked = await get('/api/skin', { method:'POST', headers: { 'content-type':'application/json', origin:petURL.origin }, body:JSON.stringify({skin:{figure:'lxk'}}) });
        assert(picked.ok, 'LXK selected through the same local endpoint as the appearance window');
        for(let j=0;j<40;j++){
          const result = await (await query()).json();
          if(result.renderedFigure==='lxk'&&result.skin?.figure==='lxk')break;
          if(j===39)throw Error('LXK never reached the original renderer');
          await sleep(220);
        }
        if (testWalk) await checkPackagedWalk(profile, url, 'lxk');
        const profileState=JSON.parse(readFileSync(config,'utf-8'));
        assert.equal(profileState.worlds['desktop-pet'].skin.figure,'lxk');
        const yyq = catalog.filter((p) => p.id === 'yyq');
        assert.equal(yyq.length, 1);
        assert.equal(yyq[0].base, '/web/yyq/');
        assert.equal(yyq[0].removable, false);
        const salute = await get('/web/yyq/poses/salute.webp');
        assert.equal(salute.headers.get('content-type'), 'image/webp');
        assert.equal(Buffer.from(await salute.arrayBuffer()).toString('ascii', 8, 16), 'WEBPVP8L');
        assert((await get('/api/skin', { method: 'POST', headers: { 'content-type': 'application/json', origin: petURL.origin }, body: JSON.stringify({ skin: { figure: 'yyq' } }) })).ok);
        for (let j = 0; j < 40; j++) {
          const result = await (await query()).json();
          const saved = JSON.parse(readFileSync(config, 'utf8'));
          if (result.renderedFigure === 'yyq' && result.skin?.figure === 'yyq' && saved.worlds['desktop-pet'].skin.figure === 'yyq') break;
          if (j === 39) throw Error('YYQ did not reach renderer or save');
          await sleep(220);
        }
        if (testWalk) await checkPackagedWalk(profile, url, 'yyq');
        console.log('Fresh app startup verified: ' + JSON.stringify({ os: process.platform, arch: process.arch, ...observed,
          guideCompleted:true, lxkBuiltIn:true, lxkRendered:true, yyqBuiltIn:true, yyqRendered:true, savedSkin:'yyq' }));
        process.exitCode = 0;
        break;
      }
    } catch (error) { if(testingLxk)throw error; observed = { status: error.name }; }
  }
  if (process.exitCode !== 0) throw Error('No visible native Starry Wolf: ' + JSON.stringify(observed));
} finally {
  if (child.exitCode === null) {
    if (win && process.env.STARRY_AUDIT_PIPELINE === '1') {
      try { execFileSync(join(process.env.SystemRoot,'System32','taskkill.exe'),['/PID',String(child.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'}); } catch {}
    } else child.kill('SIGTERM');
  }
}
