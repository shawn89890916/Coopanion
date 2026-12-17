import { readFileSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';
import { clipForWolfAction, knownPoses, wolfFile } from '../packages/cortico-world-desktop-pet/web/ruian-wolf/wolf-motion.js';
import { createWolfBody } from '../packages/cortico-world-desktop-pet/web/ruian-wolf/figure.js';
import * as kit from '../packages/cortico-world-desktop-pet/web/kit/body.js';
import { JSDOM } from 'jsdom';

const base = new URL('../packages/cortico-world-desktop-pet/web/ruian-wolf/', import.meta.url);
const info = JSON.parse(readFileSync(new URL('figure.json', base), 'utf8'));
it('keeps every pose local and decodable by format, and every action in the native kit', () => {
  const files = [...new Set(knownPoses.map(wolfFile))].sort();
  expect(files).toHaveLength(88);
  expect(files).toEqual(readdirSync(base).filter(f => /\.(webp|png)$/.test(f)).sort());
  for (const file of files) {
    const data = readFileSync(new URL(file, base));
    expect(data.toString('ascii', file.endsWith('.png') ? 1 : 8, file.endsWith('.png') ? 4 : 12)).toBe(file.endsWith('.png') ? 'PNG' : 'WEBP');
  }
  const dom = new JSDOM('<main></main>');
  dom.window.matchMedia = () => ({ matches: false });
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', { value: dom.window.document, configurable: true });
  try {
    const host = { root: document.querySelector('main'), bounds: () => ({ W: 800, H: 500, floorY: 480, S: .5 }), emit() {}, sound() {} };
    const body = createWolfBody(base, { kit, host });
    const sequences = new Set();
    for (const { id } of info.vocab) {
      expect(body.words).toContain(id);
      const [, poses] = clipForWolfAction(id);
      sequences.add(poses.join('/'));
      for (const pose of poses) expect(knownPoses).toContain(pose);
    }
    expect(sequences.size).toBeGreaterThan(70);
    body.resize();
    for (let i = 0; i < 100; i++) body.step(1 / 60);
    expect(document.querySelector('image[data-wolf-pose]')).toBeTruthy();
    expect(body.layout().box.w).toBeGreaterThan(0);
    body.dispose();
  } finally {
    if (previous) Object.defineProperty(globalThis, 'document', previous);
    else delete globalThis.document;
    dom.window.close();
  }
});
