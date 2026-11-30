/**
 * update-resume.js — LinkedIn → Gemini → profile-data.js pipeline
 *
 * Reads data/linkedin.json (written by Apify in the GitHub Actions workflow),
 * strips unused fields, runs Gemini Flash summarization with quality gates,
 * and writes the result to profile-data.js and health.json.
 *
 * Fallback strategy: when Gemini output fails quality checks (raw dump detection),
 * curated hand-written content from FALLBACK_EXPERIENCES / FALLBACK_SUMMARY is
 * used instead. The site never publishes raw LinkedIn data.
 */

const fs = require('fs');
const { updatePortrait } = require('./portrait.js');
const { GoogleGenerativeAI } = require("@google/generative-ai");

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

// 'gemini-flash-latest' is a stable Google alias that always resolves to the
// newest Flash model (currently gemini-3-flash-preview). The SDK handles the
// alias directly — no model discovery call is needed.
const GEMINI_MODEL = 'gemini-flash-latest';
// Tried in order when the primary model keeps answering 429/503 (separate quota buckets).
const GEMINI_FALLBACK_MODELS = ['gemini-flash-lite-latest'];

// ---------------------------------------------------------------------------
// CURATED FALLBACK — used when Gemini output fails quality checks.
// Hand-crafted for maximum recruiter + tech appeal. Update this when the
// actual job changes, not via the pipeline.
// ---------------------------------------------------------------------------
const FALLBACK_SUMMARY =
  'Backend and data engineer building Kafka and Spark pipelines that move millions of banking events a day on AWS. ' +
  'Earlier work was embedded automotive C and C++. Now adding AI to production data platforms with Python, Databricks and Azure.';

// Words that make a summary read as boilerplate; a summary containing one is rejected.
const SUMMARY_BANNED = /\b(leverag\w*|robust|passionate|cutting[- ]edge|synerg\w*|spearhead\w*|architect and deliver|seamless\w*|holistic|game[- ]chang\w*|innovative|world-class)\b|solv\w* complex|complex business|enterprise (platform|system|solution)s?|cloud-native solutions/i;

// Facts the owner supplied that must survive every refresh, whatever LinkedIn or Gemini return.
const CURRENT_ROLE_EXTRA_BULLET = 'Delivered two projects integrating AI, working with Python, Databricks and Azure.';
// Added only when the LinkedIn feed has no certification from this issuer yet.
const PINNED_CERTIFICATIONS = [
  { match: /stackit/i, title: 'STACKIT certification', issuer: 'STACKIT', issued: '' }
];

const FALLBACK_EXPERIENCES = [
  {
    title: 'Senior Java Software Engineer',
    company: 'Deloitte',
    start: 'May 2024',
    bullets: [
      'Designed and maintained distributed data pipelines processing millions of events daily for a major Norwegian banking platform using Kafka, AWS Glue, and Spark — implementing financial business logic and optimising for production reliability.',
      'Built scalable Python data pipelines and reusable Terraform infrastructure for an enterprise automotive analytics platform in Germany.',
      'Contributed to system design decisions, production debugging, performance tuning, mentoring, and code reviews across cross-functional teams.'
    ]
  },
  {
    title: 'Java Software Engineer',
    company: 'Deloitte',
    start: 'Aug 2022',
    bullets: [
      'Built an NHS eCommerce platform from scratch using Java 17, Micronaut, and JUnit, delivering production microservices for UK public healthcare.',
      'Worked on the UK Home Office platform across platform support and new feature delivery using Scala, Java, Python, Groovy, and Bash in a multicultural Agile team.'
    ]
  },
  {
    title: 'Embedded C Junior Software Developer',
    company: 'Vitesco Technologies',
    start: 'Jul 2021',
    bullets: [
      'Developed embedded C software for automotive ECUs on single and multicore microcontrollers under ISO 26262 functional safety requirements and AUTOSAR architecture.',
      'Wrote unit tests using Tessy and PTU frameworks following MISRA C 2012 and ASPICE process standards.'
    ]
  },
  {
    title: 'C++ Intern Software Developer',
    company: 'Continental',
    start: 'Jul 2020',
    bullets: [
      'Built an end-to-end IoT project using Raspberry Pi Zero W and Python Flask, including a C/C++ HTTP server and a jQuery Chrome extension, as a solo Summer Practice project.',
      'Wrote unit tests with Google Test Framework and gained practical experience with Agile methodology and code review workflows.'
    ]
  }
];

// ---------------------------------------------------------------------------
// Curated skill groups with FA icons — preserved across pipeline runs.
// Labels match i18n-data.js keys so Romanian translation works locally.
// ---------------------------------------------------------------------------
const SKILL_GROUPS = [
  {
    id: 'backend', label: 'Backend Engineering',
    items: [
      { iconClass: 'fa-brands fa-java',    label: 'Java' },
      { iconClass: 'fa-brands fa-python',   label: 'Python' },
      { iconClass: 'fa-solid fa-brain',     label: 'AI Integration' },
      { iconClass: 'fa-solid fa-code',      label: 'Scala' },
      { iconClass: 'fa-solid fa-leaf',      label: 'Spring Boot' },
      { iconClass: 'fa-solid fa-microchip', label: 'Micronaut' },
      { iconClass: 'fa-solid fa-database',  label: 'SQL' },
    ]
  },
  {
    id: 'data', label: 'Data and Streaming',
    items: [
      { iconClass: 'fa-solid fa-shuffle',         label: 'Kafka' },
      { iconClass: 'fa-solid fa-bolt',            label: 'Spark' },
      { iconClass: 'fa-solid fa-cubes',           label: 'Databricks' },
      { iconClass: 'fa-solid fa-diagram-project', label: 'Data Pipelines' },
      { iconClass: 'fa-solid fa-network-wired',   label: 'Distributed Systems' },
    ]
  },
  {
    id: 'cloud', label: 'Cloud and Infrastructure',
    items: [
      { iconClass: 'fa-brands fa-aws',         label: 'AWS' },
      { iconClass: 'fa-brands fa-microsoft',   label: 'Azure' },
      { iconClass: 'fa-solid fa-layer-group',  label: 'Terraform' },
      { iconClass: 'fa-brands fa-docker',      label: 'Docker' },
      { iconClass: 'fa-solid fa-dharmachakra', label: 'Kubernetes' }
    ]
  },
  {
    id: 'delivery', label: 'Delivery and Engineering Process',
    items: [
      { iconClass: 'fa-solid fa-rotate',          label: 'CI/CD' },
      { iconClass: 'fa-brands fa-git-alt',        label: 'Git' },
      { iconClass: 'fa-solid fa-chalkboard-user', label: 'Mentoring' },
      { iconClass: 'fa-solid fa-shield-halved',   label: 'Production Reliability' }
    ]
  }
];

// ---------------------------------------------------------------------------
// Quality gate — rejects raw LinkedIn dump / Gemini hallucinations
// ---------------------------------------------------------------------------
function looksLikeRawDump(text) {
  if (!text || typeof text !== 'string') return true;
  if (text.includes('\n')) return true;
  if (text.length > 200) return true;
  const dumpPhrases = ['specialization', 'during this period', 'experience:\n', '- core backend'];
  return dumpPhrases.some(p => text.toLowerCase().includes(p));
}

function bulletsAreGood(bullets) {
  return Array.isArray(bullets) &&
    bullets.length >= 2 &&
    bullets.every(b => !looksLikeRawDump(b) && b.length > 20);
}

// ---------------------------------------------------------------------------
// Gemini helpers
// ---------------------------------------------------------------------------
// Gemini's free tier answers 429 (rate limit) and 503 (busy) under bursts: retry with backoff.
async function generateWithRetry(unused, prompt) {
  const waits = [3000, 10000, 25000];
  let lastError;
  for (const name of [GEMINI_MODEL, ...GEMINI_FALLBACK_MODELS]) {
    const model = genAI.getGenerativeModel({ model: name });
    for (let attempt = 0; ; attempt++) {
      try {
        return await model.generateContent(prompt);
      } catch (e) {
        lastError = e;
        const retryable = /\b(429|503)\b/.test(String(e && e.message));
        if (!retryable) throw e;
        if (attempt >= waits.length) { console.log(`Gemini ${name} exhausted; trying next model`); break; }
        console.log(`Gemini ${name} ${/\b429\b/.test(e.message) ? '429' : '503'}; retrying in ${waits[attempt] / 1000}s`);
        await new Promise((r) => setTimeout(r, waits[attempt]));
      }
    }
  }
  throw lastError;
}

async function processExperienceBullets(text) {
  if (!text || text.length < 50) return null;
  try {
    const model = genAI.getGenerativeModel({ model: GEMINI_MODEL });
    const prompt = `Generate 2-3 concise resume bullet points from this job description.
REQUIREMENTS:
- Output ONLY the bullet points, one per line, no leading dashes or numbers
- Each bullet starts with a strong action verb (Built, Engineered, Led, Delivered, etc.)
- Each bullet is under 130 characters and contains NO newlines
- Focus on tech stack, scale, and measurable impact
- NO preamble, NO intro, NO explanations

Job description:
${text.substring(0, 2000)}`;

    const result = await generateWithRetry(model, prompt);
    const bullets = result.response.text().trim()
      .split('\n')
      .map(l => l.replace(/^[-•*\d.)\s]+/, '').trim())
      .filter(l => l.length > 20 && l.length < 150);

    return bulletsAreGood(bullets) ? bullets : null;
  } catch (e) {
    console.error('Gemini bullet error:', e.message);
    return null;
  }
}

async function processSummary(text) {
  if (!text || text.length < 50) return null;
  try {
    const model = genAI.getGenerativeModel({ model: GEMINI_MODEL });
    const prompt = `Rewrite this LinkedIn about section as a 2-sentence professional summary.
REQUIREMENTS:
- Output ONLY the 2 sentences, no preamble or labels
- Sentence 1: core identity / what you build
- Sentence 2: tech stack and domain focus
- Plain, concrete verbs; name the actual systems and tools; include a number only if the text contains one
- Never use: leverage, robust, passionate, cutting-edge, seamless, innovative, architect and deliver, 'complex business problems', 'enterprise platforms/systems/solutions', 'cloud-native solutions'
- Name concrete systems, e.g. Kafka, Spark, banking event pipelines, Databricks, Azure
- Write in first person without starting "I am"; under 250 characters total, NO newlines

About:
${text.substring(0, 1500)}`;

    const result = await generateWithRetry(model, prompt);
    const content = result.response.text().trim().replace(/\n/g, ' ');
    return content.length > 40 && !looksLikeRawDump(content) && !SUMMARY_BANNED.test(content) ? content : null;
  } catch (e) {
    console.error('Gemini summary error:', e.message);
    return null;
  }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
// data/linkedin.json is a PUBLIC cache: it is rebuilt from explicitly selected fields only, so new
// Apify fields (emails, phones, contact info, nested objects) never reach the repository.
const pickDate = (d) => (d && typeof d.text === 'string' ? { text: d.text } : null);
function publicLinkedinCache(raw) {
  return {
    about: typeof raw.about === 'string' ? raw.about : '',
    location: raw.location && typeof raw.location.linkedinText === 'string' ? { linkedinText: raw.location.linkedinText } : null,
    experience: (Array.isArray(raw.experience) ? raw.experience : [])
      .filter((e) => e && e.position && e.companyName && pickDate(e.startDate))
      .map((e) => ({
        position: String(e.position),
        companyName: String(e.companyName),
        startDate: pickDate(e.startDate),
        endDate: pickDate(e.endDate),
        location: typeof e.location === 'string' ? e.location : '',
        description: typeof e.description === 'string' ? e.description : '',
      })),
    certifications: (Array.isArray(raw.certifications) ? raw.certifications : [])
      .filter((c) => c && c.title)
      .map((c) => ({
        title: String(c.title),
        issuedBy: typeof c.issuedBy === 'string' ? c.issuedBy : '',
        issuedAt: typeof c.issuedAt === 'string' ? c.issuedAt : '',
      })),
  };
}

// The profile photo URL is signed and short-lived: it is used once to build the portrait and never stored.
function pickPhotoUrl(raw) {
  const candidates = [raw.photo, raw.profilePicture, raw.pictureUrl, raw.profilePictureUrl];
  for (const c of candidates) {
    const url = typeof c === 'string' ? c : c && (c.url || c.large || c.original);
    if (typeof url === 'string' && /^https:/.test(url)) return url;
  }
  return null;
}

// "Issued Oct 2022 · Expired Oct 2025" -> { issued, expires }
function splitIssued(text) {
  const [issued, expires] = String(text || '').split(/\s*[·|]\s*/);
  return { issued: issued || '', expires: expires || '' };
}
// Personal data that must never be published, in any generated file.
const PRIVATE_PROFILE_KEYS = ['email', 'emails', 'phone', 'phones', 'birthDateIso', 'driversLicense'];

function buildCertifications(fromLinkedin, previous) {
  const mapped = (fromLinkedin || []).map((c) => {
    const { issued, expires } = splitIssued(c.issuedAt);
    const entry = { title: c.title, issuer: c.issuedBy, issued, iconClass: 'fa-solid fa-certificate' };
    if (expires) entry.expires = expires.replace(/^Expired/, 'Expires');
    return entry;
  });
  const base = mapped.length ? mapped : (previous || []);
  for (const pin of PINNED_CERTIFICATIONS) {
    if (!base.some((c) => pin.match.test(`${c.title} ${c.issuer}`))) {
      base.unshift({ title: pin.title, issuer: pin.issuer, issued: pin.issued, iconClass: 'fa-solid fa-certificate' });
    }
  }
  return base;
}

async function run() {
  const allProfiles = JSON.parse(fs.readFileSync('data/linkedin.json', 'utf8'));
  const raw = Array.isArray(allProfiles) ? allProfiles[0] : null;

  // Strip unwanted fields before any processing or writing.
  const linkedinData = raw ? publicLinkedinCache(raw) : null;
  const photoUrl = raw ? pickPhotoUrl(raw) : null;

  // apify: true only when a fresh LinkedIn fetch actually returned data this run.
  // gemini: updated below — true only when at least one AI call produced usable output.
  const healthStatus = {
    status: 'ok',
    timestamp: new Date().toISOString(),
    gemini: false,
    // True only when the workflow validated a fresh Apify response this run.
    apify: process.env.APIFY_FETCH_OK === '1' && !!linkedinData
  };

  if (!linkedinData) {
    console.log('No LinkedIn data — skipping profile update, writing health.');
    fs.writeFileSync('health.json', JSON.stringify(healthStatus, null, 2));
    return;
  }

  const currentProfileFile = fs.readFileSync('profile-data.js', 'utf8');
  const match = currentProfileFile.match(/export const profileData = ({[\s\S]*});/);
  const currentProfile = JSON.parse(match[1]);

  const cleanLocation = (loc) => {
    if (!loc || typeof loc !== 'string') return 'Iaşi, Romania';
    return loc.toLowerCase().includes('helped me') ? 'Iaşi, Romania' : loc;
  };

  console.log(`Using model: ${GEMINI_MODEL}`);

  // Summary — AI first, fallback to curated
  const aiSummary = await processSummary(linkedinData.about);
  const summary = aiSummary || FALLBACK_SUMMARY;
  console.log(aiSummary ? 'Summary: AI' : 'Summary: fallback');

  // Experiences — AI bullets first, fallback per-entry to curated
  let geminiUsed = !!aiSummary;
  const experiences = [];
  for (const [i, exp] of (linkedinData.experience || []).entries()) {
    {
      const aiBullets = await processExperienceBullets(exp.description);
      // Match curated bullets by employer + exact start date (never by title or array position).
      const norm = (v) => String(v || '').trim().toLowerCase();
      const fallback = FALLBACK_EXPERIENCES.find(
        (f) => norm(f.company) === norm(exp.companyName) && norm(f.start) === norm(exp.startDate && exp.startDate.text)
      );
      const startText = exp.startDate && exp.startDate.text;
      const previous = (currentProfile.experiences || []).find(
        (o) => norm(o.company) === norm(exp.companyName) && String(o.period || '').startsWith(startText || '\0')
      );
      const lastGood = previous && previous.bullets && previous.bullets.length && bulletsAreGood(previous.bullets)
        ? previous.bullets : null;
      const bullets = (aiBullets && bulletsAreGood(aiBullets))
        ? aiBullets
        : (fallback ? fallback.bullets.slice() : (lastGood ? lastGood.slice() : []));
      if (aiBullets) geminiUsed = true;
      console.log(`Exp[${i}] ${exp.companyName}: ${aiBullets ? 'AI' : 'fallback'}`);
      const isCurrent = !(exp.endDate && exp.endDate.text) || /present/i.test(exp.endDate.text);
      if (isCurrent && !bullets.includes(CURRENT_ROLE_EXTRA_BULLET)) bullets.push(CURRENT_ROLE_EXTRA_BULLET);
      experiences.push({
        title: exp.position,
        company: exp.companyName,
        period: `${exp.startDate.text} - ${exp.endDate?.text || 'Present'}`,
        location: cleanLocation(exp.location),
        bullets
      });
    }
  }

  // Reflect whether Gemini actually produced usable output this run.
  healthStatus.gemini = geminiUsed;

  const updatedProfile = {
    ...currentProfile,
    summary,
    experiences,
    // Prefer live LinkedIn location; fall back to whatever was last stored, then
    // the hardcoded default only as a last resort.
    location: cleanLocation(linkedinData.location?.linkedinText || currentProfile.location || 'Iaşi, Romania'),
    skillGroups: SKILL_GROUPS,
    certifications: buildCertifications(linkedinData.certifications, currentProfile.certifications)
  };

  for (const key of PRIVATE_PROFILE_KEYS) {
    delete updatedProfile[key];
    if (updatedProfile.contact) delete updatedProfile.contact[key];
  }
  const serialised = JSON.stringify(updatedProfile) + JSON.stringify(linkedinData);
  if (/@[A-Za-z0-9-]+\.[A-Za-z]{2,}|\+\s?\d[\d\s().-]{7,}\d|\b0[27]\d{2}[\s.-]?\d{3}[\s.-]?\d{3}\b/.test(serialised)) {
    console.error('Refusing to write: output contains an email address or phone number.');
    process.exit(1);
  }

  fs.writeFileSync('profile-data.js', `export const profileData = ${JSON.stringify(updatedProfile, null, 2)};`);
  // Write back the public cache (explicitly selected fields only).
  fs.writeFileSync('data/linkedin.json', JSON.stringify([linkedinData], null, 2));
  // Portrait: rebuilt from the current LinkedIn photo; the existing file stays if anything fails.
  try {
    const changed = await updatePortrait(photoUrl);
    console.log(photoUrl ? (changed ? 'Portrait: updated from LinkedIn photo' : 'Portrait: unchanged') : 'Portrait: no photo in feed');
  } catch (e) {
    console.error(`Portrait not updated: ${e.message}`);
  }
  fs.writeFileSync('health.json', JSON.stringify(healthStatus, null, 2));
  console.log(`Pipeline sync complete. gemini=${healthStatus.gemini} apify=${healthStatus.apify}`);
}

run();
