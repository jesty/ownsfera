import React,{useState,type RefObject} from 'react';
import {api} from '../../api/client';
import {t} from '../../shared/i18n';
import type {Circle} from '../../../src/shared/circles';
export type CircleAction=(fn:()=>Promise<unknown>)=>Promise<void>;
function CircleEditor({circle,working,action}:{circle:Circle;working:boolean;action:CircleAction}){
 const [name,setName]=useState(circle.name),[members,setMembers]=useState(circle.members.join('\n'));
 return <form className="sw-form" onSubmit={e=>{e.preventDefault();void action(()=>api('circles/'+circle.id,'PUT',{name,members:members.split(/\s+/).filter(Boolean)}))}}>
  <label>{t('Circle name')}<input maxLength={80} required value={name} onChange={e=>setName(e.target.value)}/></label>
  <label>{t('Member profile URLs (one per line)')}<textarea rows={3} value={members} onChange={e=>setMembers(e.target.value)} placeholder="https://…/social/u/…/"/></label>
  <div className="sw-choice"><button className="sw-primary" disabled={working}>{t('Save')}</button><button type="button" className="sw-secondary" disabled={working} onClick={()=>{if(window.confirm(t('Delete this circle?')))void action(()=>api('circles/'+circle.id,'DELETE'))}}>{t('Delete')}</button></div>
 </form>
}
export function CircleSettings({circles,working,action}:{circles:Circle[];working:boolean;action:CircleAction}){
 const [name,setName]=useState('');
 return <section className="sw-card"><h2>{t('Trusted circles')} ({circles.length}/3)</h2>
  {circles.map(c=><CircleEditor key={c.id+JSON.stringify(c)} circle={c} working={working} action={action}/>)}
  {circles.length<3&&<form className="sw-form" onSubmit={e=>{e.preventDefault();void action(async()=>{await api('circles','POST',{name});setName('')})}}><label>{t('Circle name')}<input maxLength={80} required value={name} onChange={e=>setName(e.target.value)}/></label><button className="sw-primary" disabled={working||!name.trim()}>{t('Create circle')}</button></form>}
 </section>
}


// The dialog is rendered outside the publication form: its forms never submit a draft.
export function CircleManagerDialog({dialog,circles,working,action}:{dialog:RefObject<HTMLDialogElement|null>;circles:Circle[];working:boolean;action:CircleAction}){
 const [error,setError]=useState('');
 const manage:CircleAction=fn=>action(async()=>{setError('');try{return await fn()}catch(e){setError((e as Error).message);throw e}});
 return <dialog ref={dialog} className="sw-sensitive-dialog sw-circle-dialog" aria-label={t('Trusted circles')} onClose={()=>setError('')} onCancel={e=>{if(working)e.preventDefault()}}>
  <CircleSettings circles={circles} working={working} action={manage}/>
  {error&&<p role="alert" className="sw-error">{t(error)}</p>}
  <button type="button" className="sw-secondary" disabled={working} onClick={()=>dialog.current?.close()}>{t('Close')}</button>
 </dialog>
}
