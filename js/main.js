"use strict";
/**
 * @module Main
 * @description The only runtime script: theme toggle and print. All content is
 * rendered at build time by scripts/render.js.
 */
const root = document.documentElement;
document.getElementById('theme')?.addEventListener('click', () => {
    const dark = root.dataset['theme'] === 'dark'
        || (root.dataset['theme'] === undefined && matchMedia('(prefers-color-scheme: dark)').matches);
    const next = dark ? 'light' : 'dark';
    root.dataset['theme'] = next;
    try {
        localStorage.setItem('theme', next);
    }
    catch { /* storage unavailable */ }
});
document.getElementById('print')?.addEventListener('click', () => window.print());
