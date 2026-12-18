import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { LINKS, PROFILE, EDUCATION, ABOUT, PROJECTS, EXPERIENCE, SKILLS, MERIDIAN_PAIRED, DASHES } from '../src/data/content.js';

// The professional facts on the site: correct degree, one source for links, honest figures, real files.
const walk = (dir, out = []) => { for (const f of readdirSync(dir)) { const p = join(dir, f); if (statSync(p).isDirectory()) walk(p, out); else out.push(p); } return out; };
const strings = (v, out = []) => { if (typeof v === 'string') out.push(v); else if (Array.isArray(v)) v.forEach(x => strings(x, out)); else if (v && typeof v === 'object') Object.values(v).forEach(x => strings(x, out)); return out; };
const publicFiles = ['index.html', 'README.md', ...walk('src').filter(f => /\.(tsx?|jsx?|css)$/.test(f))];

test('education: an Honours Bachelor of Arts, Digital Enterprise Management Specialist, Statistics Major, August 2028', () => {
  assert.equal(EDUCATION.degree, 'Honours Bachelor of Arts (HBA)');
  assert.equal(EDUCATION.school, 'University of Toronto Mississauga');
  assert.equal(EDUCATION.specialist, 'Digital Enterprise Management');
  assert.equal(EDUCATION.major, 'Statistics');
  assert.equal(EDUCATION.expected, 'August 2028');
  assert.equal(EDUCATION.line, 'Digital Enterprise Management Specialist | Statistics Major');
});

test('no Bachelor of Science (or BSc / HBSc) and no GPA anywhere a visitor can read', () => {
  for (const f of [...publicFiles, 'public/resume.html'].filter(existsSync)) {
    const s = readFileSync(f, 'utf8');
    assert.doesNotMatch(s, /bachelor of science|\bh?b\.?sc\b/i, `${f} mentions a science degree`);
    assert.doesNotMatch(s.replace(/\/\/.*$/gm, ''), /\bGPA\b|grade point/i, `${f} mentions a GPA`);
  }
});

test('copy has no em or en dashes', () => {
  for (const s of strings({ LINKS, PROFILE, EDUCATION, ABOUT, PROJECTS, EXPERIENCE, SKILLS })) assert.doesNotMatch(s, DASHES, s);
  for (const f of ['src/ui/Portfolio.tsx', 'src/App.tsx', 'src/device.js', 'index.html']) {
    const text = readFileSync(f, 'utf8').replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, '');
    assert.doesNotMatch(text, DASHES, `${f} has a dash in copy`);
  }
});

test('links live in one place: the GitHub, LinkedIn and resume URLs are only written in content.js', () => {
  assert.equal(LINKS.github, 'https://github.com/RamiNairat');
  assert.equal(LINKS.linkedin, 'https://www.linkedin.com/in/raminairatt/');
  assert.equal(LINKS.email, 'rami.nairatt@gmail.com');
  for (const f of walk('src').filter(f => /\.(tsx?|jsx?)$/.test(f) && !f.endsWith('content.js'))) {
    const s = readFileSync(f, 'utf8');
    assert.doesNotMatch(s, /github\.com\/RamiNairat|linkedin\.com\/in|Rami-Nairatt-Resume/, `${f} hard-codes a link that belongs in content.js`);
  }
  // No invented repositories or demos: every one is either null or a real https URL.
  for (const v of [...Object.values(LINKS.repos), ...Object.values(LINKS.demos)]) assert.ok(v === null || /^https:\/\//.test(v));
});

test('the resume every button points to exists, and the old resume URL is not left dangling', () => {
  assert.ok(existsSync(join('public', LINKS.resume)), `public${LINKS.resume}`);
  const pdf = readFileSync(join('public', LINKS.resume));
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-', 'a real PDF');
});

test('about: three labelled figures, synthetic ones marked synthetic', () => {
  assert.equal(ABOUT.stats.length, 3);
  for (const s of ABOUT.stats) if (/meridian/i.test(s.label)) { assert.match(s.label, /synthetic|simulation/i); }
  assert.ok(ABOUT.stats.some(s => s.note === 'Synthetic'));
});

test('projects: Meridian, Archipelago, then the tracker, each complete', () => {
  assert.deepEqual(PROJECTS.map(p => p.id), ['meridian', 'archipelago', 'tracker']);
  for (const p of PROJECTS) {
    assert.ok(p.title.length >= 3, p.id);
    for (const k of ['subtitle', 'dates', 'summary', 'question', 'why']) assert.ok(p[k]?.length > 8, `${p.id}.${k}`);
    assert.ok(p.approach.length >= 3 && p.decisions.length >= 2 && p.limitations.length >= 1 && p.stack.length >= 5, p.id);
    for (const s of p.screens) { assert.ok(existsSync(join('public', s.src)), s.src); assert.ok(existsSync(join('public', s.src.replace(/\.webp$/, '-thumb.webp'))), s.src); assert.ok(s.alt.length > 40, 'descriptive alt text'); }
  }
  const t = PROJECTS.find(p => p.id === 'tracker');
  assert.ok(!/public demo and repository are not currently linked/i.test(JSON.stringify(t)), 'the old placeholder sentence is gone');
  assert.match(t.sample.label, /illustrative/i, 'the sample query is labelled illustrative');
});

test('Meridian links the public demo and source from the shared project record', () => {
  const p = PROJECTS.find(project => project.id === 'meridian');
  assert.equal(LINKS.demos[p.links.demo], 'https://meridian-rami.vercel.app/');
  assert.equal(LINKS.repos[p.links.repo], 'https://github.com/RamiNairat/meridian');
  assert.match(p.summary, /live Python engine.*forecast.*optimiz/);
  assert.doesNotMatch(JSON.stringify(p), /runs locally|local.only|not yet verified|no public demo/i);
  assert.ok(p.metrics.some(m => m.value === '147' && /Python tests/.test(m.label)));
});

test('Meridian: the headline finding matches the saved research run, and is framed as synthetic', () => {
  const d = MERIDIAN_PAIRED, mean = d.reduce((a, b) => a + b, 0) / d.length;
  assert.equal(d.length, 64);
  assert.equal(d.filter(v => v > 0).length, 46); assert.equal(d.filter(v => v < 0).length, 18);
  assert.equal(mean.toFixed(2), '18.37');
  const m = PROJECTS[0], text = JSON.stringify(m);
  for (const fig of ['5,006,880', '541,909', '64', '96', '83%', '46', '18.37', '0.0272%', '256', '768']) assert.ok(text.includes(fig), `Meridian mentions ${fig}`);
  assert.match(m.finding.caveat, /synthetic/i); assert.match(m.finding.caveat, /not realized revenue/i);
  assert.ok(m.limitations.some(l => /Power BI Desktop report has not been built/.test(l)), 'no finished Power BI dashboard is claimed');
  assert.doesNotMatch(text, /V2\.2/, 'keep the study description independent of release names');
});

test('experience keeps every documented role and accomplishment', () => {
  assert.deepEqual(EXPERIENCE.map(e => e.company), ['Bell', 'Averis Compliance', 'Best Buy', 'Candēla']);
  const text = JSON.stringify(EXPERIENCE);
  for (const fact of ['30+ Amazon sellers', 'CE, FCC, CPC, UN38.3', '90K to 300K', 'Sales Representative', 'Founder & Operator', 'Mobile and Smart Living Advisor', 'Web Development Intern']) assert.ok(text.includes(fact), fact);
});

test('skills: six groups, each saying where it was used, no proficiency percentages', () => {
  assert.equal(SKILLS.length, 6);
  for (const g of SKILLS) { assert.ok(g.where.length > 4, g.id); for (const i of g.items) assert.doesNotMatch(i, /\d+%|expert|advanced/i); }
});

test('gameplay media: every file the showcase names exists', () => {
  const src = readFileSync('src/data/gameplay.ts', 'utf8');
  for (const m of src.matchAll(/['"](\/gameplay\/[^'"]+)['"]/g)) assert.ok(existsSync(join('public', m[1])), m[1]);
});

test('page metadata: title, description, canonical, Open Graph and Person data', () => {
  const html = readFileSync('index.html', 'utf8');
  assert.match(html, /<title>Rami Nairatt \| Data Analytics, Engineering &amp; Interactive Development<\/title>/);
  assert.match(html, /<link rel="canonical" href="https:\/\/rami-portfolio-puce\.vercel\.app\/"/);
  for (const k of ['og:title', 'og:description', 'og:image', 'og:url', 'twitter:card']) assert.match(html, new RegExp(`(property|name)="${k}"`), k);
  const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  assert.equal(ld['@type'], 'Person'); assert.equal(ld.name, PROFILE.name); assert.ok(ld.sameAs.includes(LINKS.github) && ld.sameAs.includes(LINKS.linkedin));
  const og = html.match(/property="og:image" content="([^"]+)"/)[1];
  assert.ok(existsSync(join('public', new URL(og).pathname)), 'the social preview image exists');
});
