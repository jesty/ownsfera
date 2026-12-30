import React,{useEffect,useId,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {FlatIcon} from '../../components/flat-icon';
import {api} from '../../api/client';
import {t} from '../../shared/i18n';
import type {Circle,Visibility} from '../../../src/shared/circles';
import type {Post} from '../../model/types';

type Props={post:Post;circles:Circle[];reload:()=>Promise<void>;onOpen?:(open:boolean)=>void;disabled?:boolean};
export function PublicationVisibilityControl({post,circles,reload,onOpen,disabled}:Props){
 const current:Visibility=post.visibility||{kind:'public'};
 const [draft,setDraft]=useState<Visibility>(current),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [open,setOpen]=useState(false);
 const dialog=useRef<HTMLDialogElement>(null),id=useId();
 const label=current.kind==='public'?t('Public'):current.kind==='private'?t('Only me'):circles.filter(c=>current.circleIds.includes(c.id)).map(c=>c.name).join(', ')||t('Trusted circles');
 const selected=draft.kind==='circles'?draft.circleIds:[];
 const changed=draft.kind!==current.kind||(draft.kind==='circles'&&current.kind==='circles'&&(selected.length!==current.circleIds.length||selected.some(v=>!current.circleIds.includes(v))));
 const valid=draft.kind!=='circles'||selected.length>0&&selected.every(v=>circles.some(c=>c.id===v));
 const close=()=>{setOpen(false);onOpen?.(false)};
 useEffect(()=>{if(!open)return;const node=dialog.current;if(node&&!node.open){if(typeof node.showModal==='function')node.showModal();else node.setAttribute('open','')}},[open]);
 async function save(){
  if(!valid||!changed||busy)return;
  setBusy(true);setError('');
  try{await api('posts/'+post.id+'/visibility','PUT',{visibility:draft});close();await reload()}
  catch(e){setError(t(e instanceof Error?e.message:'Could not save visibility'))}
  finally{setBusy(false)}
 }
 return <span className="sw-visibility-control" onClick={e=>e.stopPropagation()}>
  <button type="button" className="sw-share-button" data-visibility={current.kind} aria-label={t('Change visibility')+' · '+label} title={(post.maskedVariant||post.maskedImages?.length)?t(post.type==='story'?'Masked stories must remain public':'Masked publications must remain public'):t('Change visibility')+' · '+label} disabled={disabled||busy||!!post.maskedVariant||!!post.maskedImages?.length} onClick={()=>{setDraft(current.kind==='circles'?{kind:'circles',circleIds:current.circleIds.filter(v=>circles.some(c=>c.id===v))}:current);setError('');setOpen(true);onOpen?.(true)}}><FlatIcon name={current.kind}/></button>
  {open&&createPortal(<dialog ref={dialog} className="sw-sensitive-dialog sw-visibility-dialog" aria-labelledby={id} onClose={close} onCancel={e=>{e.preventDefault();if(!busy)close()}} onClick={e=>e.stopPropagation()}>
   <h2 id={id}>{t('Change visibility')}</h2>
   <fieldset disabled={busy}>
    <label><input type="radio" name={id} checked={draft.kind==='public'} onChange={()=>setDraft({kind:'public'})}/><FlatIcon name="public"/>{t('Public')}</label>
    <label><input type="radio" name={id} checked={draft.kind==='private'} onChange={()=>setDraft({kind:'private'})}/><FlatIcon name="private"/>{t('Only me')}</label>
    {circles.length>0&&<><label><input type="radio" name={id} checked={draft.kind==='circles'} onChange={()=>setDraft({kind:'circles',circleIds:current.kind==='circles'?current.circleIds.filter(v=>circles.some(c=>c.id===v)):[]})}/><FlatIcon name="circles"/>{t('Trusted circles')}</label>
     {draft.kind==='circles'&&circles.map(c=><label className="sw-visibility-circle" key={c.id}><input type="checkbox" checked={selected.includes(c.id)} onChange={()=>setDraft({kind:'circles',circleIds:selected.includes(c.id)?selected.filter(v=>v!==c.id):[...selected,c.id]})}/>{c.name}</label>)}</>}
   </fieldset>
   {current.kind==='public'&&draft.kind!=='public'&&<p>{t('Changing visibility does not remove copies already shared.')}</p>}
   {current.kind!=='public'&&draft.kind==='public'&&<p>{t('This publication will be visible to everyone.')}</p>}
   {post.adProviderId&&draft.kind!=='public'&&<p>{t('The ad provider will be removed from this publication.')}</p>}
   {error&&<p role="alert" className="sw-error">{error}</p>}
   <div className="sw-visibility-actions"><button type="button" disabled={busy} onClick={close}>{t('Cancel')}</button><button type="button" className="sw-primary" disabled={busy||!changed||!valid} onClick={()=>void save()}>{t('Save')}</button></div>
  </dialog>,document.body)}
 </span>;
}
