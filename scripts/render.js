/**
 * render.js — profile-data.js + assets/style.css -> index.html, 404.html, sitemap.xml
 *
 * Build-time render: the page ships as finished HTML with inline CSS, so there is
 * no runtime rendering, no third-party request and nothing for crawlers to execute.
 * Run: node scripts/render.js   (also called by scripts/update-resume.js flow in CI)
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SITE = 'https://andreipaciurca.github.io';

function loadProfile() {
  const src = fs.readFileSync(path.join(ROOT, 'profile-data.js'), 'utf8');
  return JSON.parse(src.split('export const profileData = ')[1].replace(/;\s*$/, ''));
}

const esc = (v) => String(v ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const publicPath = (url) => String(url || '').replace(/^https?:\/\//i, '');

function renderIntro(p) {
  const [title, ...stack] = p.role.split(' · ');
  const when = p.availabilityMode === 'notice' ? 'available after 20 working days’ notice' : 'available immediately';
  const type = p.jobType.replace(/\s*\/\s*/g, ' or ').toLowerCase();
  return `<section class="hero" aria-labelledby="top">
  <div class="wrap intro">
    <div>
      <p class="prompt">${esc(p.topBar.commandMessage)}</p>
      <p class="status">Open to new roles. Based in ${esc(p.location)}. ${esc(type.charAt(0).toUpperCase() + type.slice(1))}, ${esc(when)}.</p>
      <h1 id="top">${esc(p.candidateName)}</h1>
      <p class="role">${esc(title)}</p>
      <p class="stack">${esc(stack.join(', '))}</p>
    </div>
    <figure class="photo"><img src="${esc(p.profilePictureUrl)}" width="200" height="200" alt="Portrait of ${esc(p.candidateName)}" decoding="async" fetchpriority="high"></figure>
    <p class="summary">${esc(p.summary)}</p>
    <ul class="links">
      <li><a href="${esc(p.contact.linkedinUrl)}" rel="noopener">${esc(publicPath(p.contact.linkedinUrl))}</a></li>
      <li><a href="${esc(p.contact.githubUrl)}" rel="noopener">${esc(publicPath(p.contact.githubUrl))}</a></li>
    </ul>
  </div>
</section>`;
}

function renderExperience(p) {
  const items = p.experiences.map((e, i) => `      <article class="role-item${i === 0 ? ' now' : ''}">
        <h3>${esc(e.title)} <span>at ${esc(e.company)}</span></h3>
        <p class="meta">${esc(e.period.replace(' - ', ' – '))}${e.location ? `, ${esc(e.location)}` : ''}</p>
        <ul>
${e.bullets.map((b) => `          <li>${esc(b)}</li>`).join('\n')}
        </ul>
      </article>`).join('\n');
  return `<section class="block" id="experience" aria-labelledby="h-exp">
  <div class="wrap split">
    <h2 id="h-exp">Experience</h2>
    <div class="timeline">
${items}
    </div>
  </div>
</section>`;
}

function renderSkills(p) {
  const rows = p.skillGroups.map((g) =>
    `    <dt>${esc(g.label)}</dt>\n    <dd>${g.items.map((i) => `<span>${esc(i.label)}</span>`).join('')}</dd>`).join('\n');
  return `<div class="col skills-col">
    <h3 id="h-skills">Skills</h3>
    <dl class="skills">
${rows}
    </dl>
  </div>`;
}

function renderEducation(p) {
  const entries = p.education.map((e) => {
    const sub = [e.details, e.extra].filter(Boolean).map((s) => `<span>${esc(s.replace(/ \| /g, ', '))}</span>`).join('');
    return `    <p class="entry"><strong>${esc(e.title)}</strong>${sub}</p>`;
  }).join('\n');
  return `<div class="col">
    <h3 id="h-edu">Education</h3>
${entries}
  </div>`;
}

const MONTHS = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
/** "Expires Oct 2025" -> "Expired Oct 2025" once that month has passed. */
function expiry(text, now) {
  const m = /^Expires\s+([A-Za-z]{3})\w*\s+(\d{4})$/.exec(text || '');
  if (!m) return text || '';
  const month = MONTHS.indexOf(m[1].toLowerCase());
  if (month < 0) return text;
  const end = new Date(Number(m[2]), month + 1, 1);
  return end <= now ? text.replace(/^Expires/, 'Expired') : text;
}

function renderCerts(p, now) {
  const entries = p.certifications.map((c) => {
    const sub = [c.issuer, c.issued, expiry(c.expires, now)].filter(Boolean).join(', ');
    return `    <p class="entry"><strong>${esc(c.title)}</strong><span>${esc(sub)}</span></p>`;
  }).join('\n');
  return `<div class="col">
    <h3 id="h-cert">Certifications</h3>
${entries}
  </div>`;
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
  const body = `<header class="nav"><div class="wrap navbar">
  <a class="brand" href="#top" aria-label="${esc(p.candidateName)}, top of page">${esc(p.profileInitials || 'AP')}</a>
  <nav aria-label="Sections"><a href="#experience">Experience</a><a href="#background">Background</a></nav>
  <div class="actions">
    <button type="button" id="theme" aria-label="Switch colour theme">Theme</button>
    <button type="button" id="print">Save as PDF</button>
    <a class="cta" href="${esc(p.contact.linkedinUrl)}" rel="noopener">Message on LinkedIn</a>
  </div>
</div></header>
<main>
${renderIntro(p)}
${renderExperience(p)}
<section class="block" id="background" aria-labelledby="h-bg">
  <div class="wrap">
    <h2 id="h-bg">Background</h2>
    <div class="cols">
${[renderSkills(p), `<div class="stack-col">${renderEducation(p)}${renderCerts(p, now)}</div>`].join('\n')}
    </div>
  </div>
</section>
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
  if (!/^assets\/[\w.-]+$/.test(p.profilePictureUrl)) throw new Error('profilePictureUrl must be a local assets/ file');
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
    fs.writeFileSync(path.join(ROOT, name), content);
    console.log(`wrote ${name} (${Buffer.byteLength(content)} bytes)`);
  }
}
