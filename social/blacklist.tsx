import React,{useEffect,useState} from 'react';
type Source={id:string;name:string;url:string;kind:'feed'|'search'};
type Target={id:string;name:string;rules:string[];sources:Source[]};
type T=(s:string)=>string;
const headers=()=>({'Content-Type':'application/json','X-Ownsfera-Profile':window.__VW_ACCOUNT_ID__||''});
export async function blacklistRequest(path:string,method='GET',body?:unknown){
 if(method!=='GET'&&!window.__VW_GUEST_MODE__&&!window.__VW_DEMO__){const fn=(window as Window & {SW_confirmSensitive?:()=>Promise<void>}).SW_confirmSensitive;if(!fn)throw Error('Passkey confirmation unavailable');await fn()}
 const r=await fetch(path,{method,headers:headers(),body:body===undefined?undefined:JSON.stringify(body),cache:'no-store'});const d=await r.json();if(!r.ok)throw Error(d.error||'Request failed');return d;
}
function Rules({rules,editable,t,save}:{rules:string[];editable:boolean;t:T;save:(rules:string[])=>Promise<void>}){
 const [draft,setDraft]=useState<string[]>(rules),[entry,setEntry]=useState(''),[editing,setEditing]=useState<number|null>(null),[editValue,setEditValue]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState(false);
 useEffect(()=>{setDraft(rules);setEditing(null);setEntry('')},[rules]);
 const dirty=JSON.stringify(draft)!==JSON.stringify(rules);
 const change=(next:string[])=>{setDraft(next);setSaved(false);setError('')};
 const add=()=>{const value=entry.trim();if(!value||draft.includes(value)||draft.length>=200)return;change([...draft,value]);setEntry('')};
 const edit=()=>{if(editing===null||!editValue.trim())return;const value=editValue.trim();change([...new Set(draft.map((r,i)=>i===editing?value:r))]);setEditing(null)};
 const submit=async(e:React.FormEvent)=>{e.preventDefault();if(!editable||busy||!dirty||editing!==null)return;setBusy(true);setError('');setSaved(false);try{await save(draft);setSaved(true)}catch(e){setError((e as Error).message)}finally{setBusy(false)}};
 return <form className="sw-form sw-blacklist-form" onSubmit={submit}>
  <strong>{t('Blocked URLs and domains')}</strong>
  {!draft.length&&<p className="sw-hint">{t('No blocked URLs or domains')}</p>}
  {!!draft.length&&<ul className="sw-blacklist-rules">{draft.map((rule,index)=><li className="sw-blacklist-row" key={rule}>
   {editing===index?<><input aria-label={t('Edit rule')} value={editValue} disabled={busy} onChange={e=>setEditValue(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();edit()}else if(e.key==='Escape'){e.preventDefault();setEditing(null)}}}/><button type="button" className="sw-secondary" disabled={busy||!editValue.trim()} onClick={edit}>{t('Save')}</button><button type="button" className="sw-secondary" onClick={()=>setEditing(null)}>{t('Cancel')}</button></>:<>
    <span className="sw-blacklist-rule">{rule}</span>{editable&&<div className="sw-blacklist-actions"><button type="button" className="sw-blacklist-icon" aria-label={t('Edit')+' '+rule} title={t('Edit')} disabled={busy||editing!==null} onClick={()=>{setEditing(index);setEditValue(rule)}}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m15 4 5 5M4 20l5-1L21 7a2 2 0 0 0-5-5L4 14z"/></svg></button><button type="button" className="sw-blacklist-icon" title={t('Remove')} aria-label={t('Remove')+' '+rule} disabled={busy||editing!==null} onClick={()=>change(draft.filter((_,i)=>i!==index))}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M5 5l14 14M19 5 5 19"/></svg></button></div>}</>}
  </li>)}</ul>}
  {editable&&<div className="sw-blacklist-add"><input type="text" aria-label={t('Add rule')} placeholder="example.com" value={entry} disabled={busy||editing!==null} onChange={e=>setEntry(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();add()}}}/><button type="button" className="sw-secondary" onClick={add} disabled={busy||editing!==null||!entry.trim()||draft.includes(entry.trim())||draft.length>=200}>{t('Add rule')}</button></div>}
  <p className="sw-hint">{t('Use * as a wildcard. A domain also blocks its subdomains.')}</p>
  {!editable&&<p>{t('Managed by the family administrator')}</p>}{error&&<p className="sw-error" role="alert">{t(error)}</p>}{saved&&<p role="status">{t('Settings saved')}</p>}{editable&&<button type="submit" className="sw-primary" disabled={busy||!dirty||editing!==null}>{t('Save blacklist')}</button>}
 </form>;
}
export default function Blacklist({t}:{t:T}){
 const [personal,setPersonal]=useState<{rules:string[];editable:boolean}|null>(null),[targets,setTargets]=useState<Target[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const admin=Boolean((window as Window & {__VW_INSTANCE_ADMIN__?:boolean}).__VW_INSTANCE_ADMIN__);
 const load=async()=>{setPersonal(await blacklistRequest('/api/blacklist'));if(admin)setTargets((await blacklistRequest('/api/family/controls')).profiles)};
 useEffect(()=>{void load().catch(e=>setError(e.message))},[admin]);
 async function remove(p:Target,s:Source){if(!confirm(t('Remove this followed source?')))return;setBusy(true);setError('');try{await blacklistRequest('/api/family/controls','DELETE',{profileId:p.id,id:s.id,kind:s.kind});await load()}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 return <div>{error&&<p className="sw-error" role="alert">{t(error)}</p>}<section className="sw-card"><h2>{t('Current profile blacklist')}</h2>{personal&&<Rules rules={personal.rules} editable={personal.editable} t={t} save={async rules=>{const d=await blacklistRequest('/api/blacklist','PUT',{rules});setPersonal({...personal,rules:d.rules});if(admin)await load()}}/>}</section>{admin&&<><h2>{t('Parental controls')}</h2>{targets.length===0&&<p>{t('No minor profiles')}</p>}{targets.map(p=><section className="sw-card" key={p.id}><h2>{p.name}</h2><Rules rules={p.rules} editable t={t} save={async rules=>{await blacklistRequest('/api/family/controls','PUT',{profileId:p.id,rules});await load()}}/><h3>{t('Followed')}</h3>{p.sources.length===0&&<p>{t('No followed sources')}</p>}{p.sources.map(s=><div key={s.kind+':'+s.id} className="sw-family-row"><div style={{minWidth:0,overflowWrap:'anywhere'}}><strong>{s.name}</strong><small style={{display:'block'}}>{s.url}</small></div><button className="sw-secondary" disabled={busy} onClick={()=>void remove(p,s)}>{t('Remove')}</button></div>)}</section>)}</>}</div>;
}
