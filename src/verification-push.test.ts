import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reconcileVerificationPush,verificationStateChanged,VERIFICATION_PUSH_MESSAGE,notifyVerificationPush} from './modules/notifications/verification-push.js';

const blocked=(key:string)=>({key,verificationRequired:true});
test('verification alerts target only enabled searches and deduplicate per device until observed recovery',async()=>{
 const enabled=new Set(['watch:a','watch:b','source:news']);let sends=0;
 const send=async()=>{sends++;return true};
 const feeds=[blocked('watch:a'),blocked('watch:a'),blocked('watch:other'),blocked('source:news'),{key:'watch:b'}];
 let state=await reconcileVerificationPush([],feeds,enabled,send);
 assert.deepEqual(state,['watch:a']);assert.equal(sends,1);
 state=await reconcileVerificationPush(JSON.parse(JSON.stringify(state)),feeds,enabled,send);
 assert.equal(sends,1);
 state=await reconcileVerificationPush(state,[],enabled,send);
 assert.deepEqual(state,[]);assert.equal(sends,1);
 state=await reconcileVerificationPush(state,[blocked('watch:a'),blocked('watch:b')],enabled,send);
 assert.deepEqual(state,['watch:a','watch:b']);assert.equal(sends,2);
 assert.deepEqual(await reconcileVerificationPush([],feeds,enabled,send),['watch:a']);
 assert.equal(sends,3); // an independent device has its own receipt
});
test('failed delivery retries only new notifications and removes disabled or recovered searches',async()=>{
 const enabled=new Set(['watch:a','watch:b']);let attempts=0;
 const send=async()=>{attempts++;return attempts===2};
 const feeds=[blocked('watch:a'),blocked('watch:b')];
 let state=await reconcileVerificationPush(['watch:a','watch:old'],feeds,enabled,send);
 assert.deepEqual(state,['watch:a']);
 state=await reconcileVerificationPush(state,feeds,enabled,send);
 assert.deepEqual(state,['watch:a','watch:b']);assert.equal(attempts,2);
 assert.deepEqual(await reconcileVerificationPush(state,feeds,new Set(),send),[]);
 assert.equal(attempts,2);
 assert.equal(verificationStateChanged([],[]),false);
 assert.equal(verificationStateChanged(['watch:a'],['watch:a']),false);
 assert.equal(verificationStateChanged(['watch:a'],['watch:b']),true);
 assert.equal(verificationStateChanged([],state),true);
 assert.equal(VERIFICATION_PUSH_MESSAGE.path,'/social/follow');
 assert.doesNotMatch(VERIFICATION_PUSH_MESSAGE.body,/https?:|cookie|token/i);
});

test('notification receipt is durable only after successful delivery to a still authorized device',async()=>{
 let active=true,success=false,state:string[]=[];const logs:string[]=[];let writes=0,deliveries=0;
 const deps={current:()=>active,read:()=>state,write:(s:string[])=>{writes++;state=s},
  deliver:async(message:typeof VERIFICATION_PUSH_MESSAGE)=>{deliveries++;assert.deepEqual(message,VERIFICATION_PUSH_MESSAGE);return success},
  log:(event:string)=>logs.push(event)};
 const feeds=[blocked('watch:a')],enabled=new Set(['watch:a']);
 assert.equal(await notifyVerificationPush(feeds,enabled,deps),true);
 assert.deepEqual(logs,['not_delivered']);assert.equal(writes,0);
 success=true;assert.equal(await notifyVerificationPush(feeds,enabled,deps),true);
 assert.deepEqual(state,['watch:a']);assert.equal(writes,1);assert.deepEqual(logs,['not_delivered','sent']);
 await notifyVerificationPush(feeds,enabled,deps);assert.equal(deliveries,2);assert.equal(writes,1);
 await notifyVerificationPush([],enabled,deps);assert.deepEqual(state,[]);assert.equal(writes,2);
 assert.equal(await notifyVerificationPush(feeds,enabled,{...deps,deliver:async()=>{active=false;return true}}),false);
 assert.deepEqual(state,[]);assert.equal(writes,2);
 assert.equal(await notifyVerificationPush(feeds,enabled,deps),false);assert.equal(deliveries,2);
});
