// The project exhibition: three stands on Project airspace, one per case study. Walk up, press E, and the
// destination panel opens on that project. The text comes from src/data/content.js, the same source as the
// conventional portfolio, so the two can never disagree.
import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { EXHIBITS, EXHIBIT_RADIUS } from './exhibitSites.js';
import { PROJECTS, demoUrl } from '../data/portfolio';
import { extraInteractions } from '../traversal/traversal';
import { environment } from './environment';
import { terrainHeight } from './layout';

type ExhibitId = typeof EXHIBITS[number]['id'];
/** Set by the app: open the projects panel on one project. */
export const exhibitions = { open: (_id: ExhibitId) => { } };
let registered = false;
/** On foot near a stand: "Explore project". Registered once, like the mission boards. */
export function registerExhibits() {
  if (registered) return; registered = true;
  for (const e of EXHIBITS) {
    const p = PROJECTS.find(x => x.id === e.id)!;
    extraInteractions.push({ id: `exhibit-${e.id}`, title: `PROJECT ${e.number} · ${p.title.toUpperCase()}`, action: 'Explore project', modes: ['onFoot'], radius: EXHIBIT_RADIUS, priority: 3, at: () => ({ x: e.x, z: e.z }), run: () => exhibitions.open(e.id) });
  }
}

function wrap(x: CanvasRenderingContext2D, text: string, max: number) {
  const words = text.split(' '), lines: string[] = []; let line = '';
  for (const w of words) { const t = line ? `${line} ${w}` : w; if (x.measureText(t).width > max && line) { lines.push(line); line = w; } else line = t; }
  if (line) lines.push(line); return lines;
}
function standTexture(e: typeof EXHIBITS[number]) {
  const p = PROJECTS.find(x => x.id === e.id)!;
  const cv = document.createElement('canvas'); cv.width = 768; cv.height = 512;
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const draw = () => {
    const x = cv.getContext('2d')!, F = 'Roboto, system-ui, sans-serif';
    x.fillStyle = '#f5f2e4'; x.fillRect(0, 0, 768, 512);
    x.fillStyle = e.accent; x.fillRect(0, 0, 14, 512);
    x.fillStyle = e.accent; x.font = `700 20px ${F}`; x.fillText(`PROJECT ${e.number}`, 48, 58);
    x.fillStyle = '#5a6a5f'; x.font = `500 17px ${F}`; x.fillText(p.dates.toUpperCase(), 210, 58);
    x.fillStyle = '#1f3b35'; x.font = `600 ${p.title.length > 16 ? 44 : 60}px ${F}`;
    const title = wrap(x, p.title, 660); title.forEach((l, i) => x.fillText(l, 46, 128 + i * 52));
    let y = 128 + (title.length - 1) * 52 + 42;
    x.fillStyle = e.accent; x.font = `500 22px ${F}`; wrap(x, p.subtitle, 660).forEach(l => { x.fillText(l, 48, y); y += 30; });
    y += 18; x.fillStyle = '#d6dccb'; x.fillRect(48, y, 672, 2); y += 22;
    const ms = p.metrics.slice(0, 3), w = 672 / ms.length;
    ms.forEach((m, i) => {
      const mx = 48 + i * w; x.fillStyle = '#1f3b35'; x.font = `500 ${m.value.length > 7 ? 30 : 38}px ${F}`; x.fillText(m.value, mx, y + 38);
      x.fillStyle = '#4f6457'; x.font = `400 16px ${F}`; wrap(x, m.label, w - 22).slice(0, 3).forEach((l, k) => x.fillText(l, mx, y + 68 + k * 21));
    });
    x.fillStyle = '#284b3d'; x.fillRect(48, 448, 230, 40); x.fillStyle = '#f2f3de'; x.font = `500 18px ${F}`; x.fillText('Press E to explore', 64, 474);
    if (demoUrl(p)) {
      x.fillStyle = e.accent; x.font = `600 18px ${F}`;
      x.textAlign = 'right'; x.fillText('LIVE DEMO', 720, 474); x.textAlign = 'left';
    }
    tex.needsUpdate = true;
  };
  draw(); document.fonts?.ready.then(draw).catch(() => { });
  return tex;
}

function Stand({ e }: { e: typeof EXHIBITS[number] }) {
  const tex = useMemo(() => standTexture(e), [e]);
  const face = useMemo(() => new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: '#ffffff', emissiveIntensity: .06, roughness: .85 }), [tex]);
  const frame = useMemo(() => new THREE.MeshStandardMaterial({ color: '#33403a', roughness: .55, metalness: .25 }), []);
  const accent = useMemo(() => new THREE.MeshStandardMaterial({ color: e.accent, roughness: .6 }), [e.accent]);
  useEffect(() => () => { tex.dispose(); face.dispose(); frame.dispose(); accent.dispose(); }, [tex, face, frame, accent]);
  useFrame(() => { face.emissiveIntensity = .05 + environment.night * .1; });
  const y = terrainHeight(e.x, e.z);
  return <group position={[e.x, y, e.z]} rotation-y={e.ry}>
    {/* A low plinth, two posts, and the panel leaning back slightly so it reads from standing height. */}
    <mesh position={[0, .06, .1]} receiveShadow material={frame}><boxGeometry args={[3.2, .12, 1.3]} /></mesh>
    {[-1.25, 1.25].map(s => <mesh key={s} position={[s, 1.05, 0]} castShadow material={frame}><boxGeometry args={[.12, 2.1, .12]} /></mesh>)}
    <group position={[0, 1.72, 0]} rotation-x={-.12}>
      <mesh castShadow material={frame}><boxGeometry args={[2.7, 1.86, .08]} /></mesh>
      <mesh position={[0, 0, .045]} material={face}><planeGeometry args={[2.58, 1.72]} /></mesh>
      <mesh position={[0, 1.0, 0]} material={accent}><boxGeometry args={[2.7, .1, .14]} /></mesh>
    </group>
  </group>;
}

export function Exhibits() {
  useEffect(() => { registerExhibits(); }, []);
  return <>{EXHIBITS.map(e => <Stand key={e.id} e={e} />)}</>;
}
