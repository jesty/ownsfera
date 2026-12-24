import {useEffect,useRef,useState} from 'react';
export function useTimelineScope(activeFeed:string|null,filter:{feed:boolean},page:string){
 const [visibleCount,setVisibleCount]=useState(40);
 const [newPosts,setNewPosts]=useState(0);
 const baseline=useRef<Set<string>|null>(null);
 const [pageBusy,setPageBusy]=useState(false);
 const pageRequest=useRef(false);
 const scrollingPages=useRef(false);
 const scopeVersion=useRef(0);
 const timelineEnd=useRef<HTMLDivElement>(null);
 useEffect(()=>{setVisibleCount(40);scopeVersion.current++;pageRequest.current=false;scrollingPages.current=false;baseline.current=null;setNewPosts(0);setPageBusy(false)},[activeFeed,filter,page]);

 const refreshTimeline=(reload:()=>Promise<unknown>)=>(()=>{scopeVersion.current++;pageRequest.current=false;setPageBusy(false);setVisibleCount(40);window.scrollTo(0,0);void reload()})();
 const loadMore=(length:number,loadNext:()=>Promise<unknown>)=>{if(visibleCount<length)setVisibleCount(n=>n+40);else void loadNext()};
 return {visibleCount,setVisibleCount,newPosts,setNewPosts,baseline,pageBusy,setPageBusy,pageRequest,scrollingPages,scopeVersion,timelineEnd,refreshTimeline,loadMore};
}
