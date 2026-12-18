/** Hosted CI only: complete the normal welcome in the installed pet's renderer, without accounts. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

async function withPetPage(profile, petUrl, run) {
  const url = new URL(petUrl);
  assert.equal(url.hostname, '127.0.0.1');
  const retry = async (label, run, budget = 25_000) => {
    let last;
    const end = Date.now() + budget;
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
  const js = async (fn, ...args) => {
    const id = ++serial;
    const response = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => { pending.delete(id); reject(Error('native renderer did not answer')); }, 3000);
      pending.set(id, (value) => { clearTimeout(timer); pending.delete(id); resolve(value); });
      ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: {
        expression: '(' + fn.toString() + ')(...' + JSON.stringify(args) + ')', returnByValue: true, awaitPromise: true,
      } }));
    });
    if (response.error || response.result.exceptionDetails) throw Error('Native guide DOM evaluation failed');
    return response.result.result.value;
  };
  try {
    return await run({ js, retry });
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

export const checkPackagedWalk = (profile, petUrl, skin) => withPetPage(profile, petUrl, async ({ js, retry }) => {
  // Use the packaged window and its live animation clock; exercise the figure's normal desktop command transport.
  const command = (m) => js((skin, data) => {
    const frame = [...document.querySelectorAll('iframe.figure-frame')].find((n) => new URL(n.src).searchParams.get('pack') === skin);
    if (!frame) return false;
    if (globalThis.walkCheck?.frame !== frame) {
      globalThis.walkCheck = { frame, layouts: [] };
      addEventListener('message', (e) => {
        const c = globalThis.walkCheck;
        if (e.source !== c.frame.contentWindow || e.data?.t !== 'frame' || !e.data.layout) return;
        const { x, mode, facing } = e.data.layout;
        c.layouts.push({ x, mode, facing });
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
  assert.ok(width >= 550, 'Test window has room to see both directions');
  await command({ t:'set', state:{ roam:'off', motion:'high' } });
  await command({ t:'place', x:width/2, facing:1 });
  const tests = [
    { name:'right', m:{ t:'walk', x:width*.82, id:'right' }, want: (l) => l.mode==='walk' && l.facing===1 && l.x>width/2+35 },
    { name:'reverse', m:{ t:'walk', x:width*.18, id:'reverse' }, want: (l, prior) => l.mode==='walk' && l.facing===-1 && l.x<prior.x-30 },
    { name:'stop', m:{ t:'stop-walk', id:'reverse' }, want: (l, prior) => l.mode==='idle' && Math.abs(l.x-prior.x)<24 },
    { name:'run', m:{ t:'walk', x:width*.82, run:true, id:'run' }, want: (l, prior) => l.mode==='run' && l.facing===1 && l.x>prior.x+35 },
  ];
  let prior = observed;
  for (const { name, m, want } of tests) {
    await command(m);
    prior = await retry(skin + ' ' + name, async () => {
      const layout = await last();
      return layout && want(layout, prior) ? layout : null;
    });
  }
  await command({ t:'stop-walk', id:'run' });
  console.log('Packaged desktop movement verified: ' + JSON.stringify({ skin, stages: tests.map(x=>x.name), devicePixelRatio:await js(() => devicePixelRatio) }));
});

export const checkPackagedPhotoMaker = (profile, petUrl) => withPetPage(profile, petUrl, async ({ js, retry }) => {
  const fixture = readFileSync(new URL('../tests/fixtures/photo-pet/fictional-head.jpg', import.meta.url)).toString('base64');
  assert(await js(() => {
    const frame=document.createElement('iframe');
    frame.id='native-photo-check';
    // Exercise the actual same-origin wardrobe inside the shipped Electron renderer.
    frame.src='/dress';
    frame.style.cssText='position:fixed;inset:0;width:100%;height:100%;z-index:10000;background:white;';
    document.body.append(frame);
    return !!frame;
  }));
  const invoke = (action, source = '') => js((action, source) => {
    const f=document.querySelector('#native-photo-check'), d=f?.contentDocument, w=f?.contentWindow;
    if(!d||!w)return false;
    const pick=(s)=>d.querySelector(s);
    if(action==='diag')return w.__photoPetDiag??[];
    if(action==='alpha')return w.__photoPetAlpha??null;
    if(action==='open'){
      const b=pick('.make-photo-pet');
      if(!b)return false;
      w.__photoPetDiag=[];
      w.__photoPetAlpha=null;
      const NativeWorker=w.Worker;
      w.Worker=class extends NativeWorker {
        constructor(url,...options){
          super(url,...options);
          if(!String(url).endsWith('/photo-pet-cutout-worker.js')) return;
          const start=w.performance.now();
          const record=label=>w.__photoPetDiag.push([label,Math.round(w.performance.now()-start)]);
          record('worker-created');
          this.addEventListener('message',({data})=>{
            record(data?.photoDiag??(data?.image?'worker-result':'worker-null'));
            if(!data?.image)return;
            const canvas=new w.OffscreenCanvas(data.image.width,data.image.height), context=canvas.getContext('2d');
            context.drawImage(data.image,0,0);
            const pixels=context.getImageData(0,0,canvas.width,canvas.height).data;
            let opaque=0,transparent=0,feather=0;
            for(let i=3;i<pixels.length;i+=4){const a=pixels[i];if(a===0)transparent++;else if(a===255)opaque++;else feather++;}
            w.__photoPetAlpha={pixels:pixels.length/4,opaque,transparent,feather,corner:pixels[3]};
          });
          this.addEventListener('error',()=>record('worker-error'));
          this.addEventListener('messageerror',()=>record('worker-message-error'));
        }
      };
      b.click(); return true;
    }
    if(action==='first'||action==='second'){
      const field=pick('#ppm-photo');
      if(!field||field.disabled)return false;
      if(action==='second'){
        const details=pick('.ppm-extra'), wave=pick('[data-slot=wave]');
        if(!details||!wave||wave.disabled)return false;
        details.open=true;wave.click();
      }
      const data=Uint8Array.from(atob(source),c=>c.charCodeAt(0));
      const dt=new w.DataTransfer();
      dt.items.add(new w.File([data],action+'.jpg',{type:'image/jpeg'}));
      field.files=dt.files;field.dispatchEvent(new w.Event('change',{bubbles:true}));return true;
    }
    if(action==='cutout'){
      const auto=pick('.ppm-auto:not([hidden]) input');
      return Boolean(auto?.checked && pick('.ppm[data-photo-ready]'));
    }
    if(action==='save'){
      const b=pick('.ppm-set');
      if(!b||b.disabled)return false;b.click();return true;
    }
    if(action==='close'){
      if(pick('.ppm'))return false;
      f.remove();return true;
    }
    return false;
  },action,source);
  await retry('open the shipped photo maker',()=>invoke('open'));
  await retry('wait for the dynamically loaded photo dialog and select the default photo',()=>invoke('first',fixture));
  try { await retry('run local photo cutout',()=>invoke('cutout'),45_000); }
  finally { console.log('Photo cutout diagnostic: '+JSON.stringify(await invoke('diag'))); }
  const alpha=await invoke('alpha');
  assert(alpha?.opaque >= alpha?.pixels*.01 && alpha?.transparent >= alpha?.pixels*.10 && alpha?.feather > 0 && alpha?.corner === 0,
    'Intel synthetic portrait needs a retained head, transparent background and feathered boundaries');
  console.log('Photo cutout alpha: '+JSON.stringify(alpha));
  const diag=await invoke('diag');
  assert(diag.some(([stage])=>stage==='cpu-cutout-found'),'This Intel diagnostic must exercise the WebGL-free CPU path');
  await retry('select the optional wave photo',()=>invoke('second',fixture));
  await retry('run second local photo cutout',()=>invoke('cutout'),45_000);
  await retry('confirm the fully initialized photo maker',()=>invoke('save'));
  await retry('import and apply within the app',()=>invoke('close'));
});
