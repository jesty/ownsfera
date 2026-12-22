/** Monitor only explicitly refused, notification-enabled searches. All payload
 * text is fixed; search names, URLs and provider diagnostics remain private. */
export type VerificationFeed={key:string;verificationRequired?:boolean};
export const VERIFICATION_PUSH_MESSAGE={body:'Vinted requires verification. Check your followed searches; server updates will retry automatically.',path:'/social/follow'} as const;

/** Keep only alerts successfully delivered during the currently observed
 * refusal. A failed delivery stays eligible for the next polling cycle. */
export async function reconcileVerificationPush(previous:readonly string[],feeds:readonly VerificationFeed[],enabled:ReadonlySet<string>,send:()=>Promise<boolean>):Promise<string[]>{
 const active=[...new Set(feeds.filter(f=>f.verificationRequired&&f.key.startsWith('watch:')&&enabled.has(f.key)).map(f=>f.key))].sort();
 const notified=new Set(previous);
 if(active.some(key=>!notified.has(key))&&!(await send()))return active.filter(key=>notified.has(key));
 return active;
}
export function verificationStateChanged(previous:readonly string[],next:readonly string[]){
 return previous.length!==next.length||previous.some((key,i)=>key!==next[i]);
}

/** Recheck device authorization after asynchronous delivery before writing
 * any receipt. The caller must enforce existing delivery authorization too. */
export async function notifyVerificationPush(feeds:readonly VerificationFeed[],enabled:ReadonlySet<string>,deps:{
 current:()=>boolean;read:()=>string[];write:(state:string[])=>void;
 deliver:(message:typeof VERIFICATION_PUSH_MESSAGE)=>Promise<boolean>;log:(event:'sent'|'not_delivered')=>void;
}):Promise<boolean>{
 if(!deps.current())return false;
 const previous=deps.read();
 const next=await reconcileVerificationPush(previous,feeds,enabled,async()=>{
  const ok=await deps.deliver(VERIFICATION_PUSH_MESSAGE);
  deps.log(ok?'sent':'not_delivered');
  return ok;
 });
 if(!deps.current())return false;
 if(verificationStateChanged(previous,next))deps.write(next);
 return true;
}
