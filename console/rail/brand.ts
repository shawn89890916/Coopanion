import { LANGUAGE } from '../base/language.ts';
import { brandMark, christmasHat } from '../base/ui/icons.ts';
import { starryBrandName } from '../../core/starry-brand.ts';

/** The settings rail uses the same original Starry Wolf mark as the installed app. */
export function sidebarBrand(doc: Document, signal: AbortSignal): HTMLDivElement {
  const lockup = doc.createElement('div');
  lockup.className = 'companion-lockup';
  const name = starryBrandName(LANGUAGE);
  lockup.setAttribute('aria-label', name);
  lockup.setAttribute('role', 'img');
  const text = doc.createElement('span');
  text.textContent = name;
  text.className = 'companion-brand-label';
  const mark = brandMark(doc, 'companion-brand');
  lockup.append(mark, text);

  // Keep the original seasonal detail without swapping out or distorting the wolf.
  const hat = christmasHat(doc);
  hat.classList.add('companion-brand-hat');
  hat.setAttribute('transform', 'translate(22 12) scale(0.22)');
  const win = doc.defaultView;
  let midnightTimer: ReturnType<typeof setTimeout> | undefined;
  const refresh = (): void => {
    clearTimeout(midnightTimer);
    const now = new Date();
    if (now.getMonth() === 11 && (now.getDate() === 24 || now.getDate() === 25)) mark.append(hat);
    else hat.remove();
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    midnightTimer = setTimeout(refresh, midnight.getTime() - now.getTime());
  };
  if (!signal.aborted) {
    refresh();
    win?.addEventListener('focus', refresh);
    doc.addEventListener('visibilitychange', refresh);
    signal.addEventListener('abort', () => {
      clearTimeout(midnightTimer);
      win?.removeEventListener('focus', refresh);
      doc.removeEventListener('visibilitychange', refresh);
    }, { once: true });
  }
  return lockup;
}
