// Puts the six destinations on their islands. Imported by every world module that reads destination
// coordinates; the portfolio page never loads it (and so never downloads the island layout).
import {regions} from './layout';
import {destinations} from '../data/portfolio';
for(const d of destinations){const r=regions.find(r=>r.id===d.id)!;d.x=r.x;d.z=r.z;}
export {destinations};
