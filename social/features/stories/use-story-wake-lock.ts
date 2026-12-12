import {useEffect} from 'react';

/** Keep the display awake only while a visible story viewer is open. */
export function useStoryWakeLock(enabled:boolean){
 useEffect(()=>{
  if(!enabled||typeof document==='undefined'||typeof navigator==='undefined'||!navigator.wakeLock)return;
  const wakeLock=navigator.wakeLock;
  let closed=false,pending=false,revision=0;
  let lock:WakeLockSentinel|null=null;
  const visible=()=>document.visibilityState==='visible';
  const release=()=>{
   revision++;
   const current=lock;
   lock=null;
   if(current&&!current.released)void current.release().catch(()=>{});
  };
  const acquire=async()=>{
   if(closed||pending||!visible()||lock&&!lock.released)return;
   pending=true;
   const requestedRevision=revision;
   try{
    const next=await wakeLock.request('screen');
    if(closed||!visible()||requestedRevision!==revision){
     if(!next.released)await next.release().catch(()=>{});
    }else{
     lock=next;
     next.addEventListener('release',()=>{if(lock===next)lock=null},{once:true});
    }
   }catch{/* Unsupported, denied or temporarily unavailable: preserve normal playback. */}
   finally{
    pending=false;
    // Visibility may have changed while the browser was granting the lock.
    if(!closed&&visible()&&requestedRevision!==revision)void acquire();
   }
  };
  const change=()=>{if(visible())void acquire();else release()};
  document.addEventListener('visibilitychange',change);
  void acquire();
  return()=>{closed=true;document.removeEventListener('visibilitychange',change);release()};
 },[enabled]);
}
