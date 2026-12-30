import {FlatIcon} from './components/flat-icon';
import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {commentPolicy,type CommentPolicy} from '../src/shared/comment-policy';
export type CommentTarget={publicNotice?:boolean;post?:string;feed?:string;item?:string;count?:number;readOnly:boolean;title:string};
type Comment={id:string;text:string;createdAt:string;author:{name:string;profile?:string}|null};
type Result={comments:Comment[];total?:number;hasMore?:boolean;policy?:CommentPolicy;id?:string;token?:string};
type Api=<T=any>(path:string,method?:string,body?:unknown)=>Promise<T>;
type Translate=(s:string)=>string;
export function CommentButton({onClick,count,t}:{onClick:()=>void;count?:number;t:Translate}){
 return <button type="button" className="sw-share-button sw-comment-button" onClick={onClick} aria-label={t('Comments')+(count===undefined?'':' '+count)} title={t('Comments')}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true"><path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5H4l1.5-4A8.5 8.5 0 1 1 21 11.5Z"/></svg>{count!==undefined&&<span>{count}</span>}</button>
}
export function publicationMenuPosition(anchor:{right:number;top:number;bottom:number},menu:{width:number;height:number},viewport:{width:number;height:number}){
 const margin=8,gap=6;
 const below=Math.max(0,Math.min(viewport.height-2*margin,viewport.height-margin-anchor.bottom-gap));
 const above=Math.max(0,Math.min(viewport.height-2*margin,anchor.top-gap-margin));
 const useAbove=menu.height>below&&above>below;
 const maxHeight=useAbove?above:below;
 const height=Math.min(menu.height,maxHeight);
 return {left:Math.max(margin,Math.min(anchor.right-menu.width,viewport.width-menu.width-margin)),top:Math.max(margin,Math.min(useAbove?anchor.top-gap-height:anchor.bottom+gap,viewport.height-margin-height)),maxHeight};
}
export function PublicationMenu({policy,onPolicy,onEdit,onDelete,onOpen,t}:{policy?:CommentPolicy;onPolicy:(p:CommentPolicy)=>Promise<void>;onEdit?:()=>void;onDelete:()=>Promise<void>;onOpen?:(open:boolean)=>void;t:Translate}){
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[value,setValue]=useState(commentPolicy(policy));
 const anchor=useRef<HTMLButtonElement>(null),dropdown=useRef<HTMLDivElement>(null);
 const [position,setPosition]=useState({left:8,top:8,maxHeight:0});
 useEffect(()=>setValue(commentPolicy(policy)),[policy]);
 const toggle=(v:boolean)=>{setOpen(v);onOpen?.(v)};
 useEffect(()=>{if(!open)return;const close=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.stopPropagation();toggle(false)}};window.addEventListener('keydown',close,true);return()=>window.removeEventListener('keydown',close,true)},[open]);
 useLayoutEffect(()=>{
  if(!open)return;
  const place=()=>{
   const r=anchor.current?.getBoundingClientRect(),p=dropdown.current;
   if(!r||!p)return;
   setPosition(publicationMenuPosition(r,{width:p.offsetWidth,height:p.scrollHeight+p.offsetHeight-p.clientHeight},{width:window.innerWidth,height:window.innerHeight}));
  };
  place();
  window.addEventListener('resize',place);
  window.addEventListener('scroll',place,true);
  return()=>{window.removeEventListener('resize',place);window.removeEventListener('scroll',place,true)};
 },[open,error]);
 const change=async(p:CommentPolicy)=>{setBusy(true);setError('');try{await onPolicy(p);setValue(p)}catch(e){setError((e as Error).message)}finally{setBusy(false)}};
 return <div className="sw-publication-menu"><button ref={anchor} type="button" className="sw-publication-more" aria-label={t('Publication options')} aria-expanded={open} onClick={()=>toggle(!open)}>⋯</button>{open&&createPortal(<><button className="sw-menu-dismiss sw-publication-dismiss" type="button" aria-label={t('Close')} onClick={e=>{e.stopPropagation();toggle(false)}}/><div ref={dropdown} className="sw-publication-dropdown" style={position} onClick={e=>e.stopPropagation()}><label><input type="checkbox" checked={value.disabled} disabled={busy} onChange={e=>void change({...value,disabled:e.target.checked})}/>{t('Disable comments')}</label><label><input type="checkbox" checked={value.anonymousBlocked} disabled={busy} onChange={e=>void change({...value,anonymousBlocked:e.target.checked})}/>{t('Block anonymous comments')}</label><label><input type="checkbox" checked={!!value.reactionsDisabled} disabled={busy} onChange={e=>void change({...value,reactionsDisabled:e.target.checked})}/>{t('Disable reactions')}</label>{onEdit&&<button type="button" disabled={busy} onClick={e=>{e.stopPropagation();toggle(false);onEdit()}}><FlatIcon name="pencil" size={19}/> {t('Edit publication')}</button>}<button type="button" className="sw-danger" disabled={busy} onClick={async()=>{if(!window.confirm(t('Delete this publication?')))return;setBusy(true);try{await onDelete();toggle(false)}catch(e){setError((e as Error).message)}finally{setBusy(false)}}}><FlatIcon name="delete" size={19}/> {t('Delete publication')}</button>{error&&<p role="alert">{t(error)}</p>}</div></>,document.body)}</div>
}
function tokenKey(post:string,id:string,profile:string){return 'sw-comment-token:'+profile+':'+post+':'+id}
function tokenFor(post:string,id:string,profile:string){try{return localStorage.getItem(tokenKey(post,id,profile))||undefined}catch{return undefined}}
export function CommentsPanel({target,api,profile,close,t,onCount,inline=false}:{inline?:boolean;target:CommentTarget;api:Api;profile:string;close:()=>void;t:Translate;onCount:(count:number)=>void}){
 const [items,setItems]=useState<Comment[]>([]),[policy,setPolicy]=useState(commentPolicy(undefined)),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[text,setText]=useState('');
 const post=target.post||'';
 const [total,setTotal]=useState(0),[more,setMore]=useState(false);
 const accept=(r:Result)=>{setItems(r.comments);setTotal(r.total??r.comments.length);setMore(!!r.hasMore);setPolicy(commentPolicy(r.policy));onCount(r.total??r.comments.length)};
 const loadMore=async()=>{setBusy(true);try{const r=await api<Result>('comments','POST',{operation:'list',post,limit:30,offset:items.length});setItems(old=>[...old,...r.comments.filter(c=>!old.some(o=>o.id===c.id))]);setTotal(r.total??r.comments.length);setMore(!!r.hasMore);onCount(r.total??r.comments.length)}catch(e){setError((e as Error).message)}finally{setBusy(false)}};
 useEffect(()=>{let active=true;setLoading(true);setError('');setItems([]);api<Result>('comments','POST',target.readOnly?{operation:'external',feed:target.feed,item:target.item}:{operation:'list',post,limit:30,offset:0}).then(r=>{if(!active)return;accept(r)}).catch(e=>{if(active)setError(e.message)}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[target.post,target.feed,target.item,target.readOnly]);
 useEffect(()=>{if(inline)return;const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.stopPropagation();close()}};window.addEventListener('keydown',key,true);return()=>window.removeEventListener('keydown',key,true)},[close,inline]);
 const owner=!!post&&post.startsWith(profile+'post/');
 const mutate=async(input:Record<string,unknown>)=>{setBusy(true);setError('');try{const r=await api<Result>('comments','POST',{post,...input});accept(r);if(r.id&&r.token){try{localStorage.setItem(tokenKey(post,r.id,profile),r.token)}catch{setError(t('Anonymous deletion token could not be saved'))}}if(input.operation==='add')setText('');if(input.operation==='delete'&&typeof input.comment==='string'){try{localStorage.removeItem(tokenKey(post,input.comment,profile))}catch{}}}catch(e){setError((e as Error).message)}finally{setBusy(false)}};
 return <div className={inline?"sw-comments-inline":"sw-comments-overlay"} onMouseDown={e=>{if(!inline&&e.target===e.currentTarget)close()}}><section className="sw-comments-panel" role={inline?"region":"dialog"} aria-modal={inline?undefined:true} aria-label={t('Comments')}><header><h2>{t('Comments')}{!loading?' · '+total:''}</h2>{!inline&&<button type="button" onClick={close} aria-label={t('Close')}>✕</button>}</header>{target.publicNotice&&<p className="sw-comment-public-notice">{t('Comments are public.')}</p>}<div className="sw-comments-list">{loading?<p role="status">{t('Loading comments…')}</p>:!items.length&&!error?<p>{t('No comments yet')}</p>:items.map(c=><article key={c.id}><div className="sw-comment-meta"><strong>{c.author?.name||t('Anonymous')}</strong><time dateTime={c.createdAt}>{new Date(c.createdAt).toLocaleString()}</time></div><p>{c.text}</p>{!target.readOnly&&(owner||c.author?.profile===profile||tokenFor(post,c.id,profile))&&<button type="button" className="sw-comment-delete" aria-label={t('Delete')} title={t('Delete')} disabled={busy} onClick={()=>{if(window.confirm(t('Delete this comment?')))void mutate({operation:'delete',comment:c.id,token:tokenFor(post,c.id,profile)})}}>×</button>}</article>)}{more&&<button type="button" className="sw-secondary" disabled={busy} onClick={()=>void loadMore()}>{t('Load more')}</button>}</div>{error&&<p className="sw-warning" role="alert">{t(error)}</p>}{target.readOnly?<p>{t('Read-only comments')}</p>:policy.disabled?<p>{t('Comments disabled')}</p>:!loading&&<form onSubmit={e=>{e.preventDefault();if(text.trim())void mutate({operation:'add',text,anonymous:false})}}><textarea maxLength={2000} rows={2} placeholder={t('Write a comment…')} aria-label={t('Write a comment…')} value={text} onChange={e=>setText(e.target.value)}/><button type="submit" className="sw-primary" disabled={busy||!text.trim()}>{t('Send comment')}</button></form>}</section></div>
}
