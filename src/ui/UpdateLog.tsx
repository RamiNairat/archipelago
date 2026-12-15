// The update log: a small popover above the footer listing every release, newest first. Releases you haven't
// seen yet are open and tagged NEW; older ones fold away. Opening it marks the latest version as seen.
import {useEffect,useMemo,useRef,type KeyboardEvent} from 'react';
import {X} from 'lucide-react';
import {CHANGELOG,LATEST,compareVersions} from '../data/changelog.js';
import {save} from '../save';

const when=(d:string)=>new Date(d+'T12:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});

export function UpdateLog({onClose}:{onClose:()=>void}){
  // What was new when the panel opened (fixed for this opening, even though we mark it seen right away).
  const seen=useMemo(()=>save.get().prefs.seenVersion,[]);
  const close=useRef<HTMLButtonElement>(null);
  useEffect(()=>{close.current?.focus();save.update(()=>({prefs:{seenVersion:LATEST.version}}));},[]);
  const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.stopPropagation();onClose();}};
  return <section className="update-log" role="dialog" aria-modal="false" aria-labelledby="update-log-title" onKeyDown={key}>
    <header><div><span className="eyebrow">UPDATE LOG · V{LATEST.version}</span><h2 id="update-log-title">What’s new</h2></div>
      <button ref={close} className="update-close" onClick={onClose} aria-label="Close update log"><X size={17}/></button></header>
    <div className="update-list">
      {CHANGELOG.map((r,i)=>{const fresh=!!seen&&compareVersions(r.version,seen)>0;
        return <details key={r.version} open={i===0||fresh} className={fresh?'fresh':''}>
          <summary><span className="update-version">v{r.version}</span><strong>{r.title}</strong>{fresh&&<em>NEW</em>}<small>{when(r.date)}</small></summary>
          {r.summary&&<p>{r.summary}</p>}
          <ul>{r.items.map(t=><li key={t}>{t}</li>)}</ul>
        </details>;})}
    </div>
  </section>;
}
