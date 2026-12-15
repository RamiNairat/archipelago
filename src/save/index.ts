// The browser's save store (see save.js). Read synchronously once at startup: a few hundred bytes, so it
// never delays the first frame. Writes are debounced and flushed when the tab is hidden or closed.
import {useSyncExternalStore} from 'react';
import {createStore} from './save.js';
const storage=(()=>{try{const s=window.localStorage;s.getItem('rn-probe');return s;}catch{return null;}})();
export type BoatSave={dock:string;side:number};
export type Best={t:number;lap:number|null;splits:number[];date:string;runs:number;wx:string};
export type Races={pb:Record<string,Best>;open:Record<string,Best>;found:string[];stats:Record<string,number>;ach:string[]};
export type MissionRecords={done:number;byType:Record<string,number>;rain:number;night:number;storm:number;fast:number;best:Record<string,number>;longest:number;hubs:string[];ach:string[];recent:{id:string;t:number;date:string;wx:string}[];active:null|{id:string;stage:number;elapsed:number}};
export type Save={v:number;callsign:string;planeColor:string;discoveries:string[];boats:Record<string,BoatSave>;races:Races;missions:MissionRecords;prefs:{sound:boolean;night:boolean;callsignTip:boolean;seenVersion:string;world:boolean}};
type Patch=Partial<Omit<Save,'prefs'>>&{prefs?:Partial<Save['prefs']>};
export type SaveStore={get():Save;readOnly():boolean;update(fn:(s:Save)=>Patch|null|undefined):void;flush():void;subscribe(fn:(s:Save)=>void):()=>void};
export const save=createStore(storage) as SaveStore;
window.addEventListener('pagehide',()=>save.flush());
document.addEventListener('visibilitychange',()=>{if(document.hidden)save.flush();});
/** React: re-render when the selected part of the save changes (select must return a primitive). */
export function useSaved<T>(select:(s:Save)=>T):T{return useSyncExternalStore(save.subscribe,()=>select(save.get()),()=>select(save.get()));}
