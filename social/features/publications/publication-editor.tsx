import React,{useEffect,useMemo,useState,type FormEvent} from 'react';
import {api} from '../../api/client';
import type {Post} from '../../model/types';
import {t} from '../../shared/i18n';
import {StoryComposer} from '../../publication-editor';
import {defaultStoryDesign,type StoryDesign} from '../../../src/shared/publication-design';

/** Edits authored content without re-uploading published media or exposing protected originals. */
export function PublicationEditor({post,onClose,onSaved}:{post:Post;onClose:()=>void;onSaved:()=>Promise<void>}){
 const [title,setTitle]=useState(post.title),[text,setText]=useState(post.text),[link,setLink]=useState(post.link||'');
 const [design,setDesign]=useState<StoryDesign>(post.storyDesign||defaultStoryDesign());
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!busy){e.stopPropagation();onClose()}};window.addEventListener('keydown',onKey,true);return()=>window.removeEventListener('keydown',onKey,true)},[busy,onClose]);
 const originalDesign=post.storyDesign||defaultStoryDesign();
 const designChanged=post.type==='story'&&JSON.stringify(design)!==JSON.stringify(originalDesign);
 const existingMedia=useMemo(()=>post.image?new File([],post.mediaKind==='video'?'existing.mp4':'existing.webp',{type:post.mediaKind==='video'?'video/mp4':'image/webp'}):null,[post.image,post.mediaKind]);
 const changed=title.trim()!==post.title||text.trim()!==post.text||link.trim()!==(post.link||'')||designChanged;
 const save=async(e:FormEvent)=>{
  e.preventDefault();if(!changed||busy)return;
  setBusy(true);setError('');
  try{
   await api('posts/'+post.id,'PUT',{title,text,link:link||null,...(designChanged?{storyDesign:design}:{})});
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
    <p className="sw-hint">{t('Existing media stays unchanged when editing.')}</p>
    {error&&<p role="alert" className="sw-warning">{t(error)}</p>}
    <div className="sw-profile-editor-actions"><button type="button" className="sw-secondary" disabled={busy} onClick={onClose}>{t('Cancel')}</button><button type="submit" className="sw-primary" disabled={busy||!changed||(!title.trim()&&!text.trim()&&!post.image&&!link.trim()&&!design.layers.length)}>{busy?t('Saving…'):t('Save changes')}</button></div>
   </form>
  </section>
 </div>;
}
