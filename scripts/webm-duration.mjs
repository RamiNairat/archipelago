// MediaRecorder writes WebM as a live stream: no Duration in the header, so browsers show no length and seek badly.
// This adds Segment > Info > Duration, measured from the last cluster, without re-encoding a single frame.
// Usage: node scripts/webm-duration.mjs public/gameplay/reel.webm
import { readFileSync, writeFileSync } from 'node:fs';

const file = process.argv[2]; if (!file) { console.error('usage: node scripts/webm-duration.mjs <file.webm>'); process.exit(1); }
const buf = readFileSync(file);
const len = b => { for (let i = 0; i < 8; i++) if (b & (0x80 >> i)) return i + 1; throw new Error('bad vint'); };
const readId = o => { const n = len(buf[o]); let v = 0; for (let i = 0; i < n; i++) v = v * 256 + buf[o + i]; return { id: v, n }; };
const readSize = o => { const n = len(buf[o]); let v = buf[o] & (0xff >> n), unknown = v === (0xff >> n); for (let i = 1; i < n; i++) { v = v * 256 + buf[o + i]; if (buf[o + i] !== 0xff) unknown = false; } return { size: unknown ? Infinity : v, n }; };
const el = o => { const a = readId(o), b = readSize(o + a.n); return { id: a.id, start: o, data: o + a.n + b.n, size: b.size, sizeAt: o + a.n, sizeLen: b.n, end: b.size === Infinity ? buf.length : o + a.n + b.n + b.size }; };
const uint = (o, n) => { let v = 0; for (let i = 0; i < n; i++) v = v * 256 + buf[o + i]; return v; };

const ID = { EBML: 0x1a45dfa3, Segment: 0x18538067, Info: 0x1549a966, Duration: 0x4489, Scale: 0x2ad7b1, Cluster: 0x1f43b675, Timecode: 0xe7, SimpleBlock: 0xa3, BlockGroup: 0xa0, Block: 0xa1 };
let o = el(0).end, seg = el(o); if (seg.id !== ID.Segment) throw new Error('no Segment');
let info = null, scale = 1e6, last = 0;
for (let p = seg.data; p < seg.end;) {
  const e = el(p);
  if (e.id === ID.Info) { info = e; for (let q = e.data; q < e.end;) { const c = el(q); if (c.id === ID.Duration) { console.log(`${file} already has a duration`); process.exit(0); } if (c.id === ID.Scale) scale = uint(c.data, c.size); q = c.end; } }
  if (e.id === ID.Cluster) {
    // Live clusters can also have an unknown size: walk children until the next cluster starts.
    let base = 0, q = e.data;
    for (; q < buf.length;) {
      const c = el(q); if (c.id === ID.Cluster) break;
      if (c.id === ID.Timecode) base = uint(c.data, c.size);
      if (c.id === ID.SimpleBlock || c.id === ID.BlockGroup) {
        const b = c.id === ID.SimpleBlock ? c : el(c.data), track = len(buf[b.data]), rel = buf.readInt16BE(b.data + track);
        last = Math.max(last, base + rel);
      }
      q = c.end; if (e.size !== Infinity && q >= e.end) break;
    }
    p = e.size === Infinity ? q : e.end; continue;
  }
  if (e.size === Infinity) break; p = e.end;
}
if (!info) throw new Error('no Info');
const frame = 1000 / 30 * 1e6 / scale, duration = last + frame; // ticks of TimecodeScale (ms at the default scale)
const dur = Buffer.alloc(11); dur[0] = 0x44; dur[1] = 0x89; dur[2] = 0x88; dur.writeDoubleBE(duration, 3);
const newSize = info.size + dur.length;
if (newSize >= 2 ** (7 * info.sizeLen) - 1) throw new Error('Info size field too small');
const sizeField = Buffer.alloc(info.sizeLen); let v = newSize; for (let i = info.sizeLen - 1; i >= 0; i--) { sizeField[i] = v & 0xff; v = Math.floor(v / 256); } sizeField[0] |= 0x80 >> (info.sizeLen - 1);
// Segment size is "unknown" in MediaRecorder output; if it isn't, it has to grow too.
const parts = [buf.subarray(0, info.sizeAt), sizeField, buf.subarray(info.sizeAt + info.sizeLen, info.end), dur, buf.subarray(info.end)];
const out = Buffer.concat(parts);
if (seg.size !== Infinity) throw new Error('Segment has a known size; only MediaRecorder (live) files are handled');
writeFileSync(file, out);
console.log(`${file}: duration ${(duration * scale / 1e9).toFixed(2)} s written`);
