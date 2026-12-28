import test from 'node:test';
import assert from 'node:assert/strict';
import {profileFollowAction} from '../social/features/profiles/profile-follow-actions.ts';

async function fixture(fn){
 const old=new Map(),events=[];
 let fail=false;
 const globals={location:{origin:'https://instance.example'},window:{__VW_ACCOUNT_ID__:'child',__VW_PRINCIPAL_ID__:'parent'},fetch:async(url,init)=>{
  events.push(['request',url,init.method,init.headers['X-Ownsfera-Profile'],init.body]);
  return new Response(JSON.stringify(fail?{error:'Failed'}:{}),{status:fail?400:200});
 }};
 for(const [key,value] of Object.entries(globals)){old.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{configurable:true,value})}
 const action=profileFollowAction(async cb=>{await cb()},path=>events.push(['nav',path]),path=>events.push(['replace',path]));
 try{await fn({events,action,failRequest:()=>{fail=true}})}finally{for(const [key,d] of old){if(d)Object.defineProperty(globalThis,key,d);else Reflect.deleteProperty(globalThis,key)}}
}
const path='/social/u/'+'a'.repeat(40)+'/';
test('unfollowing replaces the removed in-app subscription with the same local person profile',async()=>fixture(async({events,action})=>{
 await action('https://instance.example'+path,'user-a');
 assert.deepEqual(events,[['request','/api/social/sources/user-a','DELETE','child',undefined],['replace',path+'?profile=child']]);
}));
test('unfollowing a federated person keeps their canonical profile without leaking delegated identity',async()=>fixture(async({events,action})=>{
 await action('https://remote.example'+path+'rss.xml','rss-a');
 assert.deepEqual(events,[['request','/api/social/sources/rss-a','DELETE','child',undefined],['replace','https://remote.example'+path]]);
}));
test('following and removing non-person sources preserve existing actions',async()=>fixture(async({events,action})=>{
 const url='https://instance.example'+path;
 await action(url);
 assert.deepEqual(events,[['request','/api/social/sources','POST','child',JSON.stringify({url})]]);
 await action('https://news.example/rss','rss-news');
 assert.deepEqual(events.slice(1),[['request','/api/social/sources/rss-news','DELETE','child',undefined],['nav','/social']]);
}));
test('a failed removal leaves the current page unchanged',async()=>fixture(async({events,action,failRequest})=>{
 failRequest();
 await assert.rejects(action('https://instance.example'+path,'user-a'),/Failed/);
 assert.equal(events.length,1);
}));
