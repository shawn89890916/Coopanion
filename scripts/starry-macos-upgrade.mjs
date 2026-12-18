/** Fresh hosted CI runner only. The app under test is the extracted, unmodified distributable. */
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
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
const upgradeOnly = process.argv[3] === 'verify-upgrade';
const prepareOld = process.argv[3] === 'prepare-old';
const win = process.platform === 'win32';
assert.equal(basename(exe), win ? 'Starry Wolf.exe' : 'Starry Wolf');
const profile = join(win ? process.env.APPDATA : join(homedir(), 'Library', 'Application Support'), 'Starry Wolf');
assert.equal(existsSync(profile), upgradeOnly, 'Unexpected disposable profile state');
const config = join(profile, 'home', 'companion', 'config.json');
const env = { ...process.env };
for (const key of Object.keys(env)) if (/^(ACTIONS_|GITHUB_|GH_|CORTICO_|COOPANION_|ELECTRON_)/.test(key)) delete env[key];
const child = spawn(exe, ['--remote-debugging-port=0', '--remote-debugging-address=127.0.0.1'], { env, stdio: 'ignore', cwd: process.env.RUNNER_TEMP });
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
      if (connected && inWindow && onDesktop && renderedFigure === (upgradeOnly ? 'lxk' : 'ruian-wolf') && skin?.figure === (upgradeOnly ? 'lxk' : 'ruian-wolf')) {
        const settings = JSON.parse(readFileSync(config, 'utf8'));
        assert.equal(settings.worlds['desktop-pet'].skin.figure, upgradeOnly ? 'lxk' : 'ruian-wolf');
        if (upgradeOnly) {
          assert.equal(settings.worlds['desktop-pet'].skin.scale, 1.25);
          assert.ok(existsSync(join(profile, 'home', 'companion', 'guide.json')));
          assert.equal(readFileSync(join(profile,'home','companion','guide.json'),'utf8'),readFileSync(join(process.env.RUNNER_TEMP,'guide-before.json'),'utf8'));
          console.log('Native macOS upgrade preserved LXK, scale 1.25 and completed welcome: ' + process.arch);
          process.exitCode = 0;
          break;
        }
        testingLxk = true;
        await finishFirstRun(profile, url);
        const done = join(profile, 'home', 'companion', 'guide.json');
        for (let j = 0; !existsSync(done) && j < 20; j++) await sleep(150);
        assert.ok(existsSync(done), 'Finished the real welcome without an account or download');
        const afterGuide = await (await query()).json();
        assert.equal(afterGuide?.skin?.figure, 'ruian-wolf', 'Confirming the current look does not switch figures');
        const testWalk = process.env.STARRY_CHECK_PACKAGED_WALK === '1';
        if (testWalk && !prepareOld) await checkPackagedWalk(profile, url, 'ruian-wolf');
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
        const picked = await get('/api/skin', { method:'POST', headers: { 'content-type':'application/json', origin:petURL.origin }, body:JSON.stringify({skin:prepareOld?{figure:'lxk',scale:1.25}:{figure:'lxk'}}) });
        assert(picked.ok, 'LXK selected through the same local endpoint as the appearance window');
        for(let j=0;j<40;j++){
          const result = await (await query()).json();
          if(result.renderedFigure==='lxk'&&result.skin?.figure==='lxk')break;
          if(j===39)throw Error('LXK never reached the original renderer');
          await sleep(220);
        }
        if (testWalk && !prepareOld) await checkPackagedWalk(profile, url, 'lxk');
        const profileState=JSON.parse(readFileSync(config,'utf-8'));
        assert.equal(profileState.worlds['desktop-pet'].skin.figure,'lxk');
        if (prepareOld) {
          assert.equal(profileState.worlds['desktop-pet'].skin.scale, 1.25);
          writeFileSync(join(process.env.RUNNER_TEMP, 'guide-before.json'),readFileSync(done));
          console.log('Prepared genuine 0.2.29 profile');
          process.exitCode=0;
          break;
        }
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
  if (child.exitCode === null) { child.kill('SIGTERM'); for(let i=0;i<40&&child.exitCode===null&&child.signalCode===null;i++) await sleep(150); }
}
