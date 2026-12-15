// Callsign and plane colour rules, shared by the settings panel, the save, and the multiplayer relay
// (party/index.ts imports this file too, so a name the panel accepts is exactly a name the server accepts).

/** The site's own flight number. It marks "no callsign chosen yet" in the save, so nobody can pick it. */
export const HOUSE_CALLSIGN='RN2028';
export const CALLSIGN_MIN=2,CALLSIGN_MAX=12;

const BIRDS=['GULL','TERN','KITE','WREN','LARK','SWIFT','HERON','EGRET','FINCH','ROBIN','PUFFIN','OSPREY','PLOVER','CURLEW','MARTIN','GANNET'];
/** A friendly default like HERON-17. */
export function randomCallsign(rand=Math.random){return `${BIRDS[Math.floor(rand()*BIRDS.length)]}-${10+Math.floor(rand()*90)}`;}

/** What the text field does while you type: uppercase, spaces become dashes, anything else is dropped. */
export function normalizeCallsign(input){
  return String(input??'').toUpperCase().replace(/[\s_]+/g,'-').replace(/[^A-Z0-9-]/g,'').replace(/-{2,}/g,'-').replace(/^-+/,'').slice(0,CALLSIGN_MAX);
}

// A small filter for names everyone else will see. Stems match anywhere; short words only as a whole part
// of the name (so ASSASSIN, TITAN and birds like PEACOCK are fine). Digits read as letters (SH1T is caught).
const STEMS=['FUCK','SHIT','CUNT','NIGG','FAGGOT','WHORE','BITCH','SLUT','PORN','RAPIST','HITLER','NAZI','PENIS','VAGINA','DILDO','JIZZ','RETARD','KIKE','WANKER','TWAT'];
const WORDS=new Set(['ASS','ARSE','RAPE','SEX','KKK','DICK','COCK','TIT','TITS','FAG','PUSSY','CUM','PRICK','BOOB','BOOBS','ANAL','NUDE','NUDES','HOE','HOES','WANK','ISIS','ADMIN','MOD','MODERATOR','STAFF','SYSTEM','SERVER']);
const LEET={0:'O',1:'I',3:'E',4:'A',5:'S',7:'T',8:'B',9:'G'};
export function isCleanCallsign(name){
  const s=String(name??'').toUpperCase(),read=s.replace(/[0-9]/g,d=>LEET[d]??d),squashed=read.replace(/-/g,'');
  if(STEMS.some(w=>squashed.includes(w)))return false;
  return !read.split('-').some(part=>WORDS.has(part)||WORDS.has(part.replace(/S$/,'')));
}

/** Full check for a callsign someone chose. Returns the cleaned value, or why it can't be used. */
export function checkCallsign(input){
  const value=normalizeCallsign(input).replace(/-+$/,'');
  if(value.length<CALLSIGN_MIN)return {ok:false,value,reason:'At least 2 letters or numbers.'};
  if(!/^[A-Z0-9]/.test(value))return {ok:false,value,reason:'Start with a letter or number.'};
  if(value===HOUSE_CALLSIGN)return {ok:false,value,reason:'RN2028 is the house flight number. Pick your own.'};
  if(value==='GUEST')return {ok:false,value,reason:'Pick something more you than GUEST.'};
  if(!isCleanCallsign(value))return {ok:false,value,reason:'Other explorers will see this. Try another.'};
  return {ok:true,value,reason:''};
}

/** Plane accent colours that read well on the cream airframe, day and night. The first is the default. */
export const PLANE_COLORS=[
  {id:'orange',name:'Aviation orange',hex:'#e0804f'},
  {id:'red',name:'Signal red',hex:'#d24a3c'},
  {id:'sun',name:'Sunflower',hex:'#e6b03a'},
  {id:'meadow',name:'Meadow',hex:'#5c9a55'},
  {id:'teal',name:'Lagoon',hex:'#2f8c86'},
  {id:'sky',name:'Sky blue',hex:'#3f7fc4'},
  {id:'indigo',name:'Indigo',hex:'#5a5db5'},
  {id:'plum',name:'Plum',hex:'#95508c'},
  {id:'graphite',name:'Graphite',hex:'#3d4744'},
];
export const DEFAULT_PLANE_COLOR=PLANE_COLORS[0].hex;
