import React,{type ReactNode,type RefObject} from 'react';
import {t} from '../shared/i18n';
import {publicationDetailPath} from '../shared/navigation';
import type {Entry,Feed,SocialState} from '../model/types';
import {StoryStrip} from '../features/stories/story-viewer';
import {FeedProfileHeader} from '../features/feed/feed-profile-header';
import {TimelineEntry} from '../features/feed/timeline-entry';
import {ReadArticle} from '../auto-read';
import {readKey,type FeedAlgorithm,type Priority} from '../../src/shared/feed-algorithm';
import type {PushSettings} from '../push-settings';
type Props={onFollowChange?:(url:string,slug?:string)=>void;state:Pick<SocialState,'sources'|'adsEnabled'|'read'>;activeFeed:string|null;feeds:Feed[];stories:Feed[];timeline:{feed:Feed;item:Entry}[];algorithm:FeedAlgorithm;working:boolean;pushBusy:boolean;pushSettings:PushSettings|null;setPriority:(slug:string,value:Priority)=>void;changePush:(key:string,enabled:boolean)=>void;messagingAvailable:boolean;openMessages:(peer?:string)=>void;nav:(path:string)=>void;setViewer:(v:{feeds:Feed[];start:number})=>void;switchFeed:(slug:string)=>void;newPosts:number;refreshTimeline:()=>void;visibleCount:number;hasMore:boolean;timelineEnd:RefObject<HTMLDivElement|null>;pageBusy:boolean;loadMore:()=>void;readingPaused:boolean;autoMarkRead:(id:string)=>Promise<void>;ownMenu:(id:string,onOpen?:(v:boolean)=>void)=>ReactNode;setPublicationMenuOpen:(v:boolean)=>void;openShare:(entry:{title:string;link:string;image?:string|null})=>Promise<void>;postBookmark:(item:Entry,slug?:string)=>ReactNode;reactionButton:(feed:Feed,item:Entry)=>ReactNode;commentButton:(feed:Feed,item:Entry)=>ReactNode};
export function TimelinePage({state,activeFeed,feeds,stories,timeline,algorithm,working,pushBusy,pushSettings,setPriority,changePush,messagingAvailable,openMessages,nav,setViewer,switchFeed,newPosts,refreshTimeline,visibleCount,hasMore,timelineEnd,pageBusy,loadMore,readingPaused,autoMarkRead,ownMenu,setPublicationMenuOpen,openShare,postBookmark,reactionButton,commentButton,onFollowChange}:Props){
 const profileFeed=activeFeed?feeds.find(f=>f.slug===activeFeed):undefined;
 const openStory=(f:Feed,i:number,list:Feed[])=>{const first=f.items[0];if(first?.adProvider&&(first.adProvider.type==='affiliate'||state.adsEnabled)&&!first.ageRating){const path=publicationDetailPath(first.link);if(path){nav(path);return}}setViewer({feeds:list,start:i})};
 return <>
    {newPosts>0&&<button type="button" className="sw-new-posts" aria-live="polite" onClick={refreshTimeline}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 19V5m-6 6 6-6 6 6"/></svg>{newPosts} {t(newPosts===1?'new post':'new posts')}</button>}
    {activeFeed&&<FeedProfileHeader onFollowChange={onFollowChange} feed={profileFeed} onStory={f=>openStory(f,0,[f])} sources={state.sources} algorithm={algorithm} working={working} pushBusy={pushBusy} pushSettings={pushSettings} setPriority={setPriority} changePush={changePush} messagingAvailable={messagingAvailable} openMessages={openMessages}/>}
    {profileFeed?.type!=='user'&&(!activeFeed||stories.length>0)&&<StoryStrip feeds={stories} onStory={(f,i)=>openStory(f,i,stories)} onFeed={switchFeed}/>}
    {timeline.length===0&&<div className="sw-empty">{t('No posts yet')}</div>}
    <div className="sw-timeline">{timeline.slice(0,visibleCount).map(({feed,item})=><ReadArticle key={feed.slug+':'+item.id} id={readKey(feed.slug,item.id)} read={!!state.read?.includes(readKey(feed.slug,item.id))} paused={readingPaused} onRead={autoMarkRead}>
     <TimelineEntry feed={feed} item={item} switchFeed={switchFeed} nav={nav} ownMenu={ownMenu} setPublicationMenuOpen={setPublicationMenuOpen} openShare={openShare} postBookmark={postBookmark} reactionButton={reactionButton} commentButton={commentButton}/>
    </ReadArticle>)}</div>
    {(visibleCount<timeline.length||hasMore)&&<div ref={timelineEnd} className="sw-load-more"><button type="button" className="sw-secondary" disabled={pageBusy} onClick={loadMore}>{t('Load more')}</button></div>}
    {feeds.some(f=>f.error)&&<p className="sw-warning">{t('Some feeds are unavailable')}</p>}
   </>;
}
