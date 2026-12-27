import React,{useState} from 'react';
import {api} from '../../api/client';
import {t} from '../../shared/i18n';
import type {Circle} from '../../../src/shared/circles';
type Action=(fn:()=>Promise<unknown>)=>Promise<void>;
function CircleEditor({circle,working,action}:{circle:Circle;working:boolean;action:Action}){
 const [name,setName]=useState(circle.name),[members,setMembers]=useState(circle.members.join('\n'));
 return <form className="sw-form" onSubmit={e=>{e.preventDefault();void action(()=>api('circles/'+circle.id,'PUT',{name,members:members.split(/\s+/).filter(Boolean)}))}}>
  <label>{t('Circle name')}<input maxLength={80} required value={name} onChange={e=>setName(e.target.value)}/></label>
  <label>{t('Member profile URLs (one per line)')}<textarea rows={3} value={members} onChange={e=>setMembers(e.target.value)} placeholder="https://…/social/u/…/"/></label>
  <div className="sw-choice"><button className="sw-primary" disabled={working}>{t('Save')}</button><button type="button" className="sw-secondary" disabled={working} onClick={()=>{if(window.confirm(t('Delete this circle?')))void action(()=>api('circles/'+circle.id,'DELETE'))}}>{t('Delete')}</button></div>
 </form>
}
export function CircleSettings({circles,working,action}:{circles:Circle[];working:boolean;action:Action}){
 const [name,setName]=useState('');
 return <section className="sw-card"><h2>{t('Trusted circles')} ({circles.length}/3)</h2>
  {circles.map(c=><CircleEditor key={c.id+JSON.stringify(c)} circle={c} working={working} action={action}/>)}
  {circles.length<3&&<form className="sw-form" onSubmit={e=>{e.preventDefault();void action(async()=>{await api('circles','POST',{name});setName('')})}}><label>{t('Circle name')}<input maxLength={80} required value={name} onChange={e=>setName(e.target.value)}/></label><button className="sw-primary" disabled={working||!name.trim()}>{t('Create circle')}</button></form>}
 </section>
}
