import React,{useId,useRef,useState} from 'react';
import {api} from '../../api/client';
import {t} from '../../shared/i18n';
import type {Circle,Visibility} from '../../../src/shared/circles';
import type {Post} from '../../model/types';

export function VisibilityIcon({kind}:{kind:Visibility['kind']}){
 return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
  {kind==='circles'?<circle cx="12" cy="12" r="8"/>:kind==='private'?<><path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.2A10.7 10.7 0 0 1 12 5c6 0 10 7 10 7a15 15 0 0 1-3.1 3.8M6.3 6.3C3.6 8.3 2 12 2 12s4 7 10 7a10 10 0 0 0 4.1-.9"/></>:<><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></>}
 </svg>;
}
type Props={post:Post;circles:Circle[];reload:()=>Promise<void>;onOpen?:(open:boolean)=>void;disabled?:boolean};
export function PublicationVisibilityControl({post,circles,reload,onOpen,disabled}:Props){
 const current:Visibility=post.visibility||{kind:'public'};
 const [draft,setDraft]=useState<Visibility>(current),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const dialog=useRef<HTMLDialogElement>(null),id=useId();
 const label=current.kind==='public'?t('Public'):current.kind==='private'?t('Only me'):circles.filter(c=>current.circleIds.includes(c.id)).map(c=>c.name).join(', ')||t('Trusted circles');
 const selected=draft.kind==='circles'?draft.circleIds:[];
 const changed=draft.kind!==current.kind||(draft.kind==='circles'&&current.kind==='circles'&&(selected.length!==current.circleIds.length||selected.some(v=>!current.circleIds.includes(v))));
 const valid=draft.kind!=='circles'||selected.length>0&&selected.every(v=>circles.some(c=>c.id===v));
 const close=()=>{dialog.current?.close();onOpen?.(false)};
 async function save(){
  if(!valid||!changed||busy)return;
  setBusy(true);setError('');
  try{await api('posts/'+post.id+'/visibility','PUT',{visibility:draft});close();await reload()}
  catch(e){setError(t(e instanceof Error?e.message:'Could not save visibility'))}
  finally{setBusy(false)}
 }
 return <span className="sw-visibility-control" onClick={e=>e.stopPropagation()}>
  <button type="button" className="sw-share-button" data-visibility={current.kind} aria-label={t('Change visibility')+' · '+label} title={post.maskedVariant?t('Masked stories must remain public'):t('Change visibility')+' · '+label} disabled={disabled||busy||!!post.maskedVariant} onClick={()=>{setDraft(current.kind==='circles'?{kind:'circles',circleIds:current.circleIds.filter(v=>circles.some(c=>c.id===v))}:current);setError('');dialog.current?.showModal();onOpen?.(true)}}><VisibilityIcon kind={current.kind}/></button>
  <dialog ref={dialog} className="sw-sensitive-dialog sw-visibility-dialog" aria-labelledby={id} onClose={()=>onOpen?.(false)} onCancel={e=>{if(busy)e.preventDefault()}}>
   <h2 id={id}>{t('Change visibility')}</h2>
   <fieldset disabled={busy}>
    <label><input type="radio" name={id} checked={draft.kind==='public'} onChange={()=>setDraft({kind:'public'})}/><VisibilityIcon kind="public"/>{t('Public')}</label>
    <label><input type="radio" name={id} checked={draft.kind==='private'} onChange={()=>setDraft({kind:'private'})}/><VisibilityIcon kind="private"/>{t('Only me')}</label>
    {circles.length>0&&<><label><input type="radio" name={id} checked={draft.kind==='circles'} onChange={()=>setDraft({kind:'circles',circleIds:current.kind==='circles'?current.circleIds.filter(v=>circles.some(c=>c.id===v)):[]})}/><VisibilityIcon kind="circles"/>{t('Trusted circles')}</label>
     {draft.kind==='circles'&&circles.map(c=><label className="sw-visibility-circle" key={c.id}><input type="checkbox" checked={selected.includes(c.id)} onChange={()=>setDraft({kind:'circles',circleIds:selected.includes(c.id)?selected.filter(v=>v!==c.id):[...selected,c.id]})}/>{c.name}</label>)}</>}
   </fieldset>
   {current.kind==='public'&&draft.kind!=='public'&&<p>{t('Changing visibility does not remove copies already shared.')}</p>}
   {current.kind!=='public'&&draft.kind==='public'&&<p>{t('This publication will be visible to everyone.')}</p>}
   {post.adProviderId&&draft.kind!=='public'&&<p>{t('The ad provider will be removed from this publication.')}</p>}
   {error&&<p role="alert" className="sw-error">{error}</p>}
   <div className="sw-visibility-actions"><button type="button" disabled={busy} onClick={close}>{t('Cancel')}</button><button type="button" className="sw-primary" disabled={busy||!changed||!valid} onClick={()=>void save()}>{t('Save')}</button></div>
  </dialog>
 </span>;
}
