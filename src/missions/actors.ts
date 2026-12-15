// People the mission system moves by hand (passengers, the person receiving a parcel, the keeper waiting at the
// cottage). They are drawn by the islander renderer (live/Npcs.tsx) like everyone else; this is just where the
// mission controller says where they are and what they're doing each frame.
export type ActorState={visible:boolean;x:number;z:number;y?:number;yaw:number;action:string;walking:boolean;dist:number;carry?:boolean};
export const actors=new Map<string,ActorState>();
/** Scripted islanders to keep indoors for now (the keeper's scripted self while their mission self waits outside). */
export const hideScripted=new Set<string>();
