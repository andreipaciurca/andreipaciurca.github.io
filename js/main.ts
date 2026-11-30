/**
 * @module Main
 * @description The only runtime script: theme toggle (circular View Transition
 * reveal), a light that follows the pointer, the section rail's active tick, and
 * print. All content is rendered at build time by scripts/render.js.
 */
const root = document.documentElement;

function isDark(): boolean {
  const theme = root.dataset['theme'];
  return theme === 'dark' || (theme === undefined && matchMedia('(prefers-color-scheme: dark)').matches);
}

function applyTheme(next: 'light' | 'dark'): void {
  root.dataset['theme'] = next;
  try { localStorage.setItem('theme', next); } catch { /* storage unavailable */ }
}

document.getElementById('theme')?.addEventListener('click', (event) => {
  const next = isDark() ? 'light' : 'dark';
  const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void> } };
  if (!doc.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    applyTheme(next);
    return;
  }
  const { clientX: x, clientY: y } = event as MouseEvent;
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  doc.startViewTransition(() => applyTheme(next)).ready.then(() => {
    root.animate(
      { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
      { duration: 600, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)', pseudoElement: '::view-transition-new(root)' },
    );
  }).catch(() => { /* transition skipped */ });
});

document.getElementById('print')?.addEventListener('click', () => window.print());

// Pointer light: one rAF-throttled pair of custom properties on <html>.
let frame = 0;
document.addEventListener('pointermove', (event) => {
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    root.style.setProperty('--px', `${event.clientX}px`);
    root.style.setProperty('--py', `${event.clientY}px`);
  });
}, { passive: true });

// Rail: mark the tick of the last section whose top has passed 40% of the viewport height.
const ticks = Array.from(document.querySelectorAll<HTMLAnchorElement>('.rail a'));
const sections = ticks.map((tick) => document.querySelector<HTMLElement>(tick.getAttribute('href') ?? ''));
let railFrame = 0;
function updateRail(): void {
  railFrame = 0;
  const line = innerHeight * 0.4;
  let active = 0;
  sections.forEach((section, i) => { if (section && section.getBoundingClientRect().top <= line) active = i; });
  ticks.forEach((tick, i) => {
    tick.classList.toggle('on', i === active);
    if (i === active) tick.setAttribute('aria-current', 'location'); else tick.removeAttribute('aria-current');
  });
}
function scheduleRail(): void { if (!railFrame) railFrame = requestAnimationFrame(updateRail); }
addEventListener('scroll', scheduleRail, { passive: true });
addEventListener('resize', scheduleRail);
updateRail();
