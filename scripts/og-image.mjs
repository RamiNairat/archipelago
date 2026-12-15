// The 1200x630 social preview (public/og-image.jpg): a real in-engine still with the name set over it.
// Needs Playwright (npm i -D playwright). Usage: node scripts/og-image.mjs [still=public/gameplay/university.webp]
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
const still = process.argv[2] || 'public/gameplay/university.webp';
const src = `data:image/webp;base64,${readFileSync(still).toString('base64')}`;
const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1200, height: 630 } });
await p.setContent(`<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Roboto:wght@400;500;700&display=swap">
<style>body{margin:0;width:1200px;height:630px;overflow:hidden;font-family:Roboto,system-ui,sans-serif}
img{position:absolute;inset:0;width:1200px;height:630px;object-fit:cover}
.card{position:absolute;left:48px;top:44px;background:rgba(245,242,228,.94);border-left:8px solid #e8692b;padding:26px 34px 24px;border-radius:6px;color:#1f3b35}
h1{margin:0;font-size:58px;font-weight:700;letter-spacing:-.5px}p{margin:8px 0 0;font-size:25px;color:#3f5a4f}small{display:block;margin-top:14px;font-size:17px;letter-spacing:2px;color:#a85530;font-weight:500}</style>
<img src="${src}"><div class="card"><h1>Rami Nairatt</h1><p>Data Analytics, Engineering &amp; Interactive Development</p><small>UNIVERSITY OF TORONTO · DIGITAL ENTERPRISE MANAGEMENT &amp; STATISTICS</small></div>`);
await p.waitForLoadState('networkidle').catch(() => { }); await p.evaluate(() => document.fonts.ready);
await p.screenshot({ path: 'public/og-image.jpg', type: 'jpeg', quality: 86 }); await b.close();
console.log('public/og-image.jpg');
