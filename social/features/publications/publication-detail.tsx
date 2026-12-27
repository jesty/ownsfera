import {RestrictedLock} from '../../components/restricted-lock';
import React,{useState,useEffect} from 'react';
import type {Entry,Profile} from '../../model/types';
import {api} from '../../api/client';
import {t} from '../../shared/i18n';
import {AdvMedia} from '../../components/disclosure-badges';
import {Img} from '../../components/image';
import {PeerTubePlayer} from '../../components/peertube-player';
import {StoryArt,Gallery} from '../../publication-editor';
import {ReactionButton} from '../../interactions';
import {CommentsPanel} from '../../comments';
import LinkPreview from '../../link-preview';
export function PublicationDetail({page,profile,onCount,renderBookmark}:{page:string;profile:string;onCount:(post:string,count:number)=>void;renderBookmark:(item:Entry)=>React.ReactNode}){
 const [data,setData]=useState<{item:Entry;profile:Profile;owner:string;adHtml:string}|null>(null),[error,setError]=useState('');
 useEffect(()=>{let active=true;setData(null);setError('');api('publication/'+page.slice('/social/post/'.length)).then(r=>{if(active)setData(r)}).catch(e=>{if(active)setError(e.message)});return()=>{active=false}},[page]);
 const item=data?.item;
 return <>{error&&<p role="alert">{error}</p>}{!data&&!error&&<p role="status">{t('Loading…')}</p>}{data&&item&&<><article className="sw-card sw-post-detail"><div className="sw-entry-head"><span className="sw-avatar">{data.profile.avatar?<img className="sw-feed-avatar-image" src={data.profile.avatar} alt=""/>:data.profile.nick.slice(0,2).toUpperCase()}</span><div className="sw-entry-identity"><strong>{data.profile.nick}{item.restricted&&<RestrictedLock/>}</strong><span className="sw-entry-date">{new Date(item.publishedAt).toLocaleString()}</span></div></div><div className="sw-post-detail-title"><h1>{item.title}</h1>{!item.restricted&&renderBookmark(item)}</div><AdvMedia age={item.ageRating} ai={item.aiGenerated} adv={item.adv} visual={Boolean(item.storyDesign||item.images?.length||item.image&&item.mediaKind!=='file')}>{item.storyDesign?<StoryArt design={item.storyDesign} link={item.externalUrl} src={item.image} video={item.mediaKind==='video'}/>:item.images?.length?<Gallery images={item.images} t={t}/>:item.image&&(item.mediaKind==='file'?<a href={item.image} target="_blank" rel="noopener noreferrer">{t('Download attachment')}</a>:item.mediaKind==='video'?<video className="sw-video" src={item.image} controls playsInline/>:<Img src={item.image} alt={item.title} wide/>)}</AdvMedia><p>{item.description}</p>{!item.restricted&&!window.__VW_GUEST_MODE__&&<ReactionButton key={item.link} post={item.link} api={api} t={t}/>} {item.embedUrl&&<PeerTubePlayer key={item.embedUrl} url={item.embedUrl} link={item.link}/>} {item.externalUrl&&!item.storyDesign?.linkTransform&&<LinkPreview url={item.externalUrl} t={t}/>}</article>{data.adHtml&&item.adProvider?.type==='affiliate'?<aside className="sw-card sw-affiliate-ad" aria-label={t('Advertisement')}><small>ADV · Affiliate</small><p>{item.adProvider.bannerText}</p><a href={item.adProvider.url} target="_blank" rel="sponsored noopener noreferrer">{item.adProvider.name} ↗</a></aside>:data.adHtml&&<iframe title={t('Advertisement')} className="sw-post-ad-frame" srcDoc={'<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><base target="_blank"></head><body style="margin:0;font:14px system-ui">'+data.adHtml+'</body></html>'} sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"/>}{!item.restricted&&<CommentsPanel inline key={item.link} target={{post:item.link,readOnly:false,title:item.title}} api={api} profile={profile} close={()=>{}} t={t} onCount={count=>onCount(item.link,count)}/>}</>}</>
}

