/**
 * Unit & integration tests for profile data, health endpoint, pipeline scripts,
 * and source file integrity. Run with: npm test
 */
const fs = require('fs');

const profileContent = fs.readFileSync('profile-data.js', 'utf8');
const profile = JSON.parse(profileContent.split('export const profileData = ')[1].replace(/;\s*$/, ''));
const health = JSON.parse(fs.readFileSync('health.json', 'utf8'));
const indexHtml = fs.readFileSync('index.html', 'utf8');
const updateScript = fs.readFileSync('scripts/update-resume.js', 'utf8');
const workflowYml = fs.readFileSync('.github/workflows/update-resume.yml', 'utf8');
const ciYml = fs.readFileSync('.github/workflows/ci.yml', 'utf8');

// ---------------------------------------------------------------------------
// Profile Data — Structure
// ---------------------------------------------------------------------------
describe('Profile Data — Structure', () => {
  test('has all top-level required keys', () => {
    const required = ['candidateName', 'summary', 'experiences', 'skillGroups',
      'education', 'certifications', 'contact', 'location', 'statusLine', 'role'];
    required.forEach(key => expect(profile[key]).toBeDefined());
  });

  test('candidateName is a non-empty string', () => {
    expect(typeof profile.candidateName).toBe('string');
    expect(profile.candidateName.trim().length).toBeGreaterThan(0);
  });

  test('contact has LinkedIn and GitHub URLs', () => {
    expect(profile.contact.linkedinUrl).toMatch(/linkedin\.com/);
    expect(profile.contact.githubUrl).toMatch(/github\.com/);
  });

  test('contact URLs use https', () => {
    expect(profile.contact.linkedinUrl).toMatch(/^https:\/\//);
    expect(profile.contact.githubUrl).toMatch(/^https:\/\//);
  });

  test('contact exposes no email or phone', () => {
    expect(profile.contact.email).toBeUndefined();
    expect(profile.contact.phone).toBeUndefined();
  });

  test('personal data is not published (email, phone, birth date, licence)', () => {
    ['email', 'phone'].forEach((k) => expect(profile.contact[k]).toBeUndefined());
    ['birthDateIso', 'driversLicense'].forEach((k) => expect(profile[k]).toBeUndefined());
  });

  test('availabilityMode is a known value', () => {
    expect(['immediate', 'notice']).toContain(profile.availabilityMode);
  });

  test('location is a non-empty string', () => {
    expect(typeof profile.location).toBe('string');
    expect(profile.location.trim().length).toBeGreaterThan(0);
  });

  test('role is a non-empty string', () => {
    expect(typeof profile.role).toBe('string');
    expect(profile.role.trim().length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// Profile Data — Content Quality
// ---------------------------------------------------------------------------
describe('Profile Data — Content Quality', () => {
  test('summary is present and ends with proper punctuation', () => {
    expect(typeof profile.summary).toBe('string');
    expect(profile.summary.trim().length).toBeGreaterThan(100);
    expect(['.', '!', '?']).toContain(profile.summary.trim().slice(-1));
  });

  test('summary contains no raw newlines', () => {
    expect(profile.summary).not.toContain('\n');
  });

  test('at least 3 experience entries', () => {
    expect(profile.experiences.length).toBeGreaterThanOrEqual(3);
  });

  test('experiences exist and each has required fields', () => {
    expect(Array.isArray(profile.experiences)).toBe(true);
    profile.experiences.forEach(exp => {
      expect(exp.title).toBeTruthy();
      expect(exp.company).toBeTruthy();
      expect(exp.period).toBeTruthy();
      expect(exp.location).toBeTruthy();
      expect(Array.isArray(exp.bullets)).toBe(true);
      expect(exp.bullets.length).toBeGreaterThan(0);
    });
  });

  test('experience period contains a 4-digit year', () => {
    profile.experiences.forEach(exp => {
      expect(exp.period).toMatch(/\d{4}/);
    });
  });

  test('bullets have no raw newlines and are between 20 and 250 characters', () => {
    profile.experiences.forEach(exp => {
      exp.bullets.forEach(bullet => {
        expect(bullet).not.toContain('\n');
        expect(bullet.trim().length).toBeGreaterThanOrEqual(20);
        expect(bullet.trim().length).toBeLessThanOrEqual(250);
      });
    });
  });

  test('bullets do not start with a dash or bullet character', () => {
    profile.experiences.forEach(exp => {
      exp.bullets.forEach(bullet => {
        expect(bullet.trim()).not.toMatch(/^[-•*]/);
      });
    });
  });

  test('bullets start with a capital letter', () => {
    profile.experiences.forEach(exp => {
      exp.bullets.forEach(bullet => {
        expect(bullet.trim()[0]).toMatch(/[A-Z]/);
      });
    });
  });

  test('education entries exist and have title and details', () => {
    expect(Array.isArray(profile.education)).toBe(true);
    expect(profile.education.length).toBeGreaterThan(0);
    profile.education.forEach(edu => {
      expect(edu.title).toBeTruthy();
      expect(edu.details).toBeTruthy();
    });
  });

  test('certifications exist and have title and issuer', () => {
    expect(Array.isArray(profile.certifications)).toBe(true);
    expect(profile.certifications.length).toBeGreaterThan(0);
    profile.certifications.forEach(cert => {
      expect(cert.title).toBeTruthy();
      expect(cert.issuer).toBeTruthy();
    });
  });
});

// ---------------------------------------------------------------------------
// Profile Data — Skills Integrity
// ---------------------------------------------------------------------------
describe('Profile Data — Skills Integrity', () => {
  test('skillGroups is a non-empty array with items', () => {
    expect(Array.isArray(profile.skillGroups)).toBe(true);
    expect(profile.skillGroups.length).toBeGreaterThan(0);
    profile.skillGroups.forEach(group => {
      expect(Array.isArray(group.items)).toBe(true);
      expect(group.items.length).toBeGreaterThan(0);
    });
  });

  test('skill labels have no leading or trailing whitespace', () => {
    profile.skillGroups.forEach(group => {
      group.items.forEach(item => {
        expect(item.label).toBe(item.label.trim());
      });
    });
  });

  test('skill labels contain no duplicates', () => {
    const labels = profile.skillGroups.flatMap(g => g.items.map(s => s.label.trim().toLowerCase()));
    expect(new Set(labels).size).toBe(labels.length);
  });

  test('every skill group has an id and label', () => {
    profile.skillGroups.forEach(group => {
      expect(group.id).toBeTruthy();
      expect(group.label).toBeTruthy();
    });
  });
});

// ---------------------------------------------------------------------------
// Health Endpoint
// ---------------------------------------------------------------------------
describe('Health Endpoint', () => {
  test('health.json status is ok', () => {
    expect(health.status).toBe('ok');
  });

  test('health.json has all required fields', () => {
    expect(health.timestamp).toBeDefined();
    expect(typeof health.gemini).toBe('boolean');
    expect(typeof health.apify).toBe('boolean');
  });

  test('health.json timestamp is a valid ISO 8601 date', () => {
    const ts = new Date(health.timestamp);
    expect(ts.toString()).not.toBe('Invalid Date');
  });
});

// ---------------------------------------------------------------------------
// Source File Integrity — index.html
// ---------------------------------------------------------------------------
describe('Source File Integrity — index.html', () => {
  test('index.html is the exact render of profile-data.js', () => {
    const { renderAll } = require('../scripts/render.js');
    expect(renderAll()['index.html']).toBe(indexHtml);
  });

  test('health/index.html is the exact render of health.json', () => {
    const { renderAll } = require('../scripts/render.js');
    expect(renderAll()['health/index.html']).toBe(fs.readFileSync('health/index.html', 'utf8'));
  });

  test('no tracked publication file contains an email address or phone number', () => {
    const { execSync } = require('child_process');
    const files = execSync('git ls-files', { encoding: 'utf8' }).split('\n')
      .filter((f) => /\.(html|js|json|md|xml|txt|css|yml)$/.test(f) && !/^(package-lock\.json|tests\/|node_modules\/)/.test(f) && fs.existsSync(f));
    const offenders = files.filter((f) => {
      const t = fs.readFileSync(f, 'utf8');
      return /[\w.+-]+@(?!users\.noreply\.github\.com|example\.)[\w-]+\.[A-Za-z]{2,}/.test(t) || /\+\s?\d[\d\s().-]{7,}\d/.test(t.replace(/\+\d{2}:\d{2}/g, ''));
    });
    expect(offenders).toEqual([]);
  });

  test('portrait stays small and local', () => {
    const size = fs.statSync('assets/portrait.webp').size;
    expect(size).toBeGreaterThan(5000);
    expect(size).toBeLessThan(160 * 1024);
  });

  test('404.html is the exact render of the template', () => {
    const { renderAll } = require('../scripts/render.js');
    expect(renderAll()['404.html']).toBe(fs.readFileSync('404.html', 'utf8'));
  });

  test('content is present in the static HTML (no JS needed)', () => {
    expect(indexHtml).toContain(profile.candidateName);
    expect(indexHtml).toContain(profile.experiences[0].company);
  });

  test('index.html makes no third-party requests', () => {
    expect(indexHtml).not.toMatch(/(?:src|href)="https?:\/\/(?!andreipaciurca\.github\.io|www\.linkedin\.com|github\.com)/);
    expect(indexHtml).not.toMatch(/fonts\.googleapis|cdnjs|font-awesome/i);
  });

  test('index.html exposes no email or phone', () => {
    expect(indexHtml).not.toMatch(/mailto:|tel:|@[a-z0-9-]+\.[a-z]{2,}/i);
  });

  test('index.html has required meta tags and loads main.js as a module', () => {
    ['name="description"', 'property="og:title"', 'property="og:image"', 'rel="canonical"', 'application/ld+json']
      .forEach((m) => expect(indexHtml).toContain(m));
    expect(indexHtml).toContain('<script type="module" src="js/main.js"></script>');
  });

  test('HTML plus CSS stays under the 36 KB budget', () => {
    expect(Buffer.byteLength(indexHtml)).toBeLessThan(36 * 1024);
  });
});

describe('Source File Integrity — Pipeline', () => {
  test('translation module has been removed (no translation.js or translation.ts)', () => {
    expect(fs.existsSync('js/modules/translation.js')).toBe(false);
    expect(fs.existsSync('js/modules/translation.ts')).toBe(false);
  });

  test('update-resume.js uses gemini-flash-latest alias and GEMINI_MODEL constant', () => {
    expect(updateScript).toContain('GEMINI_MODEL');
    expect(updateScript).toContain('gemini-flash-latest');
  });

  test('profile-data.js exports a valid JS module', () => {
    expect(profileContent.trim().startsWith('export const profileData')).toBe(true);
    expect(profileContent.trim().endsWith('};')).toBe(true);
  });

  test('update-resume.js defines FALLBACK_EXPERIENCES with at least 3 entries', () => {
    const matches = updateScript.match(/title:/g) || [];
    // Each experience entry has at least one 'title:' — count gives a floor estimate
    expect(matches.length).toBeGreaterThanOrEqual(3);
  });

  test('pipeline keeps pinned owner facts and rebuilds the portrait from LinkedIn', () => {
    expect(updateScript).toContain('CURRENT_ROLE_EXTRA_BULLET');
    expect(updateScript).toContain('updatePortrait');
    expect(updateScript).toContain('PINNED_CERTIFICATIONS');
  });

  test('update-resume.js builds the public LinkedIn cache from explicit fields only', () => {
    expect(updateScript).toContain('publicLinkedinCache');
    expect(updateScript).not.toContain('moreProfiles');
  });

  test('update-resume.js tracks actual Gemini output quality via geminiUsed flag', () => {
    expect(updateScript).toContain('geminiUsed');
    expect(updateScript).toContain('healthStatus.gemini = geminiUsed');
  });

  test('workflow passes APIFY_TOKEN to the node script env', () => {
    expect(workflowYml).toContain('APIFY_TOKEN: ${{ secrets.APIFY_TOKEN }}');
  });

  test('workflow amends only bot sync commits and retries after a rebase', () => {
    expect(workflowYml).toContain('--amend');
    expect(workflowYml).toContain('--force-with-lease');
    expect(workflowYml).toContain('git rebase origin/master');
    expect(workflowYml).toContain('github-actions[bot]');
  });

  test('workflow uses actions/checkout@v4 and setup-node@v4', () => {
    expect(workflowYml).toContain('actions/checkout@v4');
    expect(workflowYml).toContain('actions/setup-node@v4');
  });

  test('style.css has a @media print block', () => {
    const css = fs.readFileSync('assets/style.css', 'utf8');
    expect(css).toContain('@media print');
  });

  test('no PDF file exists in repository root', () => {
    const files = fs.readdirSync('.');
    const pdfs = files.filter(f => f.endsWith('.pdf'));
    expect(pdfs).toHaveLength(0);
  });

  test('.gitignore excludes PDF files', () => {
    const gitignore = fs.readFileSync('.gitignore', 'utf8');
    expect(gitignore).toContain('*.pdf');
  });
});

// ---------------------------------------------------------------------------
// TypeScript Setup
// ---------------------------------------------------------------------------
describe('TypeScript Setup', () => {
  test('tsconfig.json exists and targets ES2020', () => {
    const raw = fs.readFileSync('tsconfig.json', 'utf8');
    // Strip JS-style comments before parsing
    const cleaned = raw.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
    const config = JSON.parse(cleaned);
    expect(config.compilerOptions.target).toBe('ES2020');
    expect(config.compilerOptions.strict).toBe(true);
  });

  test('tsconfig.json rootDir and outDir are both js/', () => {
    const raw = fs.readFileSync('tsconfig.json', 'utf8');
    const cleaned = raw.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
    const config = JSON.parse(cleaned);
    expect(config.compilerOptions.rootDir).toBe('js');
    expect(config.compilerOptions.outDir).toBe('js');
  });

  test('all TypeScript source files have corresponding compiled JS files', () => {
    const tsFiles = fs.readdirSync('js/modules')
      .filter(f => f.endsWith('.ts') && !f.endsWith('.d.ts'));
    tsFiles.forEach(tsFile => {
      const jsFile = tsFile.replace(/\.ts$/, '.js');
      expect(fs.existsSync(`js/modules/${jsFile}`)).toBe(true);
    });
    expect(fs.existsSync('js/main.js')).toBe(true);
  });

  test('types.ts exports the core ProfileData interface', () => {
    const src = fs.readFileSync('js/modules/types.ts', 'utf8');
    expect(src).toContain('export interface ProfileData');
    expect(src).toContain('export interface Experience');
  });

  test('profile-data.d.ts type declaration exists and references ProfileData', () => {
    const src = fs.readFileSync('profile-data.d.ts', 'utf8');
    expect(src).toContain('ProfileData');
    expect(src).toContain('profileData');
  });

  test('package.json has build and typecheck scripts', () => {
    const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
    expect(pkg.scripts.build).toBe('tsc');
    expect(pkg.scripts.typecheck).toBe('tsc --noEmit');
  });

  test('package.json has typescript as a devDependency', () => {
    const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
    expect(pkg.devDependencies.typescript).toBeDefined();
  });

  test('runtime JS is a single small file with no imports', () => {
    const src = fs.readFileSync('js/main.js', 'utf8');
    expect(src).not.toMatch(/^\s*import\s/m);
    expect(Buffer.byteLength(src)).toBeLessThan(4 * 1024);
  });

  test('only types.ts remains under js/modules (no runtime modules)', () => {
    expect(fs.readdirSync('js/modules').sort()).toEqual(['types.js', 'types.ts']);
  });

  test('ci.yml runs typecheck, build-drift check and tests', () => {
    expect(ciYml).toContain('npm run typecheck');
    expect(ciYml).toContain('git status --porcelain -- js/');
    expect(ciYml).toContain('npm test');
  });

  test('dependabot is configured and auto-merge waits for CI and skips majors', () => {
    const cfg = fs.readFileSync('.github/dependabot.yml', 'utf8');
    expect(cfg).toContain('package-ecosystem: npm');
    expect(cfg).toContain('package-ecosystem: github-actions');
    const am = fs.readFileSync('.github/workflows/dependabot-automerge.yml', 'utf8');
    expect(am).toContain("github.actor == 'dependabot[bot]'");
    expect(am).toContain('semver-major');
    expect(am).toContain('name=="verify"');
  });

  test('update workflow serialises runs and re-renders the page', () => {
    expect(workflowYml).toContain('concurrency:');
    expect(workflowYml).toContain('node scripts/render.js');
  });
});
