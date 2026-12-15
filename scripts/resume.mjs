// Render resume/resume.html to the public PDF with headless Chromium (text stays selectable for ATS parsers),
// then check it is exactly one page. Needs Playwright (npm i -D playwright). Usage: node scripts/resume.mjs
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const OUT = 'public/Rami-Nairatt-Resume-2026.pdf';
const browser = await chromium.launch(), page = await browser.newPage();
await page.goto(pathToFileURL(resolve('resume/resume.html')).href);
await page.pdf({ path: OUT, format: 'Letter', printBackground: true, preferCSSPageSize: true, tagged: true, outline: false });
await browser.close();
const pdf = readFileSync(OUT, 'latin1'), pages = (pdf.match(/\/Type\s*\/Page[^s]/g) || []).length;
console.log(`${OUT}: ${pages} page${pages === 1 ? '' : 's'}, ${Math.round(pdf.length / 1024)} KB`);
if (pages !== 1) { console.error('The resume must fit on one page.'); process.exit(1); }
