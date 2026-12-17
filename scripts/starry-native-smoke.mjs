/** Fresh hosted CI runner only. The app under test is the extracted, unmodified distributable. */
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { strict as assert } from 'node:assert';
import { setTimeout as sleep } from 'node:timers/promises';
assert.equal(process.env.GITHUB_ACTIONS, 'true');
assert.equal(process.env.STARRY_RUNNER, 'github-hosted');
assert.equal(process.env.GITHUB_REPOSITORY, 'shawn89890916/Coopanion');
assert.ok(['darwin', 'win32'].includes(process.platform));
const exe = resolve(process.argv[2]);
const win = process.platform === 'win32';
assert.equal(basename(exe), win ? 'Starry Wolf.exe' : 'Starry Wolf');
const profile = join(win ? process.env.APPDATA : join(homedir(), 'Library', 'Application Support'), 'Starry Wolf');
assert.equal(existsSync(profile), false, 'Never test on an existing profile');
const config = join(profile, 'home', 'companion', 'config.json');
const env = { ...process.env };
for (const key of Object.keys(env)) if (/^(ACTIONS_|GITHUB_|GH_|CORTICO_|COOPANION_|ELECTRON_)/.test(key)) delete env[key];
const child = spawn(exe, [], { env, stdio: 'ignore', cwd: process.env.RUNNER_TEMP });
let observed;
try {
  for (let i = 0; i < 120; i++) {
    if (child.exitCode !== null) throw Error('Application exited during startup: ' + child.exitCode);
    await sleep(500);
    if (!existsSync(config)) continue;
    try {
      const response = await fetch('http://127.0.0.1:17889/api/webui/providers/world%3Adesktop-pet/panels/pet/state', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"args":[]}',
        signal: AbortSignal.timeout(1400), redirect: 'error',
      });
      if (!response.ok) { observed = { status: response.status }; continue; }
      const { connected, inWindow, onDesktop, skin, renderedFigure } = await response.json();
      observed = { connected, inWindow, onDesktop, selected: skin?.figure, renderedFigure };
      if (connected && inWindow && onDesktop && renderedFigure === 'ruian-wolf' && skin?.figure === 'ruian-wolf') {
        const settings = JSON.parse(readFileSync(config, 'utf8'));
        assert.equal(settings.worlds['desktop-pet'].skin.figure, 'ruian-wolf');
        console.log('Fresh app startup verified: ' + JSON.stringify({ os: process.platform, arch: process.arch, ...observed }));
        process.exitCode = 0;
        break;
      }
    } catch (error) { observed = { status: error.name }; }
  }
  if (process.exitCode !== 0) throw Error('No visible native Starry Wolf: ' + JSON.stringify(observed));
} finally {
  if (child.exitCode === null) child.kill('SIGTERM');
}
