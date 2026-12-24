import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {act,create} from 'react-test-renderer';
import {useSocialSession} from '../social/features/session/use-social-session.ts';
import {useTimeline} from '../social/features/feed/use-timeline.ts';
import {defaultAlgorithm} from '../src/shared/feed-algorithm.ts';

const post={id:'a',title:'A',link:'https://example.com/a',publishedAt:'2026-01-01'};
const feed={slug:'source',name:'Source',type:'rss',items:[post]};
const archived={slug:'old-search',name:'Historical saved search',type:'auction',items:[{...post,id:'legacy'}]};
const initial={feeds:[feed],profile:{nick:'Name',bio:'Bio',link:''},seen:[],read:[],timeline:[{feedSlug:'source',item:post}],timelinePage:{cursor:'next',token:'token',total:2}};
async function fixture(fn){
 const old=new Map(),requests=[],roots=[];
 let handler=()=>initial;
 const document=Object.assign(new EventTarget(),{hidden:false});
 const window={__VW_ACCOUNT_ID__:'profile',__VW_GUEST_MODE__:true};
 const storage={'ownsfera-social-preview-profile':'old',other:'keep',removeItem(key){delete this[key]}};
 for(const [k,v] of Object.entries({window,document,localStorage:storage,IS_REACT_ACT_ENVIRONMENT:true,fetch:async(url,init)=>{requests.push([url,init]);try{return new Response(JSON.stringify(handler(url,init)),{status:200})}catch(e){return new Response(JSON.stringify({error:e.message}),{status:400})}}})){old.set(k,Object.getOwnPropertyDescriptor(globalThis,k));Object.defineProperty(globalThis,k,{configurable:true,value:v})}
 const mount=async(Probe)=>{let r;await act(async()=>{r=create(React.createElement(Probe))});roots.push(r);return r};
 try{await fn({mount,requests,document,storage,respond:f=>{handler=f}})}
 finally{for(const r of roots)await act(async()=>r.unmount());for(const [k,d] of old){if(d)Object.defineProperty(globalThis,k,d);else Reflect.deleteProperty(globalThis,k)}}
}
test('session reload preserves in-memory timeline during background updates and reports failures',async()=>fixture(async({mount,respond,storage,requests})=>{
 let session,state,error,offline,updates,nick;
 const baseline={current:null},scrollingPages={current:false};
 await mount(()=>{const [current,setState]=React.useState(null);state=current;session=useSocialSession({activeFeed:null,baseline,scrollingPages,setNewPosts:v=>updates=v,setState,setNotificationUnread(){},setNick:v=>nick=v,setBio(){},setHomepage(){},setOffline:v=>offline=v,setError:v=>error=v,setLoading(){},setPushSettings(){},page:'/social',working:false});return null});
 assert.ok(requests.some(([url])=>url.includes('state?')&&new URLSearchParams(url.split('?')[1]).get('auctions')==='0'&&new URLSearchParams(url.split('?')[1]).get('feeds')==='1'));assert.equal(nick,'Name');assert.equal(state.timeline.length,1);assert.equal(storage['ownsfera-social-preview-profile'],undefined);
 respond(()=>({...initial,updateKeys:[{key:'source:a'},{key:'source:b'}],timeline:[]}));
 await act(async()=>session.reload(true));assert.equal(updates,1);assert.equal(state.timeline.length,1);
 respond(()=>{throw Error('Network failed')});await act(async()=>session.reload());assert.equal(offline,true);assert.match(error,/Network failed/);
}));
test('timeline loads the next cursor and marks reads without replacing the current feed',async()=>fixture(async({mount,respond,requests,document})=>{
 const algorithm=defaultAlgorithm();
 let result,state,count;const ref=v=>({current:v});const pageRequest=ref(false),scrollingPages=ref(false),scopeVersion=ref(0),timelineEnd=ref(null);
 respond(url=>url.includes('timeline?')?{items:[{feedSlug:'source',item:{...post,id:'b'}}],token:'token',cursor:null,total:2}:{});
 await mount(()=>{const [current,setState]=React.useState({...initial,feeds:[feed,archived],timeline:[...initial.timeline,{feedSlug:archived.slug,item:archived.items[0]}]}),[visible,setVisibleCount]=React.useState(40),[busy,setPageBusy]=React.useState(false);state=current;count=visible;result=useTimeline({state:current,setState,activeFeed:null,filter,algorithm,page:'/social',pageRequest,scrollingPages,scopeVersion,setPageBusy,setVisibleCount,visibleCount:visible,pageBusy:busy,timelineEnd,reload:async()=>{},setError(){}});return null});
 assert.equal(result.timeline.length,1);assert.deepEqual(result.feeds.map(f=>f.slug),['source']);assert.deepEqual(result.stories.map(f=>f.slug),['source']);await act(async()=>result.loadNext());assert.equal(result.timeline.length,2);assert.equal(count,80);assert.equal(result.hasMore,false);assert.ok(requests.some(([url])=>url.includes('timeline?')&&new URLSearchParams(url.split('?')[1]).get('auctions')==='0'&&new URLSearchParams(url.split('?')[1]).get('feeds')==='1'));
 await act(async()=>result.autoMarkRead('source:a'));assert.ok(state.read.includes('source:a'));document.hidden=true;await act(async()=>document.dispatchEvent(new Event('visibilitychange')));assert.ok(requests.some(([url])=>url.endsWith('/read')));
}));
