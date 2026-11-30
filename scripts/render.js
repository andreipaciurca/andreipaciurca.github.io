/**
 * render.js — profile-data.js + health.json + assets/style.css -> index.html, 404.html,
 * health/index.html, sitemap.xml
 *
 * Build-time render: the page ships as finished HTML with inline CSS, so there is
 * no runtime rendering, no third-party request and nothing for crawlers to execute.
 * Run: node scripts/render.js   (also called by the update workflow)
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SITE = 'https://andreipaciurca.github.io';
const PORTRAIT = 'assets/portrait.webp';

function loadProfile() {
  const src = fs.readFileSync(path.join(ROOT, 'profile-data.js'), 'utf8');
  return JSON.parse(src.split('export const profileData = ')[1].replace(/;\s*$/, ''));
}

const esc = (v) => String(v ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const publicPath = (url) => String(url || '').replace(/^https?:\/\//i, '');
const startYear = (period) => (/\b(19|20)\d{2}\b/.exec(period || '') || [''])[0];

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** "Expires Oct 2025" -> "Expired Oct 2025" once that month has passed (relative to `now`). */
function expiry(text, now) {
  const m = /^Expires\s+([A-Za-z]{3})\w*\s+(\d{4})$/.exec(text || '');
  if (!m) return text || '';
  const month = MONTHS.indexOf(m[1].toLowerCase());
  if (month < 0) return text;
  const end = new Date(Number(m[2]), month + 1, 1);
  return end <= now ? text.replace(/^Expires/, 'Expired') : text;
}

function nameSpans(name) {
  const parts = String(name).trim().split(/\s+/);
  const family = parts.pop();
  return parts.length ? `<span class="given">${esc(parts.join(' '))}</span> <span class="fam">${esc(family)}</span>` : esc(family);
}

// Emphasise only measurable results, deterministically (after escaping): percentages, "millions", "two projects".
function emphasise(text) {
  return esc(text).replace(/(\b\d+(?:[.,]\d+)?\s?%|\bmillions?\b|\b(?:two|three|four|five)\s+projects\b)/gi, '<strong>$1</strong>');
}

function renderHero(p) {
  const [title, ...stack] = p.role.split(' · ');
  const when = p.availabilityMode === 'notice' ? 'available after 20 working days’ notice' : 'available immediately';
  const type = p.jobType.replace(/\s*\/\s*/g, ' or ').toLowerCase();
  return `<section class="hero" id="top" aria-labelledby="name">
  <figure class="portrait"><img src="${PORTRAIT}" width="640" height="640" alt="Portrait of ${esc(p.candidateName)}" decoding="async" fetchpriority="low"></figure>
  <div class="wrap">
    <p class="prompt">$ whoami</p>
    <p class="status">Open to new roles. Based in ${esc(p.location)}. ${esc(type.charAt(0).toUpperCase() + type.slice(1))}, ${esc(when)}.</p>
    <h1 id="name">${nameSpans(p.candidateName)}</h1>
    <p class="role">${esc(title)}</p>
    <p class="stack">${esc(stack.join(', '))}</p>
    <p class="summary">${esc(p.summary)}</p>
    <ul class="links">
      <li><a href="${esc(p.contact.linkedinUrl)}" rel="noopener">${esc(publicPath(p.contact.linkedinUrl))}</a></li>
      <li><a href="${esc(p.contact.githubUrl)}" rel="noopener">${esc(publicPath(p.contact.githubUrl))}</a></li>
    </ul>
  </div>
</section>`;
}

function renderExperience(p) {
  const items = p.experiences.map((e, i) => `      <li class="node${i === 0 ? ' now' : ''}">
        <span class="year" aria-hidden="true">${esc(startYear(e.period))}</span>
        <article class="role-item">
          <div class="rh">
            <h3>${esc(e.title)} <span>at ${esc(e.company)}</span></h3>
            <p class="meta">${esc(e.period.replace(' - ', ' – '))}${e.location ? `<br>${esc(e.location)}` : ''}</p>
          </div>
          <ul>
${e.bullets.map((b) => `            <li>${emphasise(b)}</li>`).join('\n')}
          </ul>
        </article>
      </li>`).join('\n');
  return `<section class="stage" id="experience" aria-labelledby="h-exp">
  <div class="wrap">
    <h2 id="h-exp">Experience</h2>
    <ol class="flow">
${items}
    </ol>
  </div>
</section>`;
}

function renderSkills(p) {
  const rows = p.skillGroups.map((g) => `      <div class="lane">
        <dt>${esc(g.label)}</dt>
        <dd>${g.items.map((i, n) => `<span${n < 3 ? ' class="core"' : ''}>${esc(i.label)}</span>`).join('')}</dd>
      </div>`).join('\n');
  return `<section class="stage" id="skills" aria-labelledby="h-skills">
  <div class="wrap">
    <h2 id="h-skills">Skills</h2>
    <dl class="lanes skills">
${rows}
    </dl>
  </div>
</section>`;
}

function renderBackground(p, now) {
  const edu = p.education.map((e) => {
    const sub = [e.details, e.extra].filter(Boolean).map((s) => `<span>${esc(s.replace(/ \| /g, ', '))}</span>`).join('');
    return `        <p class="entry"><strong>${esc(e.title)}</strong>${sub}</p>`;
  }).join('\n');
  const certs = p.certifications.map((c) => {
    const sub = [c.issuer, c.issued, expiry(c.expires, now)].filter(Boolean).join(', ');
    return `        <p class="entry"><strong>${esc(c.title)}</strong><span>${esc(sub)}</span></p>`;
  }).join('\n');
  return `<section class="stage" id="background" aria-labelledby="h-bg">
  <div class="wrap">
    <h2 id="h-bg">Background</h2>
    <div class="pair">
      <div>
        <h3 id="h-edu">Education</h3>
${edu}
      </div>
      <div>
        <h3 id="h-cert">Certifications</h3>
${certs}
      </div>
    </div>
  </div>
</section>`;
}

function renderContact(p) {
  const current = p.experiences.find((e) => /present/i.test(e.period)) || p.experiences[0];
  const now = current ? `Currently: ${esc(current.title)} at ${esc(current.company)}, ${esc(p.location.split(',')[0])}.` : '';
  return `<section class="stage end" id="contact" aria-labelledby="h-contact">
  <div class="wrap">
    <h2 id="h-contact">Contact</h2>
    <a class="mega" href="${esc(p.contact.linkedinUrl)}" rel="noopener">Let’s talk on LinkedIn</a>
    <p class="now-line">${now}</p>
    <ul class="side">
      <li><a href="${esc(p.contact.githubUrl)}" rel="noopener">GitHub</a></li>
      <li><button type="button" id="print">Save résumé as PDF</button></li>
    </ul>
  </div>
</section>`;
}

const THEME_BOOT = `try{var t=localStorage.getItem('theme');if(t)document.documentElement.dataset.theme=t}catch(e){}`;

function shell({ title, description, css, body, extraHead = '', script = '' }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta name="referrer" content="strict-origin-when-cross-origin">
<meta name="color-scheme" content="light dark">
<link rel="canonical" href="${SITE}/">
<link rel="icon" href="assets/favicon.png" type="image/png">
${extraHead}<script>${THEME_BOOT}</script>
<style>
${css}</style>
${script}</head>
<body>
${body}
</body>
</html>
`;
}

function buildIndex(p, css, now) {
  const description = `${p.role.split(' · ')[0]} — ${p.summary.split('. ')[0]}.`.slice(0, 200);
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'Person',
    name: p.candidateName,
    jobTitle: p.role.split(' · ')[0],
    url: SITE,
    sameAs: [p.contact.githubUrl, p.contact.linkedinUrl],
    description: p.summary,
    address: { '@type': 'PostalAddress', addressLocality: p.location.split(',')[0], addressCountry: 'RO' },
  };
  const title = `${p.candidateName} | ${p.role.split(' · ')[0]}`;
  const head = `<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${SITE}/">
<meta property="og:type" content="profile">
<meta property="og:image" content="${SITE}/assets/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${SITE}/assets/og.png">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
`;
  const rail = [['top', 'Start'], ['experience', 'Experience'], ['skills', 'Skills'], ['background', 'Background'], ['contact', 'Contact']]
    .map(([id, label], i) => `<a href="#${id}"${i === 0 ? ' class="on"' : ''}><b></b><span>${label}</span></a>`).join('');
  const body = `<div class="atmos" aria-hidden="true"><i></i><i></i><i></i><u></u></div>
<div class="veil top" aria-hidden="true"></div><div class="veil bottom" aria-hidden="true"></div>
<nav class="rail" aria-label="Page sections">${rail}</nav>
<button type="button" id="theme" class="orb" aria-label="Switch colour theme"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/></svg></button>
<main>
${[renderHero(p), renderExperience(p), renderSkills(p), renderBackground(p, now), renderContact(p)].join('\n')}
</main>
<footer><div class="wrap"><span>${esc(p.candidateName)}</span><span>Built from LinkedIn data, refreshed monthly</span></div></footer>`;
  return shell({
    title, description, css, body, extraHead: head,
    script: '<script type="module" src="js/main.js"></script>\n',
  });
}

function build404(css) {
  const body = `<main class="lost wrap">
<h1>Page not found</h1>
<p>That address does not exist on this site.</p>
<p><a href="/">Go to the resume</a></p>
</main>`;
  return shell({ title: 'Page not found | Andrei-Alexandru Paciurcă', description: 'Page not found.', css, body });
}

function buildHealth(css, health) {
  const rows = [
    ['Status', health.status],
    ['Last sync', health.timestamp],
    ['AI summary', health.gemini ? 'generated' : 'curated fallback'],
    ['LinkedIn data', health.apify ? 'fetched this run' : 'cached'],
  ].map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('');
  const body = `<main class="lost wrap">
<h1>Pipeline health</h1>
<dl>${rows}</dl>
<p><a href="/">Back to the resume</a></p>
</main>`;
  return shell({ title: 'Pipeline health | Andrei-Alexandru Paciurcă', description: 'Data pipeline status.', css, body });
}

function buildSitemap() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${SITE}/</loc>
  </url>
</urlset>
`;
}

function assertUrl(url, host) {
  const u = new URL(url);
  if (u.protocol !== 'https:' || !(u.hostname === host || u.hostname.endsWith('.' + host))) {
    throw new Error(`Refusing to render URL outside ${host}: ${url}`);
  }
}

function renderAll({ writeSitemap = false } = {}) {
  const p = loadProfile();
  assertUrl(p.contact.linkedinUrl, 'linkedin.com');
  assertUrl(p.contact.githubUrl, 'github.com');
  const health = JSON.parse(fs.readFileSync(path.join(ROOT, 'health.json'), 'utf8'));
  // Reference date for time-dependent labels: the last pipeline run, so renders are reproducible.
  const now = new Date(health.timestamp);
  const css = fs.readFileSync(path.join(ROOT, 'assets/style.css'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\n{2,}/g, '\n');
  const out = {
    'index.html': buildIndex(p, css, now),
    '404.html': build404(css),
    'health/index.html': buildHealth(css, health),
  };
  if (writeSitemap) out['sitemap.xml'] = buildSitemap();
  return out;
}

module.exports = { renderAll };

if (require.main === module) {
  const files = renderAll({ writeSitemap: true });
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(ROOT, name)), { recursive: true });
    fs.writeFileSync(path.join(ROOT, name), content);
    console.log(`wrote ${name} (${Buffer.byteLength(content)} bytes)`);
  }
}
