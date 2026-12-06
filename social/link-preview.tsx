import React,{useEffect,useState} from 'react';

type Preview={quote?:{author:string;authorUrl:string;avatar:string;publishedAt:string;kind:'post'|'story';ageRating?:number;adv?:boolean;aiGenerated?:boolean};url:string;title:string;description:string;image:string;host:string};
import {youtubeEmbed} from '../src/shared/story-embed';
export default function LinkPreview({url,t,compact=false,cardOnly=false,onOpen}:{url:string;t:(s:string)=>string;compact?:boolean;cardOnly?:boolean;onOpen?:(path:string)=>void}){
 const [preview,setPreview]=useState<Preview|null>(null);
 const [failed,setFailed]=useState(false);
 const embed=youtubeEmbed(url);
 useEffect(()=>{
  let active=true;setPreview(null);setFailed(false);
  try{
   const parsed=new URL(url);
   if(!['https:','http:'].includes(parsed.protocol))return;
  }catch{return}
  const controller=new AbortController();
  const delay=setTimeout(()=>{
   void fetch('/api/social/preview',{method:'POST',headers:{'Content-Type':'application/json','X-SecondWatch-Profile':(window as Window & {__VW_ACCOUNT_ID__?:string}).__VW_ACCOUNT_ID__||''},body:JSON.stringify({url}),signal:controller.signal})
    .then(async r=>{if(!r.ok)throw Error('preview unavailable');return await r.json() as Preview})
    .then(data=>{if(active)setPreview(data)})
    .catch(()=>{if(active)setFailed(true)});
  },250);
  return ()=>{active=false;clearTimeout(delay);controller.abort()};
 },[url]);
 if(!url)return null;
 try{const parsed=new URL(url);if(!['http:','https:'].includes(parsed.protocol))return null}catch{return null}
 const quote=preview?.quote;
 if(quote&&preview){
  const local=new URL(url).origin===location.origin,match=/^\/social\/u\/([a-f0-9]{40})\/post\/([a-f0-9-]{36})$/.exec(new URL(url).pathname);
  const detail=local&&match?'/social/post/u_'+match[1]+'/'+match[2]:null;
  return <a className={'sw-quote-card'+(compact?' sw-quote-compact':'')} href={detail||url} target={detail?undefined:'_blank'} rel="noopener noreferrer" onClick={e=>{e.stopPropagation();if(detail&&onOpen&&!e.metaKey&&!e.ctrlKey){e.preventDefault();onOpen(detail)}}}>
   <div className="sw-quote-heading"><span className="sw-quote-avatar">{quote.avatar?<img src={quote.avatar} alt="" loading="lazy" referrerPolicy="no-referrer" onError={e=>{e.currentTarget.style.display='none'}}/>:quote.author.slice(0,2).toUpperCase()}</span><span className="sw-quote-author"><strong>{quote.author}</strong><small>ownsfera{quote.publishedAt&&!Number.isNaN(Date.parse(quote.publishedAt))?' · '+new Date(quote.publishedAt).toLocaleDateString():''}</small></span><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M3 11h7v8H3zM14 11h7v8h-7zM3 11c0-4 2-6 7-7M14 11c0-4 2-6 7-7"/></svg></div>
   <div className="sw-quote-body"><strong>{preview.title}</strong>{preview.description&&preview.description!==preview.title&&<p>{preview.description}</p>}{(quote.adv||quote.aiGenerated||quote.ageRating)&&<small>{[quote.adv?'ADV':'',quote.aiGenerated?t('AI Generated'):'',quote.ageRating?quote.ageRating+'+':''].filter(Boolean).join(' · ')}</small>}</div>
   {preview.image&&<img className="sw-quote-image" src={preview.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={e=>{e.currentTarget.style.display='none'}}/>}
   <div className="sw-quote-footer">{t('View original post')} <span>↗</span></div>
  </a>
 }
 return <div className="sw-link-preview">
  {embed&&!cardOnly&&<iframe className="sw-link-embed" src={embed} title={t('Embedded video')} loading="lazy" referrerPolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen/>}
  <a className="sw-link-card" href={url} target="_blank" rel="noopener noreferrer">
   {preview?.image&&<img src={preview.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={e=>{e.currentTarget.style.display='none'}}/>}
   <span className="sw-link-card-body"><small>{preview?.host||new URL(url).hostname}</small><strong>{preview?.title||t('Open shared link')}</strong>{preview?.description&&<span>{preview.description}</span>}</span>
  </a>
  {failed&&!embed&&<small className="sw-link-preview-fallback">{t('Preview unavailable; the link will still work.')}</small>}
 </div>;
}
