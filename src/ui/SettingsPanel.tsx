// Pilot settings: a small popover above the footer for your callsign and plane colour.
// Edits are a draft until Save; saving writes through the existing save store, which repaints your
// aircraft and (while connected) re-introduces you to other explorers with the new name and colour.
import {useEffect,useId,useRef,useState,type KeyboardEvent} from 'react';
import {Shuffle,X,Check} from 'lucide-react';
import {save} from '../save';
import {checkCallsign,normalizeCallsign,randomCallsign,PLANE_COLORS,CALLSIGN_MAX} from '../save/names.js';
import {myCallsign} from '../net/net';

/** Top-down trainer silhouette in the chosen accent (cowl, wingtips, tailplane), matching the 3D model. */
export function PlaneGlyph({color}:{color:string}){
  return <svg className="plane-glyph" viewBox="0 0 120 84" aria-hidden="true">
    <path d="M60 6c5 0 7 6 7 14v16l45 6c3 .5 4 2 4 4v3l-49-1v18l14 3v5H39v-5l14-3V51L4 52v-3c0-2 1-3.5 4-4l45-6V20c0-8 2-14 7-14z" fill="#f2ecd8" stroke="#c9c2ab" strokeWidth="1"/>
    <path d="M53 20c0-8 2-14 7-14s7 6 7 14z" fill={color}/>
    <path d="M104 41l8 1c3 .5 4 2 4 4v3l-12-.3zM16 41l-8 1c-3 .5-4 2-4 4v3l12-.3z" fill={color}/>
    <path d="M53 67v-3l14 3v5h14v-5l-14-3z" fill={color} opacity=".95"/><path d="M39 72v-5l14-3v3z" fill={color}/>
    <ellipse cx="60" cy="31" rx="4.2" ry="8" fill="#2c4a4b" opacity=".85"/>
  </svg>;
}

export function SettingsPanel({onClose}:{onClose:()=>void}){
  const start=save.get();
  const [callsign,setCallsign]=useState(()=>myCallsign()),[color,setColor]=useState(start.planeColor);
  const [touched,setTouched]=useState(false);
  const input=useRef<HTMLInputElement>(null),id=useId();
  useEffect(()=>{input.current?.focus();input.current?.select();},[]);
  const check=checkCallsign(callsign),preview=check.value||'…',dirty=check.value!==myCallsign()||color!==start.planeColor;
  const preset=PLANE_COLORS.find(c=>c.hex===color);
  const submit=()=>{if(!check.ok){setTouched(true);input.current?.focus();return;}
    save.update(()=>({callsign:check.value,planeColor:color,prefs:{callsignTip:true}}));save.flush();onClose();};
  const keys=(e:KeyboardEvent)=>{
    // Keep typing and Escape inside the panel (the game and the page shortcuts never see them).
    if(e.key==='Escape'){e.stopPropagation();onClose();return;}
    if(e.key==='Enter'&&(e.target as HTMLElement).tagName==='INPUT'){e.preventDefault();submit();}
    e.stopPropagation();
  };
  const swatchKeys=(e:KeyboardEvent)=>{
    const i=PLANE_COLORS.findIndex(c=>c.hex===color),step=e.key==='ArrowRight'||e.key==='ArrowDown'?1:e.key==='ArrowLeft'||e.key==='ArrowUp'?-1:0;if(!step)return;
    e.preventDefault();const next=PLANE_COLORS[((i<0?0:i)+step+PLANE_COLORS.length)%PLANE_COLORS.length];setColor(next.hex);
    (e.currentTarget.querySelector(`[data-hex="${next.hex}"]`) as HTMLElement|null)?.focus();
  };
  const showError=!check.ok&&(touched||callsign.length>=2);
  return <div className="settings-panel" role="dialog" aria-modal="false" aria-labelledby={`${id}-title`} onKeyDown={keys}>
    <div className="settings-head"><span id={`${id}-title`} className="eyebrow">PILOT SETTINGS</span><button className="settings-close" onClick={onClose} aria-label="Close pilot settings"><X size={17}/></button></div>
    <div className="settings-preview" aria-hidden="true"><PlaneGlyph color={color}/><div><span className="net-tag preview-tag"><i style={{background:color}}/>{preview}</span><small>How other explorers see you</small></div></div>
    <label className="settings-label" htmlFor={`${id}-cs`}>Callsign</label>
    <div className={`callsign-field ${showError?'invalid':''}`}>
      <input ref={input} id={`${id}-cs`} value={callsign} maxLength={CALLSIGN_MAX} autoComplete="off" autoCapitalize="characters" spellCheck={false} aria-invalid={showError} aria-describedby={`${id}-hint`}
        onChange={e=>setCallsign(normalizeCallsign(e.target.value))} onBlur={()=>setTouched(true)}/>
      <button type="button" className="shuffle" onClick={()=>{setCallsign(randomCallsign());setTouched(false);}} aria-label="Suggest a callsign" title="Suggest one"><Shuffle size={15}/></button>
    </div>
    <small id={`${id}-hint`} className={`settings-hint ${showError?'error':''}`} aria-live="polite">{showError?check.reason:`2 to ${CALLSIGN_MAX} letters, numbers or dashes.`}</small>
    <div className="settings-label" id={`${id}-colour`}>Plane colour <span>{preset?.name??'Custom'}</span></div>
    <div className="swatches" role="radiogroup" aria-labelledby={`${id}-colour`} onKeyDown={swatchKeys}>
      {PLANE_COLORS.map(c=>{const on=c.hex===color;return <button key={c.id} type="button" role="radio" aria-checked={on} tabIndex={on||(!preset&&c===PLANE_COLORS[0])?0:-1} data-hex={c.hex} className="swatch" style={{background:c.hex}} title={c.name} aria-label={c.name} onClick={()=>setColor(c.hex)}>{on&&<Check size={13} strokeWidth={3}/>}</button>;})}
      <label className={`swatch custom ${preset?'':'on'}`} title="Custom colour" style={preset?undefined:{background:color}}>
        <input type="color" value={color} onChange={e=>setColor(e.target.value.toLowerCase())} aria-label="Custom colour"/>{preset?'+':<Check size={13} strokeWidth={3}/>}
      </label>
    </div>
    <div className="settings-actions"><button type="button" className="settings-cancel" onClick={onClose}>Cancel</button><button type="button" className="primary settings-save" onClick={submit} disabled={!dirty&&check.ok}>Save</button></div>
  </div>;
}
