import React,{useEffect,useMemo,useState,type FormEvent} from 'react';
import {api} from '../../api/client';
import {sameVisibility,type Circle,type Visibility} from '../../../src/shared/circles';
import type {Post} from '../../model/types';
import {t} from '../../shared/i18n';
import {StoryComposer} from '../../publication-editor';
import {defaultStoryDesign,type StoryDesign} from '../../../src/shared/publication-design';

/** Edits authored content without re-uploading media; unmasking requires an explicit opt-in. */
export function PublicationEditor({post,circles,onClose,onSaved}:{post:Post;circles?:Circle[];onClose:()=>void;onSaved:()=>Promise<void>}){
 const [title,setTitle]=useState(post.title),[text,setText]=useState(post.text),[link,setLink]=useState(post.link||'');
 const [design,setDesign]=useState<StoryDesign>(post.storyDesign||defaultStoryDesign());
 const current:Visibility=post.visibility||{kind:'public'};
 const [visibility,setVisibility]=useState<Visibility>(current);
 const selected=visibility.kind==='circles'?visibility.circleIds:[];
 const visibilityChanged=!sameVisibility(current,visibility);
 const makingPublic=current.kind!=='public'&&visibility.kind==='public';
 const [publicConfirmed,setPublicConfirmed]=useState(false);
 const validVisibility=(!makingPublic||publicConfirmed)&&(!visibilityChanged||visibility.kind!=='circles'||selected.length>0&&selected.every(v=>circles?.some(c=>c.id===v)));
 const masked=!!post.maskedVariant||!!post.maskedImages?.length;
 const canChangeVisibility=!!circles&&!masked;
 const canPublishUnmasked=!!circles&&masked&&current.kind==='public';
 const [unmaskedConfirmed,setUnmaskedConfirmed]=useState(false);
 const publishUnmasked=canPublishUnmasked&&unmaskedConfirmed;
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!busy){e.stopPropagation();onClose()}};window.addEventListener('keydown',onKey,true);return()=>window.removeEventListener('keydown',onKey,true)},[busy,onClose]);
 const originalDesign=post.storyDesign||defaultStoryDesign();
 const designChanged=post.type==='story'&&JSON.stringify(design)!==JSON.stringify(originalDesign);
 const existingMedia=useMemo(()=>post.image?new File([],post.mediaKind==='video'?'existing.mp4':'existing.webp',{type:post.mediaKind==='video'?'video/mp4':'image/webp'}):null,[post.image,post.mediaKind]);
 const changed=title.trim()!==post.title||text.trim()!==post.text||link.trim()!==(post.link||'')||designChanged||visibilityChanged||publishUnmasked;
 const save=async(e:FormEvent)=>{
  e.preventDefault();if(!changed||busy||!validVisibility)return;
  setBusy(true);setError('');
  try{
   await api('posts/'+post.id,'PUT',{title,text,link:link||null,...(designChanged?{storyDesign:design}:{}),...(visibilityChanged?{visibility}:{}),...(publishUnmasked?{publishUnmasked:true}:{})});
   await onSaved();onClose();
  }catch(e){setError((e as Error).message)}finally{setBusy(false)}
 };
 return <div className="sw-comments-overlay" onMouseDown={e=>{if(e.target===e.currentTarget&&!busy)onClose()}}>
  <section className="sw-comments-panel" role="dialog" aria-modal="true" aria-label={t('Edit publication')} style={{maxHeight:'90vh',overflowY:'auto',maxWidth:620}}>
   <header><h2>{t(post.type==='story'?'Edit story':'Edit post')}</h2><button type="button" disabled={busy} onClick={onClose} aria-label={t('Close')}>×</button></header>
   <form className="sw-form" onSubmit={e=>void save(e)}>
    {post.type==='story'&&<StoryComposer design={design} onChange={setDesign} file={existingMedia} preview={post.image} onRemove={()=>{}} lockedMedia link={link} circles={[]} publicAudience={false} t={t}/>}
    <label>{t('Title')}<input maxLength={200} value={title} onChange={e=>setTitle(e.target.value)}/></label>
    <label>{t('Your message')}<textarea rows={5} maxLength={5000} value={text} onChange={e=>setText(e.target.value)}/></label>
    <label>{t('Link URL')}<input type="url" value={link} onChange={e=>setLink(e.target.value)} placeholder="https://…"/></label>
    <fieldset style={{minWidth:0,width:"100%",boxSizing:"border-box",margin:0,padding:12,border:"1px solid var(--stroke)",borderRadius:10}}><legend>{t('Change visibility')}</legend>
    {canPublishUnmasked?<div role="group" style={{display:"grid",gap:12,minWidth:0}}>
     <p>{t('Public with masks')}</p>
     <label style={{display:"flex",alignItems:"center",gap:10,minWidth:0,wordBreak:"normal"}}><input type="checkbox" style={{width:20,minWidth:20,height:20,minHeight:20,flex:"0 0 20px",padding:0,margin:0}} disabled={busy} checked={unmaskedConfirmed} onChange={e=>setUnmaskedConfirmed(e.target.checked)}/>{t('Publish all photos without masks')}</label>
     <p className="sw-hint">{t('Everyone will be able to see and save the photos without privacy masks. Shared copies cannot be recalled.')}</p>
    </div>:!canChangeVisibility?<><p role="status">{t('Private publication media or feature unavailable')}</p><p>{t(masked?'Public with masks':current.kind==='public'?'Public':current.kind==='private'?'Only me':'Trusted circles')}</p></>:<div role="group" style={{display:"grid",gap:12,minWidth:0}}>
     <label style={{display:"flex",alignItems:"center",gap:10,minWidth:0,overflowWrap:"normal",wordBreak:"normal"}}><input style={{width:20,minWidth:20,height:20,minHeight:20,flex:"0 0 20px",padding:0,margin:0}} disabled={busy} type="radio" name="edit-visibility" checked={visibility.kind==='public'} onChange={()=>{setPublicConfirmed(false);setVisibility({kind:'public'})}}/>{t('Public')}</label>
     <label style={{display:"flex",alignItems:"center",gap:10,minWidth:0,overflowWrap:"normal",wordBreak:"normal"}}><input style={{width:20,minWidth:20,height:20,minHeight:20,flex:"0 0 20px",padding:0,margin:0}} disabled={busy} type="radio" name="edit-visibility" checked={visibility.kind==='private'} onChange={()=>setVisibility({kind:'private'})}/>{t('Only me')}</label>
     {!!circles?.length&&<label style={{display:"flex",alignItems:"center",gap:10,minWidth:0,overflowWrap:"normal",wordBreak:"normal"}}><input style={{width:20,minWidth:20,height:20,minHeight:20,flex:"0 0 20px",padding:0,margin:0}} disabled={busy} type="radio" name="edit-visibility" checked={visibility.kind==='circles'} onChange={()=>setVisibility({kind:'circles',circleIds:current.kind==='circles'?current.circleIds.filter(v=>circles.some(c=>c.id===v)):[]})}/>{t('Trusted circles')}</label>}
     {visibility.kind==='circles'&&circles?.map(c=><label key={c.id} style={{display:"flex",alignItems:"center",gap:10,minWidth:0,wordBreak:"normal"}}><input style={{width:20,minWidth:20,height:20,minHeight:20,flex:"0 0 20px",padding:0,margin:0}} disabled={busy} type="checkbox" checked={selected.includes(c.id)} onChange={()=>setVisibility({kind:'circles',circleIds:selected.includes(c.id)?selected.filter(v=>v!==c.id):[...selected,c.id]})}/>{c.name}</label>)}
     {current.kind==='public'&&visibility.kind!=='public'&&<p>{t('Changing visibility does not remove copies already shared.')}</p>}
     {makingPublic&&<label style={{display:"flex",alignItems:"center",gap:10,minWidth:0,wordBreak:"normal"}}><input type="checkbox" style={{width:20,minWidth:20,height:20,minHeight:20,flex:"0 0 20px",padding:0,margin:0}} disabled={busy} checked={publicConfirmed} onChange={e=>setPublicConfirmed(e.target.checked)}/>{t('This publication will be visible to everyone.')}</label>}
     {post.adProviderId&&visibility.kind!=='public'&&<p>{t('The ad provider will be removed from this publication.')}</p>}
    </div>}</fieldset>
    {!publishUnmasked&&<p className="sw-hint">{t('Existing media stays unchanged when editing.')}</p>}
    {error&&<p role="alert" className="sw-warning">{t(error)}</p>}
    <div className="sw-profile-editor-actions"><button type="button" className="sw-secondary" disabled={busy} onClick={onClose}>{t('Cancel')}</button><button type="submit" className="sw-primary" disabled={busy||!changed||!validVisibility||(!title.trim()&&!text.trim()&&!post.image&&!link.trim()&&!design.layers.length)}>{busy?t('Saving…'):t('Save changes')}</button></div>
   </form>
  </section>
 </div>;
}
