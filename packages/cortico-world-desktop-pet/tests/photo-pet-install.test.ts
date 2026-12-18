import { describe, expect, it } from 'vitest';
import { createPhotoPetInstaller } from '../web/photo-pet-install.js';

const id = 'photo-0123456789abcdef';
const token = 'staged-pack-token';
const pack = { id, dir: '', installed: null as string | null, skipped: [] as string[] };
const skin = { figure: 'coo', scheme: 'other', colors: { head: { main: 'green' } } };
const archive = () => Promise.resolve({ id, zip: new Blob(['fixture ZIP'], { type: 'application/zip' }) });
const staged = { token, packs: [pack], problems: [] as string[] };
const response = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });

function fixture({ stage = staged, saves = { installed: [id] }, saveStatus = 200, selectStatus = 200, observed = id } = {}) {
  const requests: [string, RequestInit][] = [];
  const updated: string[] = [];
  let readState = false;
  const installer = createPhotoPetInstaller({
    fetcher: async (path: string, request: RequestInit) => {
      requests.push([path, request]);
      if (path === '/api/figures/import') return response(stage);
      if (path === '/api/figures/import/install') return response(saves, saveStatus);
      if (path === '/api/skin') return response({ ok: selectStatus === 200 }, selectStatus);
      if (path === '/api/state') {
        const status = response({ skin: readState ? { figure: observed } : skin });
        readState = true;
        return status;
      }
      throw new Error('unexpected endpoint ' + path);
    },
    onChanged: (id: string) => { updated.push(id); },
  });
  return { installer, requests, updated };
}

describe('wardrobe photo pack one-click activation', () => {
  it('installs only the exact newly staged id, keeps unrelated appearance, and verifies live selection', async () => {
    const { installer, requests, updated } = fixture();
    expect(await installer.install(archive)).toEqual({ ok: true, id });
    expect(requests.map(([path]) => path)).toEqual(['/api/figures/import', '/api/figures/import/install', '/api/state', '/api/skin', '/api/state']);
    expect(requests.every(([, req]) => req.credentials === 'same-origin' && req.cache === 'no-store')).toBe(true);
    expect(requests[0]![1].headers).toEqual({ 'content-type': 'application/zip' });
    expect(JSON.parse(String(requests[1]![1].body))).toEqual({ token, dirs: [''] });
    expect(JSON.parse(String(requests[3]![1].body))).toEqual({ skin: { ...skin, figure: id, scheme: '' } });
    expect(updated).toEqual([id]);
  });

  it('does not automatically install extra, mismatched, previously installed, or partially parsed packs', async () => {
    for (const entry of [
      { ...staged, packs: [pack, pack] },
      { ...staged, packs: [{ ...pack, id: 'photo-ffffffffffffffff' }] },
      { ...staged, packs: [{ ...pack, installed: '1.0.0' }] },
      { ...staged, packs: [{ ...pack, skipped: ['test warning'] }] },
      { ...staged, problems: ['test problem'] },
    ]) {
      const { installer, requests } = fixture({ stage: entry });
      expect(await installer.install(archive)).toEqual({ ok: false, error: 'install' });
      expect(requests.map(([path]) => path)).toEqual(['/api/figures/import']);
    }
  });

  it('leaves the existing selection alone if the atomic install is rejected', async () => {
    const { installer, requests } = fixture({ saveStatus: 409 });
    expect(await installer.install(archive)).toEqual({ ok: false, error: 'install' });
    expect(requests.map(([path]) => path)).toEqual(['/api/figures/import', '/api/figures/import/install']);
  });

  it('distinguishes installed-but-not-worn; it never retries the ZIP or silently overwrites', async () => {
    for (const failure of [{ selectStatus: 500 }, { observed: 'coo' }]) {
      const { installer, updated, requests } = fixture(failure);
      expect(await installer.install(archive)).toEqual({ ok: false, error: 'activate', installed: true, id });
      expect(requests.filter(([path]) => path === '/api/figures/import')).toHaveLength(1);
      expect(updated).toEqual([id]);
    }
  });

  it('blocks overlapping calls and releases the gate if local rendering fails', async () => {
    const { installer, requests } = fixture();
    let reject!: (err: Error) => void;
    const one = installer.install(() => new Promise((_, fail) => { reject = fail; }));
    expect(installer.busy).toBe(true);
    expect(await installer.install(archive)).toEqual({ ok: false, error: 'busy' });
    reject(new Error('decode failed'));
    expect(await one).toEqual({ ok: false, error: 'create' });
    expect(installer.busy).toBe(false);
    expect(requests).toHaveLength(0);
  });

  it('rejects non-generated IDs and non-ZIP input before any request', async () => {
    const { installer, requests } = fixture();
    expect(await installer.install(async () => ({ id: 'coo', zip: new Blob(['ZIP'], { type: 'application/zip' }) }))).toEqual({ ok: false, error: 'create' });
    expect(await installer.install(async () => ({ id, zip: new Blob(['PNG'], { type: 'image/png' }) }))).toEqual({ ok: false, error: 'create' });
    expect(requests).toHaveLength(0);
  });
});
