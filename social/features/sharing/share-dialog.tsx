import React,{useState,useRef,useEffect} from 'react';
import {t} from '../../shared/i18n';
import {MessageIcon} from '../../messages';
import {shareText,shareDestinations,type SharePost} from '../../../src/shared/post-share';
export function ShareButton({onClick}:{onClick:()=>void}){
 return <button type="button" className="sw-share-button" onClick={onClick} aria-label={t('Share')} title={t('Share')}><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 10.5 6.8-4M8.6 13.5l6.8 4"/></svg></button>
}
export function ShareDialog({post,close,onCreate,onChat}:{post:SharePost;close:()=>void;onCreate:(kind:'post'|'story')=>void;onChat?:()=>void}){
 const [copied,setCopied]=useState(false),[showAll,setShowAll]=useState(false),[sharing,setSharing]=useState(false);
 const seeAll=async()=>{if(sharing)return;if(typeof navigator.share==='function'){setSharing(true);try{await navigator.share({title:post.title,text:post.title,url:post.url});close();return}catch(e){if((e as Error).name==='AbortError')return}finally{setSharing(false)}}setShowAll(true)};
 const textBox=useRef<HTMLTextAreaElement>(null);
 const dialog=useRef<HTMLDivElement>(null);
 useEffect(()=>{const previous=document.activeElement as HTMLElement|null;dialog.current?.focus();return ()=>previous?.focus()},[]);
 const copy=async()=>{try{await navigator.clipboard.writeText(shareText(post));setCopied(true)}catch{textBox.current?.focus();textBox.current?.select();try{setCopied(document.execCommand('copy'))}catch{}}};
 return <div className="sw-create-overlay sw-share-overlay" onMouseDown={e=>{if(e.target===e.currentTarget)close()}}>
  <div ref={dialog} tabIndex={-1} className="sw-create-dialog sw-share-dialog" role="dialog" aria-modal="true" aria-labelledby="sw-share-title" onKeyDown={e=>{if(e.key==='Escape')close();if(e.key==='Tab'){const elements=Array.from(dialog.current?.querySelectorAll<HTMLElement>('button,a[href],textarea')||[]);if(e.shiftKey&&document.activeElement===elements[0]){e.preventDefault();elements.at(-1)?.focus()}else if(!e.shiftKey&&document.activeElement===elements.at(-1)){e.preventDefault();elements[0]?.focus()}}}}>
   <div className="sw-row-between"><h2 id="sw-share-title">{t('Share post')}</h2><button className="sw-create-close" onClick={close} aria-label={t('Close')}>✕</button></div>
   <p className="sw-share-title">{post.title}</p>
   {!showAll?<div className="sw-share-choices">
    {onChat&&<button type="button" className="sw-create-option" onClick={onChat}><span className="sw-create-option-icon"><MessageIcon/></span><strong>{t('Send in chat')}</strong></button>}
    <button type="button" className="sw-create-option" onClick={()=>onCreate('post')}><span className="sw-create-option-icon"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7M16 3l5 5M10 14l-1 1 1-5L18 2l4 4-8 8z"/></svg></span><strong>{t('Create a post')}</strong></button>
    <button type="button" className="sw-create-option" onClick={()=>onCreate('story')}><span className="sw-create-option-icon"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="2" width="14" height="20" rx="3"/><path d="M8 5h8M8 19h8"/><circle cx="12" cy="11" r="2"/></svg></span><strong>{t('Create a story')}</strong></button>
    <button type="button" className="sw-create-option" disabled={sharing} onClick={()=>void seeAll()}><span className="sw-create-option-icon"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 10.5 6.8-4M8.6 13.5l6.8 4"/></svg></span><strong>{t('See all')}</strong></button>
   </div>:<>
   <button type="button" className="sw-secondary" onClick={()=>setShowAll(false)}>{t('Back')}</button>
   <div className="sw-share-destinations">
    {shareDestinations(post).map(d=><a key={d.name} href={d.href} target="_blank" rel="noopener noreferrer">{d.name} ↗</a>)}
   </div>
   <label className="sw-share-copy-label">{t('Text and link')}<textarea ref={textBox} readOnly rows={3} value={shareText(post)}/></label>
   <button type="button" className="sw-secondary" onClick={()=>void copy()}>{t('Copy text and link')}</button>
   {copied&&<p role="status">{t('Copied to clipboard')}</p>}
   <p className="sw-hint">{t('For Instagram and TikTok, copy the text and link, then create a post in the platform. Media uploads may be required.')}</p>
   <div className="sw-share-destinations"><a href="https://www.tiktok.com/upload" target="_blank" rel="noopener noreferrer">TikTok ↗</a><a href="https://www.instagram.com/" target="_blank" rel="noopener noreferrer">Instagram ↗</a></div>
   {post.image&&<a href={post.image} target="_blank" rel="noopener noreferrer">{t('Open original media')} ↗</a>}
   </>}
  </div>
 </div>;
}
