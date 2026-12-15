import test from 'node:test';
import assert from 'node:assert/strict';
import { EXHIBITS, EXHIBIT_RADIUS, exhibitColliders } from '../src/world/exhibitSites.js';
import { regions, terrainHeight, buildings } from '../src/world/layout.js';
import { walkable, walkBoxes, walkCircles, docks } from '../src/traversal/zones.js';
import { PLACES, STRIPS, MISSION_HUBS, JETTIES } from '../src/missions/defs.js';
import { HUBS, COURSES } from '../src/race/courses.js';
import { RUNWAYS } from '../src/aircraft/flight.js';
import { NPCS } from '../src/live/islanders.js';
import { PROJECTS } from '../src/data/content.js';

// The project exhibition must not get in the way of anything that was there before it.
const projects = regions.find(r => r.id === 'projects');
const same = (a, b) => Math.abs(a.x - b.x) < 1e-9 && Math.abs(a.z - b.z) < 1e-9 && a.r === b.r;
const mine = c => exhibitColliders().some(x => same(x, c));
const strip = STRIPS.projects, h = strip.heading * Math.PI / 180, fx = Math.sin(h), fz = -Math.cos(h);

test('one stand per case study, in order, on Project airspace', () => {
  assert.deepEqual(EXHIBITS.map(e => e.id), PROJECTS.map(p => p.id));
  for (const e of EXHIBITS) assert.ok(Math.hypot(e.x - projects.x, e.z - projects.z) < Math.max(projects.rx, projects.rz), e.id);
});

test('each stand sits on open, flat, walkable ground with room to stand in front of it', () => {
  for (const e of EXHIBITS) {
    const t = terrainHeight(e.x, e.z);
    assert.ok(walkable(e.x, e.z) && t > 3, `${e.id} on land`);
    for (const [dx, dz] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) assert.ok(Math.abs(terrainHeight(e.x + dx, e.z + dz) - t) < .3, `${e.id} flat`);
    for (const b of walkBoxes) assert.ok(!(Math.abs(e.x - b.x) < b.hx + 3 && Math.abs(e.z - b.z) < b.hz + 3), `${e.id} clear of a building`);
    // The spot a visitor stands on to read it (in front, along the face normal) is walkable and free.
    const fx2 = e.x + Math.sin(e.ry) * 3, fz2 = e.z + Math.cos(e.ry) * 3;
    assert.ok(walkable(fx2, fz2), `${e.id} front walkable`);
    for (const c of walkCircles) if (!mine(c)) assert.ok(Math.hypot(fx2 - c.x, fz2 - c.z) > c.r + .5, `${e.id} front clear`);
  }
});

test('clear of the grass strip corridor, the runway, the docks and the mission spots', () => {
  for (const e of EXHIBITS) {
    const rx = e.x - strip.x, rz = e.z - strip.z, across = Math.abs(rx * fz - rz * fx);
    assert.ok(across > 20, `${e.id} is ${across.toFixed(1)} m from the strip centreline`);
    for (const r of RUNWAYS) assert.ok(Math.abs(e.x - r.x) > r.hw + 30 || Math.abs(e.z - r.z) > r.hl + 30, `${e.id} off the runway`);
    for (const d of docks) assert.ok(Math.hypot(e.x - d.sx, e.z - d.sz) > 25, `${e.id} away from ${d.id}`);
    for (const [k, p] of Object.entries(PLACES)) assert.ok(Math.hypot(e.x - p.x, e.z - p.z) > 20, `${e.id} away from mission spot ${k}`);
    for (const hub of MISSION_HUBS) assert.ok(Math.hypot(e.x - hub.board.x, e.z - hub.board.z) > 40);
    for (const hub of HUBS) assert.ok(Math.hypot(e.x - hub.board.x, e.z - hub.board.z) > 30, `${e.id} away from race board ${hub.id}`);
    for (const j of Object.values(JETTIES)) void j;
  }
});

test('prompts never overlap each other or a race gate on the ground', () => {
  for (const a of EXHIBITS) for (const b of EXHIBITS) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > EXHIBIT_RADIUS * 2, `${a.id} and ${b.id} prompts overlap`);
  for (const c of COURSES) for (const g of c.gates ?? []) for (const e of EXHIBITS) assert.ok(Math.hypot(g.x - e.x, g.z - e.z) > 25 || g.y > 20, `${e.id} near a ${c.id} gate`);
});

test('no islander walks through a stand', () => {
  // Steps are local to the islander's island: [kind, x, z, ...] for door and go steps.
  const seg = (px, pz, ax, az, bx, bz) => { const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / L)); return Math.hypot(px - ax - t * dx, pz - az - t * dz); };
  let checked = 0;
  for (const n of NPCS) { const r = regions.find(r => r.id === n.island); if (!r) continue; const pts = (n.steps ?? []).filter(s => typeof s[1] === 'number').map(s => [r.x + s[1], r.z + s[2]]);
    for (let i = 1; i < pts.length; i++) for (const e of EXHIBITS) { checked++; assert.ok(seg(e.x, e.z, ...pts[i - 1], ...pts[i]) > 4, `${n.id} walks through the ${e.id} stand`); } }
  assert.ok(checked > 0);
});

test('the stands are solid for people on foot', () => {
  const c = exhibitColliders();
  assert.equal(c.length, EXHIBITS.length * 3);
  for (const x of c) assert.ok(walkCircles.some(w => same(w, x)), 'registered with the walker');
  void buildings;
});
