import {useStoryExpiry} from '../stories/use-story-expiry';
import {useCallback,useEffect,useMemo,useRef,useState,type RefObject,type Dispatch,type SetStateAction} from 'react';
import type {Feed,SocialState,TimelinePage} from '../../model/types';
import {api} from '../../api/client';
import {storyItems,timelineItems} from '../../../src/shared/publication-placement';
import {rankFeed,type FeedAlgorithm} from '../../../src/shared/feed-algorithm';
type Args={state:SocialState|null;setState:Dispatch<SetStateAction<SocialState|null>>;activeFeed:string|null;algorithm:FeedAlgorithm;page:string;pageRequest:RefObject<boolean>;scrollingPages:RefObject<boolean>;scopeVersion:RefObject<number>;setPageBusy:(v:boolean)=>void;setVisibleCount:Dispatch<SetStateAction<number>>;visibleCount:number;pageBusy:boolean;timelineEnd:RefObject<HTMLDivElement|null>;reload:()=>Promise<unknown>;setError:(v:string)=>void};
export function useTimeline({state,setState,activeFeed,algorithm,page,pageRequest,scrollingPages,scopeVersion,setPageBusy,setVisibleCount,visibleCount,pageBusy,timelineEnd,reload,setError}:Args){
 const feeds=(state?.feeds||[]).filter(feed=>feed.type!=='auction');
 useStoryExpiry(feeds.filter(f=>f.type==='user').flatMap(f=>f.items));
 const visible=(feed:Feed)=>(!activeFeed||feed.slug===activeFeed)&&feed.type!=='auction';
 const stories=feeds.filter(visible).map(feed=>({...feed,items:storyItems(feed.type,feed.items).filter(item=>!state?.seen.includes(feed.slug+':'+item.id))})).filter(f=>f.items.length);
 const personal=feeds.find(f=>f.slug==='me');
 const [autoRead,setAutoRead]=useState<string[]>([]);
 // Defer ranking changes caused by this session's automatic reads until leaving/reopening the timeline.
 useEffect(()=>{setAutoRead([])},[page,activeFeed,algorithm]);
 const deferredRead=new Set(autoRead);
 const timeline=useMemo(()=>state?.timelinePage?state.timeline.flatMap(({feedSlug,item})=>{const feed=state.feeds.find(f=>f.slug===feedSlug);return feed&&visible(feed)?[{feed,item}]:[]}):rankFeed(feeds.filter(visible).flatMap(feed=>timelineItems(feed.type,feed.items).map(item=>({feed,item}))),algorithm,(state?.read||[]).filter(key=>!deferredRead.has(key))),[state,activeFeed,algorithm,autoRead]);
 const hasMore=!!state?.timelinePage?.cursor;
 const loadNext=async()=>{const current=state?.timelinePage;if(!current?.cursor||pageRequest.current)return;pageRequest.current=true;scrollingPages.current=true;setPageBusy(true);const version=scopeVersion.current;try{const params=new URLSearchParams({cursor:current.cursor,feed:activeFeed||'',feeds:'1',auctions:'0'});const next=await api<TimelinePage&{items:SocialState['timeline']}>('timeline?'+params);if(version!==scopeVersion.current)return;setState(old=>old?.timelinePage?.token===current.token?{...old,timeline:[...old.timeline,...next.items],timelinePage:{cursor:next.cursor,token:next.token,total:next.total}}:old);setVisibleCount(n=>n+40)}catch(e){if(version!==scopeVersion.current)return;if((e as Error).message==='Timeline expired'){setVisibleCount(40);await reload()}else setError((e as Error).message)}finally{if(version===scopeVersion.current){pageRequest.current=false;setPageBusy(false)}}};
 const pendingReads=useRef(new Set<string>()),readTimer=useRef<ReturnType<typeof setTimeout>|null>(null),readBusy=useRef(false);
 const flushReads=useCallback(async()=>{if(readBusy.current||!pendingReads.current.size)return;readBusy.current=true;const ids=[...pendingReads.current].slice(0,100);try{await api('read','POST',{ids,read:true});ids.forEach(id=>pendingReads.current.delete(id))}catch{}finally{readBusy.current=false;if(pendingReads.current.size)readTimer.current=setTimeout(()=>void flushReads(),3000)}},[]);
 const autoMarkRead=useCallback(async(id:string)=>{pendingReads.current.add(id);setAutoRead(old=>old.includes(id)?old:[...old,id]);setState(old=>old?{...old,read:[...new Set([...(old.read||[]),id])]}:old);if(readTimer.current)clearTimeout(readTimer.current);readTimer.current=setTimeout(()=>void flushReads(),2000)},[flushReads]);
 useEffect(()=>{const flush=()=>{if(document.hidden)void flushReads()};document.addEventListener('visibilitychange',flush);return()=>{document.removeEventListener('visibilitychange',flush);if(readTimer.current)clearTimeout(readTimer.current);void flushReads()}},[flushReads]);
 useEffect(()=>{const node=timelineEnd.current;if(!node||pageBusy||(visibleCount>=timeline.length&&!hasMore)||typeof IntersectionObserver==='undefined')return;const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){if(visibleCount<timeline.length)setVisibleCount(n=>n+40);else void loadNext()}},{rootMargin:'400px'});observer.observe(node);return ()=>observer.disconnect()},[visibleCount,timeline.length,page,hasMore,pageBusy,state?.timelinePage?.cursor]);
 return {feeds,stories,personal,timeline,hasMore,loadNext,autoMarkRead};
}
