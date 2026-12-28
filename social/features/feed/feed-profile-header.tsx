import React from 'react';
import {t} from '../../shared/i18n';
import {profilePath,localPublicProfile} from '../../shared/navigation';
import {nativeProfileUrl,profileFeedLinks} from '../../../src/shared/profile-links';
import {ProfileLinksMenu} from '../profiles/profile-links-menu';
import {sourceInitials} from '../../shared/source-initials';
import {StoryProfilePreview} from '../stories/story-viewer';
import {storyItems} from '../../../src/shared/publication-placement';
import {InterestPicker} from '../sources/interest-picker';
import {NotificationBell} from '../sources/notification-bell';
import type {Feed,Source} from '../../model/types';
import type {PushSettings} from '../../push-settings';
import type {FeedAlgorithm,Priority} from '../../../src/shared/feed-algorithm';
type Props={onFollowChange?:(url:string,slug?:string)=>void;feed:Feed|undefined;onStory?:(feed:Feed)=>void;sources:Source[];algorithm:FeedAlgorithm;working:boolean;pushBusy:boolean;pushSettings:PushSettings|null;setPriority:(slug:string,value:Priority)=>void;changePush:(key:string,enabled:boolean)=>void;messagingAvailable:boolean;openMessages:(peer?:string)=>void};
export function FeedProfileHeader({feed,sources,algorithm,working,pushBusy,pushSettings,setPriority,changePush,messagingAvailable,openMessages,onStory,onFollowChange}:Props){
 if(!feed)return null;
 const author=feed.authorProfile,profileStories=feed.type==='user'?storyItems(feed.type,feed.items):[];
 const key=feed.watchId?'watch:'+feed.watchId:sources.some(s=>s.slug===feed.slug)?'source:'+feed.slug:null;
 const native=nativeProfileUrl(feed.url);
 const own=feed.slug==='me';
 const followed=sources.find(s=>s.slug===feed.slug||(native&&nativeProfileUrl(s.url)===native));
 const url=native||feed.url,local=localPublicProfile(url);
 const website=author?.link&&/^https?:\/\//i.test(author.link)?author.link:null;
 const message=messagingAvailable&&feed.ownsfera&&native;
 const validLink=/^https?:\/\//i.test(url);
 return <section className="sw-card sw-feed-profile-header">
  <div className="sw-feed-profile-top">
   {profileStories.length&&onStory?<StoryProfilePreview feed={{...feed,items:profileStories}} onOpen={()=>onStory({...feed,items:profileStories})}/>:<span className="sw-feed-profile-avatar">{(author?.avatar||feed.avatar)?<img src={author?.avatar||feed.avatar} alt=""/>:feed.type==='auction'?<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/></svg>:sourceInitials(author?.nick||feed.name)}</span>}
   <div className="sw-feed-profile-identity"><h1>{author?.nick||feed.name}</h1>{author?.displayName&&author.displayName!==author.nick&&<p>{author.displayName}</p>}{author&&feed.name!==author.nick&&<small>{feed.name}</small>}<small>{t(feed.type==='auction'?'Search':feed.type==='user'?'Personal':'RSS')}</small></div>
   {(validLink||website||message)&&<ProfileLinksMenu primary={!own&&onFollowChange&&(native||followed)&&(followed?<button className="sw-profile-follow-action" type="button" disabled={working} onClick={()=>onFollowChange(url,followed.slug)}>{t('Unfollow')}</button>:<button className="sw-profile-follow-action" type="button" disabled={working} onClick={()=>onFollowChange(url)}>{t('Follow')}</button>)}>
    {validLink&&<a href={local?profilePath(url):url} target={local?undefined:'_blank'} rel={local?undefined:'noopener noreferrer'}>{t(author?'Public profile':'Open')}</a>}
    {native&&profileFeedLinks(native).map(link=><a key={link.label} href={link.href} target="_blank" rel="noopener noreferrer">{t(link.label)}</a>)}
    {website&&<a href={website} target="_blank" rel="noopener noreferrer">{t('Website')}</a>}
    {message&&<button type="button" onClick={()=>openMessages(native)}>{t('Message')}</button>}
   </ProfileLinksMenu>}
  </div>
  {feed.bio&&<p className="sw-feed-profile-bio">{feed.bio}</p>}
  {(author||key)&&<div className="sw-feed-profile-meta">
   {author&&<div className="sw-feed-profile-stats"><span><strong>{author.followers}</strong> {t('Followers')}</span><span><strong>{author.following}</strong> {t('Following')}</span></div>}
   {key&&<div className="sw-followed-actions"><InterestPicker value={algorithm.priorities[feed.slug]||'normal'} name={feed.name} disabled={working} onChange={value=>setPriority(feed.slug,value)}/>{pushSettings&&<NotificationBell enabled={pushSettings.sources.includes(key)} name={feed.name} disabled={working||pushBusy} onToggle={()=>changePush(key,!pushSettings.sources.includes(key))}/>}</div>}
  </div>}
 </section>;
}
