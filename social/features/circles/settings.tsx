import React,{useEffect,useState} from 'react';
import {api} from '../../api/client';
import {t} from '../../shared/i18n';
import type {SocialPerson} from '../../model/types';
import type {Circle} from '../../../src/shared/circles';
export type CircleAction=(fn:()=>Promise<unknown>)=>Promise<void>;

function CircleEditor({circle,working,action,done}:{circle:Circle;working:boolean;action:CircleAction;done:()=>void}){
 const [name,setName]=useState(circle.name),[members,setMembers]=useState(circle.members);
 const [followers,setFollowers]=useState<SocialPerson[]>([]),[total,setTotal]=useState(0),[busy,setBusy]=useState(true),[error,setError]=useState(''),[query,setQuery]=useState('');
 async function load(offset:number){
  setBusy(true);setError('');
  try{const result=await api<{profiles:SocialPerson[];total:number}>('followers?offset='+offset);setFollowers(old=>offset?[...old,...result.profiles]:result.profiles);setTotal(result.total)}
  catch(e){setError((e as Error).message)}finally{setBusy(false)}
 }
 useEffect(()=>{void load(0)},[]);
 const known=new Map(followers.map(p=>[p.url,p]));
 const current=Array.from(new Set([...circle.members,...followers.map(p=>p.url)]));
 return <form className="sw-form sw-card sw-circle-editor" onSubmit={e=>{e.preventDefault();void action(async()=>{await api('circles/'+circle.id,'PUT',{name,members});done()})}}>
  <label>{t('Circle name')}<input maxLength={80} required value={name} onChange={e=>setName(e.target.value)}/></label>
  <h3>{t('Followers')}</h3>
  <input type="search" aria-label={t('Search by name or URL')} placeholder={t('Search by name or URL')} value={query} onChange={e=>setQuery(e.target.value)}/>
  {current.filter(url=>(known.get(url)?.name||url).toLowerCase().includes(query.toLowerCase())).map(url=><label key={url} className="sw-adv-option sw-circle-member"><input type="checkbox" checked={members.includes(url)} disabled={working||members.length>=500&&!members.includes(url)} onChange={e=>setMembers(old=>e.target.checked?[...old,url]:old.filter(v=>v!==url))}/><span>{known.get(url)?.name||url}</span></label>)}
  {busy&&<p role="status">{t('Loading…')}</p>}
  {error&&<p role="alert">{t(error)}</p>}
  {!busy&&!error&&!current.length&&<p>{t('No followers')}</p>}
  {!busy&&(followers.length<total||error)&&<button type="button" className="sw-secondary" onClick={()=>void load(followers.length)}>{t(error?'Retry':'Load more')}</button>}
  <div className="sw-choice"><button className="sw-primary" disabled={working}>{t('Save')}</button><button type="button" className="sw-secondary" disabled={working} onClick={done}>{t('Cancel')}</button></div>
 </form>
}

export function CircleSettings({circles,working,action}:{circles:Circle[];working:boolean;action:CircleAction}){
 const [name,setName]=useState(''),[editing,setEditing]=useState<string|null>(null);
 const circle=circles.find(c=>c.id===editing);
 if(circle)return <CircleEditor key={circle.id} circle={circle} working={working} action={action} done={()=>setEditing(null)}/>;
 return <section className="sw-card sw-circle-list"><h2>{t('Trusted circles')} ({circles.length}/3)</h2>
  {circles.map(c=><div key={c.id} className="sw-source"><span><b>{c.name}</b></span><div className="sw-choice"><button type="button" className="sw-secondary" disabled={working} onClick={()=>setEditing(c.id)}>{t('Edit')}</button><button type="button" className="sw-secondary" disabled={working} onClick={()=>{if(window.confirm(t('Delete this circle?')))void action(()=>api('circles/'+c.id,'DELETE'))}}>{t('Delete')}</button></div></div>)}
  {circles.length<3&&<form className="sw-form" onSubmit={e=>{e.preventDefault();void action(async()=>{await api('circles','POST',{name});setName('')})}}><label>{t('Circle name')}<input maxLength={80} required value={name} onChange={e=>setName(e.target.value)}/></label><button className="sw-primary" disabled={working||!name.trim()}>{t('Create circle')}</button></form>}
 </section>
}
