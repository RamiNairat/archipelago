// Convert PNG screenshots to WebP (full size and a small thumbnail) with headless Chromium's encoder,
// so the repo needs no image tooling. Playwright must be installed (npm i -D playwright).
// Usage: node scripts/webp.mjs <out-dir> <in.png>=<name> [...] [--quality 0.86] [--thumb 360] [--width 1440]
import { chromium } from 'playwright';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? Number(args.splice(i, 2)[1]) : d; };
const quality = opt('--quality', 0.86), thumb = opt('--thumb', 360), width = opt('--width', 0);
const [out, ...pairs] = args; mkdirSync(out, { recursive: true });
const browser = await chromium.launch(), page = await browser.newPage();
for (const pair of pairs) {
  const [src, name] = pair.split('=');
  const data = 'data:image/png;base64,' + readFileSync(src).toString('base64');
  const res = await page.evaluate(async ({ data, quality, thumb, width }) => {
    const img = new Image(); img.src = data; await img.decode();
    const enc = async w => { const h = Math.round(img.height * w / img.width), c = document.createElement('canvas'); c.width = w; c.height = h;
      const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, w, h);
      const b = await new Promise(r => c.toBlob(r, 'image/webp', quality)); const url = await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); }); return { w, h, b64: String(url).split(",")[1] }; };
    return { full: await enc(width && img.width > width ? width : img.width), small: thumb ? await enc(thumb) : null };
  }, { data, quality, thumb, width });
  writeFileSync(join(out, `${name}.webp`), Buffer.from(res.full.b64, 'base64'));
  if (res.small) writeFileSync(join(out, `${name}-thumb.webp`), Buffer.from(res.small.b64, 'base64'));
  console.log(name, `${res.full.w}x${res.full.h}`, Math.round(Buffer.from(res.full.b64, 'base64').length / 1024) + ' KB', res.small ? Math.round(Buffer.from(res.small.b64, 'base64').length / 1024) + ' KB thumb' : '');
}
await browser.close();
