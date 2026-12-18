import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {act,create} from 'react-test-renderer';
import {BookmarksPage} from '../social/pages/bookmarks.tsx';
import {usePwaStartup,useSharedComposer} from '../social/hooks/use-pwa-sharing.ts';
const h=React.createElement;
async function fixture(fn){
 const old=new Map(),roots=[],events=[],requests=[],storage=new Map();
 const loc={origin:'https://instance.example',pathname:'/social/create',search:'',replace:v=>events.push(['replace',v])};
 const win={location:loc,__VW_ACCOUNT_ID__:'profile',__VW_PRINCIPAL_ID__:'profile',isSecureContext:true,history:{replaceState:(...v)=>events.push(['history',...v])}};
 const globals={window:win,location:loc,navigator:{serviceWorker:{register:async v=>events.push(['register',v])}},sessionStorage:{getItem:k=>storage.get(k),removeItem:k=>storage.delete(k)},IS_REACT_ACT_ENVIRONMENT:true,fetch:async(url,init)=>{requests.push([url,init]);return new Response('file',{headers:{'content-type':'text/plain','x-shared-filename':'shared.txt'}})}};
 for(const [k,v] of Object.entries(globals)){old.set(k,Object.getOwnPropertyDescriptor(globalThis,k));Object.defineProperty(globalThis,k,{configurable:true,value:v})}
 const mount=async(element)=>{let r;await act(async()=>{r=create(element)});roots.push(r);return r};
 const callbacks=names=>Object.fromEntries(names.split(',').map(k=>[k,(...v)=>events.push([k,...v])]));
 try{await fn({mount,events,requests,callbacks,loc,storage})}finally{for(const r of roots)await act(async()=>r.unmount());for(const [k,d] of old){if(d)Object.defineProperty(globalThis,k,d);else Reflect.deleteProperty(globalThis,k)}}
}
test('bookmarks preserve empty state, local post and search navigation, removal',async()=>fixture(async({mount,events,callbacks})=>{
 const props={bookmarks:[],feeds:[{slug:'search'}],bookmarkBusy:false,...callbacks('nav,changeBookmark')};
 const r=await mount(h(BookmarksPage,props));assert.match(JSON.stringify(r.toJSON()),/No bookmarks yet/);
 const post={id:'p',kind:'post',title:'Saved post',sourceName:'Author',url:'https://instance.example/social/u/'+'a'.repeat(40)+'/post/12345678-1234-1234-1234-123456789012',savedAt:'2026-01-01',description:'Text'};
 const search={...post,id:'s',kind:'search',url:'https://example.org/search',feedSlug:'search',title:'Saved search'};
 await act(async()=>r.update(h(BookmarksPage,{...props,bookmarks:[post,search]})));
 const links=r.root.findAllByType('a');for(const l of links)await act(async()=>l.props.onClick({preventDefault(){}}));
 assert.ok(events.some(e=>e[0]==='nav'&&e[1].startsWith('/social/post/')));assert.ok(events.some(e=>e[0]==='nav'&&e[1]==='/social/f/search'));
 await act(async()=>r.root.findAllByType('button')[0].props.onClick());assert.deepEqual(events.at(-1),['changeBookmark','post',post.url,{}]);
}));
test('PWA startup registers worker and consumes pending shares and errors',async()=>fixture(async({mount,loc,storage,events,callbacks})=>{
 loc.search='?shareError=Expired';storage.set('ownsfera-pending-feed-share','https://example.org/rss');const {setError}=callbacks('setError');
 function Probe(){usePwaStartup(setError);return null}await mount(h(Probe));
 assert.ok(events.some(e=>e[0]==='register'&&e[1]==='/sw.js'));assert.ok(events.some(e=>e[0]==='setError'&&e[1]==='Expired'));assert.ok(events.some(e=>e[0]==='replace'&&e[1].startsWith('/social/follow?add=')));assert.equal(storage.size,0);
}));
test('shared composer hydrates text, link and file only once',async()=>fixture(async({mount,loc,requests,events,callbacks})=>{
 const draft=callbacks('setKind,setAdv,setAiGenerated,setAgeRating,setAdProviderId,setTitle,setContent,setLink,setFile');const {setError}=callbacks('setError');loc.search='?text=Hello&url=https%3A%2F%2Fexample.org&upload=12345678-1234-1234-1234-123456789012';
 function Probe({page}){useSharedComposer(page,draft,setError);return null}const r=await mount(h(Probe,{page:'/social/create'}));
 assert.ok(events.some(e=>e[0]==='setContent'&&e[1]==='Hello'));assert.ok(events.some(e=>e[0]==='setLink'&&e[1]==='https://example.org'));assert.equal(requests.length,1);assert.ok(events.some(e=>e[0]==='setFile'&&e[1]?.name==='shared.txt'));
 await act(async()=>r.update(h(Probe,{page:'/social'})));await act(async()=>r.update(h(Probe,{page:'/social/create'})));assert.equal(requests.length,1);
}));
