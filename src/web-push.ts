import {appendPush,batchDue,pushInterval,splitPushEvents,pushSummary,feedPushUnread,type PushGroup,type PushBatch,type PushEvent,type PushInterval} from './push-batch.js';
import {DEMO,demoActive,requireDemoActive} from './demo.js';
import webpush from 'web-push';
import {createHash,randomUUID} from 'node:crypto';
import {database,getRecord,putRecord,recordIds,storageReady,transaction} from './sqlite-store.js';
import {pushSessionValid} from './device-sessions.js';
import {profileAllowed,urlBlocked} from './family-store.js';
import {messageSettings,familyPeerAllowed} from './messaging-store.js';
import {blocked} from './comment-federation.js';
import type {Identity} from './auth.js';
type Subscription={endpoint:string;keys:{p256dh:string;auth:string}};
type Device={owner:string;principal:string;session:string;scope?:string[];sub:Subscription;since:string};
type Preference={sources:Record<string,string[]>;comments:boolean;reactions:boolean;interval?:PushInterval};
export type PushFeed={key:string;name:string;ids:string[];unread?:number;error?:string};
const hash=(v:string)=>createHash('sha256').update(v).digest('hex');
const defaults=():Preference=>({sources:{},comments:true,reactions:true});
const pref=(owner:string)=>getRecord<Preference>('push-preferences',owner)||defaults();
const device=(key:string)=>getRecord<Device>('push-device',key);
const remove=(key:string)=>database().prepare("DELETE FROM records WHERE kind IN ('push-device','push-cursor','push-batch') AND id=?").run(key);
const pending=(key:string)=>getRecord<PushBatch>('push-batch',key);
const clearBatch=(key:string)=>database().prepare("DELETE FROM records WHERE kind='push-batch' AND id=?").run(key);
const enqueue=(key:string,event:PushEvent)=>putRecord('push-batch',key,appendPush(pending(key),event));
const sameDevice=(key:string,d:Device)=>{const latest=device(key);return !!latest&&latest.owner===d.owner&&latest.principal===d.principal&&latest.session===d.session&&latest.since===d.since};
function keys(){const old=getRecord<{publicKey:string;privateKey:string}>('settings','web-push-vapid');if(old)return old;return transaction(()=>{let k=getRecord<{publicKey:string;privateKey:string}>('settings','web-push-vapid');if(!k){k=webpush.generateVAPIDKeys();putRecord('settings','web-push-vapid',k)}return k})}
export function enableNewPushSource(owner:string,key:string){if(!storageReady())return;const p=pref(owner);p.sources[key]=[];putRecord('push-preferences',owner,p)}
export function pushSettings(owner:string){const p=pref(owner);return {publicKey:keys().publicKey,sources:Object.keys(p.sources),comments:p.comments,reactions:p.reactions,interval:p.interval??5}}
export function setPushPreference(owner:string,input:{key?:unknown;enabled?:unknown;comments?:unknown;reactions?:unknown;interval?:unknown},allowed:Set<string>){
 requireDemoActive(owner);const p=pref(owner);
 if(typeof input.key==='string'){if(!allowed.has(input.key)||typeof input.enabled!=='boolean')throw Error('Invalid source');if(input.enabled){if(!Object.hasOwn(p.sources,input.key))p.sources[input.key]=[]}else delete p.sources[input.key]}
 else if(input.interval!==undefined){p.interval=pushInterval(input.interval)}
 else {if(typeof input.comments!=='boolean'||typeof input.reactions!=='boolean')throw Error('Invalid preferences');p.comments=input.comments;p.reactions=input.reactions}
 putRecord('push-preferences',owner,p);return pushSettings(owner)
}
export function validatePushSubscription(value:unknown):Subscription{
 const s=value as Subscription;if(!s||typeof s.endpoint!=='string'||s.endpoint.length>2048)throw Error('Invalid subscription');
 const u=new URL(s.endpoint);const h=u.hostname;
 if(u.protocol!=='https:'||u.port||u.username||u.password||u.hash||!['fcm.googleapis.com','updates.push.services.mozilla.com','push.services.mozilla.com','web.push.apple.com','wns.windows.com'].some(domain=>h===domain||domain==='web.push.apple.com'&&h.endsWith('.'+domain)||domain==='wns.windows.com'&&h.endsWith('.'+domain)))throw Error('Unsupported push provider');
 if(!s.keys||typeof s.keys.p256dh!=='string'||typeof s.keys.auth!=='string'||!/^[A-Za-z0-9_-]+$/.test(s.keys.p256dh)||!/^[A-Za-z0-9_-]+$/.test(s.keys.auth)||Buffer.from(s.keys.p256dh,'base64url').length!==65||Buffer.from(s.keys.auth,'base64url').length!==16)throw Error('Invalid push keys');
 return {endpoint:u.href,keys:{p256dh:s.keys.p256dh,auth:s.keys.auth}}
}
export function subscribePush(owner:string,principal:Identity,value:unknown){requireDemoActive(owner);if(!principal.sessionId)throw Error('Authenticated device required');const sub=validatePushSubscription(value),key=hash(sub.endpoint);const old=device(key);if(old&&(old.owner!==owner||old.principal!==principal.id||old.session!==principal.sessionId))remove(key);if(DEMO&&!old&&recordIds('push-device').filter(k=>device(k)?.owner===owner).length>=3)throw Error('Demo push device limit reached');putRecord('push-device',key,{owner,principal:principal.id,session:principal.sessionId,scope:principal.profileScope,sub,since:old?.owner===owner&&old.session===principal.sessionId?old.since:new Date().toISOString()} satisfies Device);return {ok:true}}
export function unsubscribePush(principal:Identity,endpoint:unknown){if(typeof endpoint!=='string')throw Error('Invalid endpoint');const key=hash(endpoint),old=device(key);if(old&&old.principal===principal.id&&old.session===principal.sessionId)remove(key);return {ok:true}}
function valid(d:Device){return demoActive(d.owner)&&pushSessionValid(d.principal,d.session)&&profileAllowed(d.principal,d.owner,d.scope)}
async function deliver(d:Device,key:string,body:string,path='/social',activity?:{group:PushGroup;count:number;id:string}){
 if(!sameDevice(key,d))return {ok:false,reason:'inactive'} as const;
 if(!valid(d)){remove(key);return {ok:false,reason:'inactive'} as const}
 const u=new URL(path,'https://local.invalid');if(d.owner!==d.principal)u.searchParams.set('profile',d.owner);
 const k=keys();try{await webpush.sendNotification(d.sub,JSON.stringify({title:'ownsfera',body,path:u.pathname+u.search,...(activity?{tag:'ownsfera:'+hash(d.owner)+':'+activity.group,updatedAt:Date.now(),count:activity.count,batchId:hash(activity.id)}: {})}),{TTL:300,timeout:10000,vapidDetails:{subject:'https://ownsfera.com',publicKey:k.publicKey,privateKey:k.privateKey}});return {ok:true} as const}catch(e){const code=(e as {statusCode?:number}).statusCode;if(code===404||code===410){if(sameDevice(key,d))remove(key)}else console.warn('Web Push delivery failed',code||'network');return {ok:false,reason:code===404||code===410?'expired':'delivery',statusCode:code} as const}
}
const testTimes=new Map<string,number>();
export async function testPush(owner:string,principal:Identity,endpoint:unknown){
 if(typeof endpoint!=='string'||!principal.sessionId)return {ok:false,error:'Enable push notifications on this device first.'};
 const key=hash(endpoint),d=device(key);
 if(!d||d.owner!==owner||d.principal!==principal.id||d.session!==principal.sessionId||!valid(d))return {ok:false,error:'Enable push notifications on this device first.'};
 const now=Date.now();for(const [k,at] of testTimes)if(now-at>=30000)testTimes.delete(k);
 if(testTimes.has(key))return {ok:false,error:'Wait 30 seconds before sending another test.'};testTimes.set(key,now);
 const result=await deliver(d,key,'ownsfera · Test notification');
 return result.ok?{ok:true}: {ok:false,error:result.reason==='expired'||result.reason==='inactive'?'Subscription expired. Enable notifications again.':'Push provider rejected the notification. Try again.',statusCode:'statusCode' in result?result.statusCode:undefined};
}
let busy=false;
export async function pollPush(loadFeeds:(owner:string,enabled:Set<string>)=>Promise<PushFeed[]>){
 if(busy||!storageReady())return;busy=true;
 try{
  const groups=new Map<string,{key:string;d:Device}[]>();
  for(const key of recordIds('push-device')){const d=device(key);if(!d)continue;if(!valid(d)){remove(key);continue}const list=groups.get(d.owner)||[];list.push({key,d});groups.set(d.owner,list)}
  for(const [owner,devices] of groups){
   try{
    const p=pref(owner),enabled=new Set(Object.keys(p.sources));
    const feeds=enabled.size?await loadFeeds(owner,enabled):[];
    if(enabled.size){
     for(const f of feeds){if(!demoActive(owner)||f.error||!Object.hasOwn(p.sources,f.key))continue;const current=pref(owner);if(!Object.hasOwn(current.sources,f.key))continue;const old=current.sources[f.key],initialized=old.includes(':initialized:');const known=new Set(old);const fresh=[...new Set(f.ids)].filter(id=>!known.has(id));current.sources[f.key]=[':initialized:',...new Set([...f.ids,...old.filter(x=>x!==':initialized:')])].slice(0,2001);transaction(()=>{putRecord('push-preferences',owner,current);if(initialized&&fresh.length)for(const {d,key} of devices)if(sameDevice(key,d)&&valid(d))enqueue(key,{key:f.key,name:f.name,count:fresh.length,kind:f.key.startsWith('watch:')?'watch':'feed'})})}
    }
    for(const {d,key} of devices){
     if(!sameDevice(key,d)||!valid(d))continue;
     const marker=getRecord<{at:string;ids:string[]}>('push-cursor',key)||{at:d.since,ids:[]};
     const rows=database().prepare('SELECT id,kind,post,created,seen FROM interaction_notifications WHERE owner=? AND created>=? ORDER BY created,id LIMIT 200').all(owner,marker.at);
     for(const row of rows){if(!valid(d))break;const at=String(row.created),id=String(row.id);if(at===marker.at&&marker.ids.includes(id))continue;if(at!==marker.at){marker.at=at;marker.ids=[]}marker.ids.push(id);const current=pref(owner);transaction(()=>{putRecord('push-cursor',key,marker);if(!row.seen&&(row.kind==='comment'&&current.comments||row.kind==='reaction'&&current.reactions)&&!urlBlocked(owner,String(row.post)))enqueue(key,{key:String(row.kind),name:'',count:1,kind:row.kind==='comment'?'comment':'reaction',post:String(row.post)})})}
     const b=pending(key),current=pref(owner);if(!b||!batchDue(b,current.interval??5))continue;
     const events=b.events.filter(e=>e.kind==='comment'?current.comments&&!urlBlocked(owner,e.post||''):e.kind==='reaction'?current.reactions&&!urlBlocked(owner,e.post||''):Object.hasOwn(current.sources,e.key));
     if(!events.length){clearBatch(key);continue}
     const groups=splitPushEvents(events);
     let remaining=events;const deliveryIds={...b.deliveryIds};
     for(const [group,items] of groups){
      const count=group==='feed'?feedPushUnread(feeds,items,current.sources):Math.min(items.reduce((n,e)=>n+e.count,0),interactionPushUnread(owner,group));
      const message=pushSummary(group,count);
      const id=deliveryIds[group]??randomUUID();deliveryIds[group]=id;
      // Persist the opaque batch ID before I/O, including ambiguous delivery failures.
      if(count)putRecord('push-batch',key,{...b,events:remaining,deliveryIds});
      const result=count?await deliver(d,key,message.body,message.path,{group,count,id}):{ok:true as const};
      if(!sameDevice(key,d))break;
      if(result.ok||result.reason!=='delivery'){remaining=remaining.filter(e=>!items.includes(e));delete deliveryIds[group]}
      if(!remaining.length)clearBatch(key);else putRecord('push-batch',key,{...b,events:remaining,deliveryIds,retryAt:Date.now()+60000});
      if(!valid(d))break;
     }
    }
   }catch(e){console.warn('Push refresh failed',e instanceof Error?e.name:'unknown')}
  }
 }finally{busy=false}
}

// Direct-message push uses a separate durable queue and never joins feed batches.
export function interactionPushUnread(owner:string,group:'comments'|'reactions'){
 const kind=group==='comments'?'comment':'reaction';
 const rows=database().prepare('SELECT post,count(*) AS n FROM interaction_notifications WHERE owner=? AND kind=? AND seen=0 GROUP BY post').all(owner,kind);
 return rows.reduce((n,r)=>n+(urlBlocked(owner,String(r.post))?0:Number(r.n)),0);
}
export function messagePushUnread(owner:string){
 if(!messageSettings(owner).push)return 0;
 const rows=database().prepare("SELECT m.peer,count(*) AS n FROM dm_messages m JOIN dm_threads t ON t.owner=m.owner AND t.peer=m.peer WHERE m.owner=? AND m.seen=0 AND t.state!='blocked' AND t.muted=0 GROUP BY m.peer").all(owner);
 return rows.reduce((n,r)=>{const peer=String(r.peer);return n+(familyPeerAllowed(owner,peer)&&!urlBlocked(owner,peer)&&!blocked(new URL(peer).origin)?Number(r.n):0)},0);
}
export async function deliverMessagePush(owner:string,previous:string[],allowed:()=>boolean,messageId:string){
 const done=new Set(previous);let retry=false;
 for(const key of recordIds('push-device')){
  if(!allowed())break;
  const d=device(key);if(!d||d.owner!==owner||!valid(d)||done.has(key))continue;
  if(!messagePushUnread(owner)){done.add(key);continue}
  const message=pushSummary('messages',1),result=await deliver(d,key,message.body,message.path,{group:'messages',count:1,id:messageId});
  if(result.ok||result.reason!=='delivery')done.add(key);else retry=true;
 }
 return {done:[...done],retry};
}
