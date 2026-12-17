// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { starryRelease } from '../console/features/release.ts';
const tag = 'starry-wolf-0.2.29';
const url = 'https://github.com/shawn89890916/Coopanion/releases/tag/' + tag;
const fresh = { tag_name: tag, html_url: url, draft: false, prerelease: false };
it('shows only a newer stable Starry Wolf download from our fork', () => {
  expect(starryRelease(fresh, '0.2.28')).toEqual({ version: '0.2.29', url });
  for (const item of [null, { draft: true }, { prerelease: true }, { tag_name: 'v0.2.29' },
    { html_url: url.replace('shawn89890916', 'Pal-AI-Lab') }, { html_url: url + '?x' },
    { tag_name: tag + '-beta' }, { html_url: url.replace('https:', 'http:') }]) {
    expect(starryRelease(item ? { ...fresh, ...item } : item, '0.2.28')).toBeNull();
  }
  for (const version of ['0.2.29', '1.0.0']) expect(starryRelease(fresh, version)).toBeNull();
});
