// THE SITE, BESIDE THE FORM. This runs the real website inside the admin page, and shows it words that are not saved yet.
// The admin page says what to show; a click on the page is sent back, so the form can jump to that text.
import { flushSync } from 'react-dom';
import type { Root } from 'react-dom/client';
import { MotionGlobalConfig } from 'framer-motion';
import { content } from '../content';
import type { UserProfile, ViewState } from '../types';
import App, { type Controls } from '../App';
import { plain, type FromSite, type Scene } from './words';

const tell = (message: FromSite) => parent.postMessage(message, location.origin);
let ownClick = false;
let lastView = '';
let ringed: HTMLElement | null = null;

/** The smallest thing on the page that shows this text. */
function findText(mark: string) {
  const want = plain(mark);
  const area = document.querySelector('.fixed.inset-0') ?? document.querySelector('main') ?? document.body;
  if (!want) return null;
  if (/^https?:/.test(want)) return [...area.querySelectorAll<HTMLElement>('a[href], iframe')].find((e) => [e.getAttribute('href'), e.getAttribute('src')].some((at) => at && plain(at) === want)) ?? null;
  let exact: HTMLElement | null = null;
  let near: HTMLElement | null = null;
  for (const e of area.querySelectorAll<HTMLElement>('*')) {
    if (e.closest('svg')) continue;
    const has = plain(e.textContent ?? '');
    if (has === want) exact = e;
    else if (has.includes(want) && has.length <= want.length + 24 && (!near || has.length <= plain(near.textContent ?? '').length)) near = e;
  }
  return exact ?? near;
}

/** Scrolls only inside this frame. scrollIntoView would also scroll the admin page around it. */
function reach(target: HTMLElement) {
  let box: HTMLElement | null = target.parentElement;
  while (box && !(box.scrollHeight > box.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
  const at = target.getBoundingClientRect();
  const frame = box && box !== document.body && box !== document.documentElement ? box.getBoundingClientRect() : { top: 90, bottom: innerHeight };
  if (at.top >= frame.top + 8 && at.bottom <= frame.bottom - 8) return;
  const by = at.top - frame.top - Math.max(16, (frame.bottom - frame.top - at.height) / 2);
  if (box && box !== document.body && box !== document.documentElement) box.scrollTop += by;
  else scrollBy(0, by);
}

/** App hands over the controls that pick the page, the profile and the pop-up. */
function listen(controls: Controls) {
  const show = (event: MessageEvent) => {
    if (event.origin !== location.origin || event.source !== parent || event.data?.iskolar !== 'show') return;
    const scene = event.data.scene as Scene;
    const inner = document.querySelector('.fixed.inset-0 .overflow-y-auto')?.scrollTop ?? 0;
    const down = scrollY;
    Object.assign(content, scene.content);
    flushSync(() => {
      controls.setView(scene.view);
      controls.setProfile({ preferredCourses: [], ...scene.profile });
      controls.setDetailItem(scene.detail);
    });
    ownClick = true;
    for (const button of document.querySelectorAll('button')) {
      const says = plain(button.textContent ?? '');
      if (says.startsWith('see all') || (scene.open && says === plain(scene.open))) flushSync(() => button.click());
    }
    ownClick = false;
    // The page was drawn again, so put the scrolling back where it was.
    scrollTo(0, scene.view === lastView ? down : 0);
    const box = document.querySelector('.fixed.inset-0 .overflow-y-auto');
    if (box) box.scrollTop = inner;
    for (const e of document.querySelectorAll('a,button,input,textarea,select,iframe')) e.setAttribute('tabindex', '-1');
    const target = findText(scene.mark);
    if (target) {
      target.classList.add('being-edited');
      reach(target);
    }
    ringed = target;
    lastView = scene.view;
    document.documentElement.classList.add('shown');
    tell({ iskolar: 'drawn', found: Boolean(target) || !scene.mark });
  };
  addEventListener('message', show);
  tell({ iskolar: 'ready' });
}

/** Nothing on this page really works: a click only says what was clicked. */
function clicked(event: Event) {
  if (ownClick) return;
  event.preventDefault();
  event.stopPropagation();
  if (event.type !== 'click') return;
  const target = event.target as HTMLElement;
  const texts: string[] = [];
  for (let e: HTMLElement | null = target; e && e !== document.body && texts.length < 8; e = e.parentElement) {
    const has = plain(e.textContent ?? '');
    if (has && has.length < 900 && has !== texts.at(-1)) texts.push(has);
  }
  const button = target.closest('button');
  tell({
    iskolar: 'clicked', texts,
    href: target.closest('a')?.getAttribute('href') ?? '',
    menu: target.closest('header') && !target.closest('.fixed.inset-0') ? plain(button?.textContent ?? '') : '',
    close: Boolean(target.closest('.fixed.inset-0') && ((button && !button.textContent?.trim()) || target.matches('.absolute.inset-0'))),
  });
}

/** Only for this view: hidden until the first words arrive, no fading in, and a ring around the text being edited. */
const STYLE = `
  html:not(.shown) body { visibility: hidden; }
  * { cursor: pointer !important; }
  [style*="opacity"] { opacity: 1 !important; transform: none !important; height: auto !important; }
  .being-edited { box-shadow: 0 0 0 4px #fde047, 0 0 0 6px #18181b !important; border-radius: 2px; position: relative; z-index: 1; }`;

export function start(root: Root) {
  document.head.appendChild(document.createElement('style')).textContent = STYLE;
  MotionGlobalConfig.skipAnimations = true;
  for (const type of ['mousedown', 'click', 'submit']) addEventListener(type, clicked, true);
  // The site's styles are made a moment after a new page or pop-up appears, and they move things. Scroll again when they land.
  new MutationObserver(() => { if (ringed?.isConnected) reach(ringed); }).observe(document.head, { childList: true, characterData: true, subtree: true });
  root.render(<App onReady={listen} />);
}
