// The project exhibition on Project airspace: three stands in the courtyard between the data tower and the analytics
// sculpture, facing the grass strip and the pier, one per case study. No imports, so traversal/zones.js can read the colliders.
// Placement was scanned for open, flat ground clear of buildings, the grass strip corridor, the mission pickup
// spot and the pier (tests/exhibits.test.mjs keeps it that way).

/** `ry` turns the face: 0 faces south (+z), toward people arriving from the strip and the pier. */
/** @type {{id:'meridian'|'archipelago'|'tracker',number:string,x:number,z:number,ry:number,accent:string}[]} */
export const EXHIBITS = [
  { id: 'meridian', number: '01', x: -107, z: 351.5, ry: 0.32, accent: '#284a78' },
  { id: 'archipelago', number: '02', x: -95, z: 349, ry: 0, accent: '#a85530' },
  { id: 'tracker', number: '03', x: -83, z: 351.5, ry: -0.32, accent: '#4e6a2c' },
];
/** Prompt radius on foot, and the solid parts (two posts and the panel between them). */
export const EXHIBIT_RADIUS = 5.5;
export const exhibitColliders = () => EXHIBITS.flatMap(e => [-1.25, 0, 1.25].map(o => ({ x: e.x + Math.cos(e.ry) * o, z: e.z - Math.sin(e.ry) * o, r: o ? .3 : .45 })));
