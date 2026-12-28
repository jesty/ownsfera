import {useCallback,useEffect} from 'react';
import {route,feedFromPath} from '../shared/navigation';
import type {Feed} from '../model/types';

type NavigationActions={setPage:(v:string)=>void;setActiveFeed:(v:string|null)=>void;setViewer:(v:{feeds:Feed[];start:number}|null)=>void;setMenu:(v:boolean)=>void;setCreatePicker:(v:boolean)=>void;setCameraPicker:(v:boolean)=>void};
export function useNavigation({setPage,setActiveFeed,setViewer,setMenu,setCreatePicker,setCameraPicker}:NavigationActions){
 const nav=useCallback((path:string,mode:'push'|'replace'='push')=>{const next=new URL(path,location.origin);if(window.__VW_ACCOUNT_ID__!==window.__VW_PRINCIPAL_ID__)next.searchParams.set('profile',window.__VW_ACCOUNT_ID__||'');if(mode==='replace')window.history.replaceState(window.history.state,'',next.pathname+next.search);else window.history.pushState({swInternalBack:true},'',next.pathname+next.search);setPage(path);setActiveFeed(feedFromPath(path));setViewer(null);setMenu(false);setCreatePicker(false);setCameraPicker(false);window.scrollTo(0,0)},[]);
 useEffect(()=>{const pop=()=>{setPage(route());setActiveFeed(feedFromPath(route()));setViewer(null);setMenu(false);setCameraPicker(false);setCreatePicker(false)};window.addEventListener('popstate',pop);return ()=>window.removeEventListener('popstate',pop)},[]);
 return nav;
}
export function sectionForPage(page:string){
 return page==='/social/create/circles'?'circles':page==='/social/messages'?'messages':page==='/social/preferences'?'preferences':page==='/social/notifications'?'notifications':page==='/social/bookmarks'?'bookmarks':page==='/social/settings/notifications'?'push-settings':page==='/social/settings/federation'?'federation':page==='/social/settings/blacklist'?'blacklist':['/social/settings/health','/social/settings/system'].includes(page)?'health':page.startsWith('/social/post/')?'post':page==='/social/settings/advertising'?'advertising':page==='/social/family'?'family':page.startsWith('/social/create')?'create':page.startsWith('/social/follow')?'follow':page.startsWith('/social/me')?'me':page.startsWith('/social/devices')?'devices':page==='/social/settings/algorithm'?'algorithm':page.startsWith('/social/settings')?'settings':'timeline';
}
export function messagePeerFromSearch(search:string):string|undefined{
try{const u=new URL(new URLSearchParams(search).get('peer')||'');return /^\/social\/u\/[a-f0-9]{40}\/$/.test(u.pathname)&&['https:','http:'].includes(u.protocol)&&!u.username&&!u.password&&!u.search&&!u.hash?u.href:undefined}catch{return undefined}
}
