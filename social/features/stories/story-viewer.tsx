import {FlatIcon} from '../../components/flat-icon';
import {RestrictedAudienceIcon} from '../../components/restricted-lock';
import React,{useState,useEffect,useRef,useCallback} from 'react';
import type {Feed,Entry} from '../../model/types';
import {t} from '../../shared/i18n';
import {sourceInitials} from '../../shared/source-initials';
import {publicationDetailPath} from '../../shared/navigation';
import {Img} from '../../components/image';
import {AdvBadge,AiBadge,AgeBadge} from '../../components/disclosure-badges';
import StoryPlayer from '../../story-player';
import LinkPreview from '../../link-preview';
import {StoryArt} from '../../publication-editor';
import {storyEmbed} from '../../../src/shared/story-embed';
import {useStoryWakeLock} from './use-story-wake-lock';
import {useStoryExpiry} from './use-story-expiry';
import {storyExpired,storyItems,storyPreviewImage} from '../../../src/shared/publication-placement';
import {storyVideoProgress} from '../../../src/shared/publication-design';
export function StoryScreen({feeds,feedStart,close,markSeen,openFeed,openPublication,commentsOpen,sharingOpen=false,renderComments,renderMenu,publicMode=false}:{feeds:Feed[];feedStart:number;close:()=>void;markSeen:(v:string[])=>void;openFeed:(s:string)=>void;openPublication:(path:string)=>void;commentsOpen:boolean;sharingOpen?:boolean;renderComments:(feed:Feed,item:Entry,onOpen:(v:boolean)=>void)=>React.ReactNode;renderMenu:(id:string,onOpen:(v:boolean)=>void)=>React.ReactNode;publicMode?:boolean}){
 const [f,setF]=useState(feedStart),[i,setI]=useState(0),[progress,setProgress]=useState(0);
 const feed=feeds[f],story=feed?.items[i];
 useStoryWakeLock(Boolean(story));
 useStoryExpiry(feed?.type==='user'&&story?[story]:[]);
 const expired=!!story&&feed?.type==='user'&&storyExpired(story);
 useEffect(()=>{if(expired)close()},[expired,close]);
 const hasVideo=story?.mediaKind==='video'||/\.(mp4|webm)(?:\?|$)/i.test(story?.image||'');
 const candidate=story&&!story.maskedStory&&!hasVideo&&!story.storyDesign?.linkTransform?storyEmbed(story.link,story.externalUrl,story.embedUrl):null;
 const embedded=candidate&&new URL(candidate.url).origin!==location.origin?candidate:null;
 const moving=hasVideo&&!embedded;
 const storyKey=feed?.slug+':'+story?.id;
 const [unavailableKey,setUnavailableKey]=useState<string|null>(null);
 const embeddedClock=Boolean(embedded)&&unavailableKey!==storyKey;
 const onPlaybackDelta=(seconds:number)=>setProgress(p=>Math.min(p+seconds/6.5,1));
 const [muted,setMuted]=useState(true);
 const audioCommand=useRef<((muted:boolean)=>void)|null>(null);
 const [menuOpen,setMenuOpen]=useState(false);const paused=menuOpen||commentsOpen||sharingOpen;const stage=useRef<HTMLDivElement>(null);
 const toggleAudio=()=>{const value=!muted;const video=stage.current?.querySelector('video');if(video){video.muted=value;if(!paused&&video.paused)void video.play().catch(()=>{video.muted=true;setMuted(true)})}else audioCommand.current?.(value);setMuted(value)};
 const advancing=useRef(false);
 const swipeStart=useRef<{x:number;y:number;id:number;locked:boolean}|null>(null);
 const suppressClick=useRef(0);
 const [swipe,setSwipe]=useState(0);
 const gesturePaused=swipe>0;
 const threshold=()=>Math.min(120,Math.max(65,(stage.current?.clientWidth||320)*0.28));
 const cancelSwipe=()=>{if(swipeStart.current?.locked)suppressClick.current=Date.now()+450;swipeStart.current=null;setSwipe(0)};
 const skipFeed=()=>{
  if(!feed||paused||advancing.current)return;
  advancing.current=true;
  markSeen(feed.items.map(item=>feed.slug+':'+item.id));
  setProgress(0);
  if(f<feeds.length-1){setF(f+1);setI(0)}else close();
 };
 const onSwipeStart=(e:React.TouchEvent<HTMLDivElement>)=>{
  cancelSwipe();
  if(paused||e.touches.length!==1)return;
  const target=e.target as Element;
  if(target.closest('a,button,input,textarea,select')&&!target.closest('.sw-story-navigation'))return;
  const touch=e.touches[0];swipeStart.current={x:touch.clientX,y:touch.clientY,id:touch.identifier,locked:false};
 };
 const onSwipeMove=(e:React.TouchEvent<HTMLDivElement>)=>{
  const start=swipeStart.current;if(!start)return;
  if(paused||e.touches.length!==1){cancelSwipe();return}
  const touch=Array.from(e.touches).find(t=>t.identifier===start.id);if(!touch){cancelSwipe();return}
  const dx=touch.clientX-start.x,dy=touch.clientY-start.y;
  if(!start.locked){
   if(Math.abs(dy)>12&&Math.abs(dy)>Math.abs(dx)){cancelSwipe();return}
   if(dx<8||dx<Math.abs(dy)*1.5)return;
   start.locked=true;
  }
  setSwipe(Math.max(0,Math.min(dx/threshold(),1)));
 };
 const onSwipeEnd=(e:React.TouchEvent<HTMLDivElement>)=>{
  const start=swipeStart.current;cancelSwipe();
  if(!start||paused||!start.locked)return;
  const touch=Array.from(e.changedTouches).find(t=>t.identifier===start.id);if(!touch)return;
  const dx=touch.clientX-start.x,dy=touch.clientY-start.y;
  if(dx>=threshold()&&dx>Math.abs(dy)*1.5)skipFeed();
 };
 useEffect(()=>{advancing.current=false},[f,i]);
 const next=useCallback(()=>{
  if(!feed||advancing.current||paused||swipeStart.current?.locked)return;
  advancing.current=true;
  if(story)markSeen([feed.slug+':'+story.id]);
  setProgress(0);
  if(i<feed.items.length-1)setI(i+1);
  else if(f<feeds.length-1){setF(f+1);setI(0)}
  else close();
 },[feed,story,i,f,feeds,close,markSeen,paused]);
 const prev=()=>{if(paused)return;setProgress(0);if(i>0)setI(i-1);else if(f>0){setF(f-1);setI(feeds[f-1].items.length-1)}};
 useEffect(()=>{setProgress(0);setUnavailableKey(null)},[f,i]);
 useEffect(()=>{if(moving||embeddedClock||paused||gesturePaused)return;let last=performance.now();const tick=setInterval(()=>{const now=performance.now();const delta=(now-last)/6500;last=now;setProgress(p=>Math.min(p+delta,1))},80);return ()=>clearInterval(tick)},[f,i,moving,embeddedClock,paused,gesturePaused]);
 useEffect(()=>{const video=stage.current?.querySelector('video');if(video){if(paused||gesturePaused)video.pause();else void video.play().catch(()=>{})}},[f,i,paused,gesturePaused]);
 useEffect(()=>{if(!moving&&!paused&&!gesturePaused&&progress>=1)next()},[progress,next,moving,paused,gesturePaused]);
 const onVideoTime=(video:HTMLVideoElement)=>setProgress(storyVideoProgress(video.currentTime,video.duration));
 useEffect(()=>{const key=(e:KeyboardEvent)=>{if(paused)return;if(e.key==='Escape')close();if(e.key==='ArrowRight')next();if(e.key==='ArrowLeft')prev()};window.addEventListener('keydown',key);return ()=>window.removeEventListener('keydown',key)},[close,next,paused]);
 if(!feed||!story||expired)return null;
 return <div className="sw-story-overlay" role="dialog" aria-modal="true" aria-label={t('Story viewer')}>
  <div className={"sw-story-view"+(embedded?" sw-story-embedded":"")} ref={stage} style={{touchAction:'pan-y'}} onTouchStart={onSwipeStart} onTouchMove={onSwipeMove} onTouchEnd={onSwipeEnd} onTouchCancel={cancelSwipe} onClickCapture={e=>{if(Date.now()<suppressClick.current){e.preventDefault();e.stopPropagation()}}}>
   {embedded?<StoryPlayer key={feed.slug+':'+story.id} embed={embedded} paused={paused||gesturePaused} muted={muted} audioCommand={audioCommand} onEnded={next} onPlaybackDelta={onPlaybackDelta} onUnavailable={()=>setUnavailableKey(storyKey)} t={t}/>:story.storyDesign?<StoryArt key={feed.slug+':'+story.id} design={story.storyDesign} link={story.externalUrl} publicMode={publicMode} src={story.image} video={hasVideo} play muted={muted} onEnded={next} onVideoTime={onVideoTime}/>:hasVideo?<video key={feed.slug+':'+story.id} className="sw-story-video" src={story.image||''} muted={muted} autoPlay playsInline onEnded={next} onTimeUpdate={ev=>onVideoTime(ev.currentTarget)} onLoadedMetadata={ev=>onVideoTime(ev.currentTarget)}/>:<Img src={story.mediaKind==='file'?null:story.image} alt={story.title} blankOnError wide/>}
   <div className="sw-story-shade"/>{story.adv&&<span className="sw-story-adv"><AdvBadge/></span>}{story.aiGenerated&&<span className="sw-story-ai"><AiBadge/></span>}{story.ageRating&&<span className="sw-story-age"><AgeBadge age={story.ageRating}/></span>}
   <div className="sw-story-bars">{feed.items.map((x,n)=><span key={x.id}><b style={{width:n<i?'100%':n===i?(progress*100)+'%':'0%'}}/></span>)}</div>
   <div className="sw-story-top"><button className="sw-story-author" onClick={()=>{openFeed(feed.slug);close()}}>{feed.name}{story.restricted?<RestrictedAudienceIcon audience={story.restrictedAudience}/>:story.maskedStory?<span title={t('Face mask for public viewers')} aria-label={t('Face mask for public viewers')} style={{marginInlineStart:4}}><FlatIcon name="mask" size={16}/></span>:null}</button>{(hasVideo||embedded)&&<button type="button" className="sw-story-sound" aria-label={t(muted?'Enable story sound':'Disable story sound')} title={t(muted?'Enable story sound':'Disable story sound')} aria-pressed={!muted} onClick={toggleAudio}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5Z"/>{muted?<path d="m16 9 6 6m0-6-6 6"/>:<><path d="M15 9a4 4 0 0 1 0 6"/><path d="M18 5a9 9 0 0 1 0 14"/></>}</svg></button>}{feed.slug==='me'&&renderMenu(story.id,setMenuOpen)}<button className="sw-story-close" onClick={close} aria-label={t('Close')}><FlatIcon name="close"/></button></div>
   {feed.items.length>3&&f<feeds.length-1&&!paused&&!gesturePaused&&<div className="sw-story-skip-hint"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 12h16m-6-6 6 6-6 6"/></svg><span>{t('Swipe right to skip all stories and go to the next source')}</span></div>}
   <div className="sw-story-content"><div className="sw-story-copy">{feed.type==='user'&&<small>{new Date(story.publishedAt).toLocaleString()}{story.editedAt&&' (edited)'}</small>}<h2>{story.storyDesign?(story.description?story.title:''):story.title}</h2><p>{story.description}</p>{story.externalUrl&&!embedded&&!story.storyDesign?.linkTransform&&(publicMode?<a href={story.externalUrl} target="_blank" rel="noopener noreferrer">{t('Shared link')} ↗</a>:<LinkPreview key={story.externalUrl} url={story.externalUrl} t={t} compact onOpen={openPublication}/>)}</div><div className="sw-story-actions">{story.link&&<a aria-label={t(embedded?'Open original video':'Open article')} title={t(embedded?'Open original video':'Open article')} href={embedded?.source||(publicMode?story.link:publicationDetailPath(story.link)||story.link)} rel="noreferrer" target={publicMode||!embedded&&publicationDetailPath(story.link)?undefined:'_blank'} onClick={e=>{const path=publicMode||embedded?null:publicationDetailPath(story.link);if(path){e.preventDefault();openPublication(path)}}}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M13 5h6v6M19 5l-9 9M19 13v5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/></svg></a>}{renderComments(feed,story,setMenuOpen)}</div></div>
   {swipe>0&&<div className={'sw-story-skip-feedback'+(swipe>=1?' ready':'')} role="status"><div className="sw-story-skip-icon"><svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 5 10 7-10 7V5ZM19 5v14"/></svg></div><strong>{t('Skip all stories from this source')}</strong><span>{feed.name}</span><small>{t(swipe>=1?'Release to skip':'Keep swiping right')}</small><div className="sw-story-skip-track"><b style={{width:swipe*100+'%'}}/></div></div>}
   <div className="sw-story-navigation"><button type="button" className="sw-story-left" aria-label={t('Previous')} onClick={prev}><span aria-hidden="true">‹</span></button><button type="button" className="sw-story-right" aria-label={t('Next')} onClick={next}><span aria-hidden="true">›</span></button></div>
  </div>
 </div>;
}
export function StoryProfilePreview({feed,onOpen}:{feed:Feed;onOpen:()=>void}){
 const first=feed.items[0];const name=t('Stories of')+' '+feed.name;
 return <button type="button" className="sw-profile-story-preview" aria-label={name} title={name} onClick={onOpen}><span className="sw-story-ring"><Img src={storyPreviewImage(first)} alt="" fallback={first?.mediaKind==='video'?'▶':sourceInitials(feed.name)}/></span></button>;
}
export function StoryStrip({feeds,onStory,onFeed}:{feeds:Feed[];onStory:(feed:Feed,index:number)=>void;onFeed:(slug:string)=>void}){
 return <div className="sw-stories">{feeds.map((f,i)=><div className="sw-story" key={f.slug}><button type="button" onClick={()=>onStory(f,i)} aria-label={t('Stories of')+' '+f.name}><span className="sw-story-ring"><Img src={storyPreviewImage(f.items[0])} alt={f.name} fallback={sourceInitials(f.name)}/></span></button><button type="button" className="sw-story-label" onClick={()=>onFeed(f.slug)}>{f.name}</button></div>)}</div>
}
export function PublicStories({feed}:{feed:Feed}){
 useStoryExpiry(feed.items);const active=storyItems(feed.type,feed.items);
 const [open,setOpen]=useState(false);const opened=useRef(false);
 const close=useCallback(()=>{if(opened.current){opened.current=false;if(history.state?.swPublicStory)history.back()}setOpen(false)},[]);
 useEffect(()=>{const pop=()=>{opened.current=Boolean(history.state?.swPublicStory);setOpen(opened.current)};window.addEventListener('popstate',pop);return()=>window.removeEventListener('popstate',pop)},[]);
 useEffect(()=>{if(!open)return;const old=document.body.style.overflow;document.body.style.overflow='hidden';return()=>{document.body.style.overflow=old}},[open]);
 const show=()=>{if(opened.current)return;history.pushState({...history.state,swPublicStory:true},'',location.href);opened.current=true;setOpen(true)};
 return <>{active.length?<StoryProfilePreview feed={{...feed,items:active}} onOpen={show}/>:<span className="sw-feed-profile-avatar">{feed.avatar?<img className="profile-avatar" src={feed.avatar} alt={t('Profile photo')}/>:sourceInitials(feed.name)}</span>}{open&&<StoryScreen publicMode feeds={[{...feed,items:active}]} feedStart={0} close={close} markSeen={()=>{}} openFeed={()=>{}} openPublication={path=>location.assign(path)} commentsOpen={false} renderComments={()=>null} renderMenu={()=>null}/>}</>
}
