/** Hosted CI only: complete the normal welcome in the installed pet's renderer, without accounts. */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

async function withPetPage(profile, petUrl, run) {
  const url = new URL(petUrl);
  assert.equal(url.hostname, '127.0.0.1');
  const retry = async (label, run) => {
    let last;
    const end = Date.now() + 25_000;
    while (Date.now() < end) {
      try { const value = await run(); if (value) return value; } catch (err) { last = err; }
      await sleep(175);
    }
    throw Error('Native guide, ' + label, { cause: last });
  };
  const { page, port } = await retry('find the original pet renderer', async () => {
    // This app and its separately spawned pet window each get their own ephemeral CDP port.
    for (const dir of [join(profile, 'pet-window'), profile]) {
      try {
        const port = Number(readFileSync(join(dir, 'DevToolsActivePort'), 'utf8').split(/\r?\n/)[0]);
        if (!Number.isInteger(port) || port <= 0 || port > 65535) continue;
        const r = await fetch('http://127.0.0.1:' + port + '/json/list', { signal: AbortSignal.timeout(800), redirect:'error' });
        const page = (await r.json()).find((target) => target.type === 'page' && target.url.split('#')[0] === petUrl);
        if (page) return { page, port };
      } catch { /* neither renderer is ready yet */ }
    }
    return null;
  });
  const wire = new URL(page.webSocketDebuggerUrl);
  assert.equal(wire.hostname, '127.0.0.1');
  assert.equal(wire.port, String(port));
  const ws = new WebSocket(wire);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  let serial = 0;
  const pending = new Map();
  ws.addEventListener('message', ({ data }) => {
    const read = JSON.parse(data);
    pending.get(read.id)?.(read);
  });
  const send = async (method, params) => {
    const id = ++serial;
    const response = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => { pending.delete(id); reject(Error('native renderer did not answer')); }, 3000);
      pending.set(id, (value) => { clearTimeout(timer); pending.delete(id); resolve(value); });
      ws.send(JSON.stringify({ id, method, params }));
    });
    if (response.error) throw Error(response.error.message);
    return response.result;
  };
  const js = async (fn, ...args) => {
    const response = { result: await send('Runtime.evaluate', {
      expression: '(' + fn.toString() + ')(...' + JSON.stringify(args) + ')', returnByValue: true,
    }) };
    if (response.result.exceptionDetails) throw Error('Native guide DOM evaluation failed');
    return response.result.result.value;
  };
  try {
    return await run({ js, retry, send });
  } finally {
    ws.close();
  }
}

export const finishFirstRun = (profile, petUrl) => withPetPage(profile, petUrl, async ({ js, retry }) => {
  const click = (text, phrase, selector = '.d-body button') => retry(text, () => js((text, phrase, selector) => {
    const on = (e) => e && e.getClientRects().length > 0 && !e.closest('[hidden]');
    const button = [...document.querySelectorAll(selector)].find((el) =>
      on(el) && el.textContent.trim() === text && (!phrase || el.closest('.bubble')?.querySelector('.b-text')?.textContent.includes(phrase) || (
        !el.closest('.bubble') && [...document.querySelectorAll('.b-text')].some((line) => on(line) && line.textContent.includes(phrase))
      )));
    if (!button) return false;
    button.click(); return true;
  }, text, phrase, selector));
  const form = (title, value) => retry(title, () => js((title, value) => {
    const field = [...document.querySelectorAll('.d-field input[type=text]')]
      .find((el) => el.getClientRects().length && !el.closest('[hidden]') && el.getAttribute('aria-label').includes(title));
    if (!field) return false;
    if (value !== null) { field.value = value; field.dispatchEvent(new Event('input', { bubbles: true })); }
    field.form.requestSubmit(); return true;
  }, title, value));
    await click('Hello!', undefined, '.d-body .d-cardlbl');
    await click('✓', undefined);
    await click('Next', 'Starry Wolf!');
    await form('What should I call you?', 'Build checker');
    await click("I'd rather not say", 'Where did you hear');
    await click('Like that', 'What do you think');
    await click('Like that', 'Should I keep quiet');
    await click('Like that', 'Response mode');
    // Default English provider uses a model/key; nothing is sent or downloaded.
    await click('OpenAI', 'Which service', '.d-body .d-cardlbl');
    await click('Use this one', 'Which service');
    await form("By default I'll use", null);
    await click('Later', 'API Key', '.d-body .d-alt');
    await retry('skip voice model or continue if not offered', () => js(() => {
      const button = [...document.querySelectorAll('.d-body .d-pill')]
        .find((el) => !el.closest('[hidden]') && el.getClientRects().length && ['Not now', 'Got it'].includes(el.textContent.trim()));
      if (!button) return false;
      if (button.textContent.trim() === 'Not now') button.click();
      return true;
    }));
    await click('Got it', 'rest the pointer');
    await click('OK', 'Rest the pointer on me');
    await click('Understood', 'System prompt');
    await click("Let's go", 'All set!');
});

export const checkPackagedWalk = (profile, petUrl, skin) => withPetPage(profile, petUrl, async ({ js, retry, send }) => {
  // Use the packaged window and its live animation clock; exercise the figure's normal desktop command transport.
  const command = (m) => js((skin, data) => {
    const frame = [...document.querySelectorAll('iframe.figure-frame')].find((n) => new URL(n.src).searchParams.get('pack') === skin);
    if (!frame) return false;
    if (globalThis.walkCheck?.frame !== frame) {
      globalThis.walkCheck = { frame, layouts: [] };
      addEventListener('message', (e) => {
        const c = globalThis.walkCheck;
        if (e.source !== c.frame.contentWindow || e.data?.t !== 'frame' || !e.data.layout) return;
        const { x, mode, facing, busy } = e.data.layout;
        c.layouts.push({ x, mode, facing, busy });
        if (c.layouts.length > 512) c.layouts.shift();
      }, { signal: (() => {
        globalThis.walkCheckListener?.abort();
        globalThis.walkCheckListener = new AbortController();
        return globalThis.walkCheckListener.signal;
      })() });
    }
    if (data) frame.contentWindow.postMessage(data, '*');
    return true;
  }, skin, m);
  const last = () => js(() => globalThis.walkCheck?.layouts.at(-1));
  const observed = await retry(skin + ' rendered', async () => {
    if (!await command(null)) return null;
    return await last();
  });
  const width = await js(() => innerWidth);
  assert.ok(width >= 400, 'Test window has room to see both directions');
  await command({ t:'set', state:{ roam:'off', motion:'high' } });
  const spawnLayout = await retry(skin + ' settled after spawn', async () => {
    const frame = await last();
    if (frame?.mode === 'idle' && !frame.busy) return frame;
    throw Error(JSON.stringify(frame));
  });
  await command({ t:'place', x:width/2, facing:1 });
  await retry(skin + ' movement test start', async () => {
    const frame = await last();
    if (frame && Math.abs(frame.x - width/2) < 5 && !frame.busy) return frame;
    throw Error(JSON.stringify({ frame, spawnLayout, width }));
  });
  const tests = [
    { name:'right', m:{ t:'walk', x:width*.82, id:'right' }, want: (l) => l.mode==='walk' && l.facing===1 && l.x>width/2+35 },
    { name:'reverse', m:{ t:'walk', x:width*.18, id:'reverse' }, want: (l, prior) => l.mode==='walk' && l.facing===-1 && l.x<prior.x-30 },
    { name:'stop', m:{ t:'stop-walk', id:'reverse' }, want: (l, prior) => l.mode==='idle' && Math.abs(l.x-prior.x)<24 },
    { name:'run', m:{ t:'walk', x:width*.82, run:true, id:'run' }, want: (l, prior) => l.mode==='run' && l.facing===1 && l.x>prior.x+35 },
  ];
  const photo = async (name, layout) => {
    if (!process.env.STARRY_CAPTURE_NATIVE) return;
    const height = await js(() => innerHeight);
    // Capture only the pet's visible alpha; a profile without a configured provider can
    // overlay its guide cards. Don't hide those in the movement test, only during this screenshot.
    await js(() => {
      const style = document.createElement('style');
      style.id = 'walk-audit-figure-only';
      style.textContent = 'body *:not(:has(iframe.figure-frame)):not(iframe.figure-frame){visibility:hidden!important}';
      document.head.append(style);
    });
    let image;
    try {
      await sleep(32);
      image = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false, clip: {
        x: Math.max(0, Math.min(width-240, Math.round(layout.x)-120)),
        y: Math.max(0,height-280), width: 240, height: Math.min(280,height), scale:1,
      } });
    } finally {
      await js(() => document.querySelector('#walk-audit-figure-only')?.remove() ?? null);
    }
    assert.ok(image?.data, 'Native packaged desktop capture');
    writeFileSync(join(process.env.STARRY_CAPTURE_NATIVE, skin+'-'+name+'.png'), Buffer.from(image.data,'base64'));
  };
  let prior = observed;
  for (const { name, m, want } of tests) {
    await command(m);
    prior = await retry(skin + ' ' + name, async () => {
      const layout = await last();
      if (layout && want(layout, prior)) return layout;
      throw Error(JSON.stringify({ layout, prior, width }));
    });
    await photo(name, prior);
  }
  await command({ t:'stop-walk', id:'run' });
  console.log('Packaged desktop movement verified: ' + JSON.stringify({ skin, stages: tests.map(x=>x.name), devicePixelRatio:await js(() => devicePixelRatio) }));
});
