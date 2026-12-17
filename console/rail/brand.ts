import { LANGUAGE } from '../base/language.ts';
import { brandMark } from '../base/ui/icons.ts';
import { starryBrandName } from '../starry-brand.ts';

/** The settings rail uses the same original Starry Wolf mark as the installed app. */
export function sidebarBrand(doc: Document, _signal: AbortSignal): HTMLDivElement {
  const lockup = doc.createElement('div');
  lockup.className = 'companion-lockup';
  const name = starryBrandName(LANGUAGE);
  lockup.setAttribute('aria-label', name);
  lockup.setAttribute('role', 'img');
  const text = doc.createElement('span');
  text.textContent = name;
  text.className = 'companion-brand-label';
  lockup.append(brandMark(doc, 'companion-brand'), text);
  return lockup;
}
