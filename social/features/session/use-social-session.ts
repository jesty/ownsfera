import {useCallback,useEffect,useRef,type RefObject,type Dispatch,type SetStateAction} from 'react';
import {api} from '../../api/client';
import type {SocialState} from '../../model/types';
import type {PushSettings} from '../../push-settings';
type Args={activeFeed:string|null;filter:{feed:boolean;auction:boolean};baseline:RefObject<Set<string>|null>;scrollingPages:RefObject<boolean>;setNewPosts:(n:number)=>void;setState:Dispatch<SetStateAction<SocialState|null>>;setNotificationUnread:(n:number|null)=>void;setNick:(v:string)=>void;setBio:(v:string)=>void;setHomepage:(v:string)=>void;setOffline:(v:boolean)=>void;setError:(v:string)=>void;setLoading:(v:boolean)=>void;setPushSettings:(v:PushSettings)=>void;page:string;working:boolean};
export function useSocialSession({activeFeed,filter,baseline,scrollingPages,setNewPosts,setState,setNotificationUnread,setNick,setBio,setHomepage,setOffline,setError,setLoading,setPushSettings,page,working}:Args){
 const clearPrivateCache=()=>{try{for(const key of Object.keys(localStorage))if(key.startsWith('ownsfera-social-preview-'))localStorage.removeItem(key)}catch{}};
 const cacheKey='ownsfera-social-preview-'+(window.__VW_ACCOUNT_ID__||'anonymous');
 useEffect(()=>{clearPrivateCache()},[]);
 const refreshVersion=useRef(0);const sessionSeen=useRef(new Set<string>());
 const reload=useCallback(async(background=false)=>{
  if(!background)scrollingPages.current=false;
  const version=++refreshVersion.current;
  try{
   const params=new URLSearchParams({paged:'1',feed:activeFeed||'',feeds:filter.feed?'1':'0',auctions:filter.auction?'1':'0'});
   if(background&&baseline.current)params.set('updates','1');
   const next=await api<SocialState>('state?'+params);if(!background&&!window.__VW_GUEST_MODE__)void api<PushSettings>('push').then(value=>{if(version===refreshVersion.current)setPushSettings(value)}).catch(()=>{});next.seen=[...new Set([...next.seen,...sessionSeen.current])];
   if(version!==refreshVersion.current)return;
   const keys=(next.updateKeys||next.timeline.map(({feedSlug,item})=>({key:feedSlug+':'+item.id,at:item.publishedAt}))).map(v=>v.key);
   const checking=background&&params.has('updates')&&!!baseline.current;
   if(checking){setNewPosts(keys.filter(k=>!baseline.current!.has(k)).length);setState(old=>old?{...next,timeline:old.timeline.filter(({feedSlug,item})=>!item.restricted||keys.includes(feedSlug+':'+item.id)),timelinePage:old.timelinePage,read:[...new Set([...(next.read||[]),...(old.read||[])])]}:next)}
   else {baseline.current=new Set(keys);setNewPosts(0);setState(next)}
   setNotificationUnread(null);if(!background){setNick(next.profile.nick);setBio(next.profile.bio);setHomepage(next.profile.link)}
   // Authenticated feed data is retained in React memory only.
   setOffline(false);if(!background)setError('');
  }catch(e){
   if(version!==refreshVersion.current)return;
   setOffline(true);setState(old=>old?{...old,timeline:old.timeline.filter(({item})=>!item.restricted),feeds:old.feeds.map(feed=>({...feed,items:feed.items.filter(item=>!item.restricted)}))}:old);if(background)return;
   try{
    const cached=null as SocialState|null;
    if(cached?.feeds&&cached?.profile){setState({...cached,seen:[...new Set([...(cached.seen||[]),...sessionSeen.current])]});setNick(cached.profile.nick);setBio(cached.profile.bio);setHomepage(cached.profile.link)}
    else setError((e as Error).message);
   }catch{setError((e as Error).message)}
  }finally{if(version===refreshVersion.current)setLoading(false)}
 },[cacheKey,activeFeed,filter.feed,filter.auction]);
 useEffect(()=>{void reload()},[reload]);
 useEffect(()=>{
  if(!['/social','/social/','/social/settings','/social/settings/algorithm'].includes(page)&&!page.startsWith('/social/f/'))return;
  if(working)return;
  let busy=false;const refresh=async()=>{if(busy||document.hidden)return;busy=true;try{await reload(true)}finally{busy=false}};
  const timer=setInterval(()=>void refresh(),30000);
  const onVisible=()=>{if(!document.hidden)void refresh()};document.addEventListener('visibilitychange',onVisible);
  return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',onVisible)};
 },[page,working,reload]);
 return {reload,sessionSeen,clearPrivateCache};
}
