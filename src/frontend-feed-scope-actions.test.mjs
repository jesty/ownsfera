import test from 'node:test';
import assert from 'node:assert/strict';
import React,{useState,useRef} from 'react';
import {act,create} from 'react-test-renderer';
import {useTimelineScope} from '../social/features/feed/use-timeline-scope.ts';
import {algorithmActions} from '../social/features/feed/algorithm-actions.ts';
import {useMarkSeen} from '../social/features/stories/use-mark-seen.ts';
import {defaultAlgorithm} from '../src/shared/feed-algorithm.ts';
const h=React.createElement;
async function fixture(fn){
 const old=new Map(),roots=[],events=[],requests=[];
 const globals={window:{__VW_ACCOUNT_ID__:'profile',scrollTo:(...args)=>events.push(['scroll',...args])},IS_REACT_ACT_ENVIRONMENT:true,fetch:async(url,init)=>{requests.push([url,init]);return new Response('{}',{status:200})}};
 for(const [k,v] of Object.entries(globals)){old.set(k,Object.getOwnPropertyDescriptor(globalThis,k));Object.defineProperty(globalThis,k,{configurable:true,value:v})}
 const mount=async(element)=>{let r;await act(async()=>{r=create(element)});roots.push(r);return r};
 try{await fn({mount,events,requests})}finally{for(const r of roots)await act(async()=>r.unmount());for(const [k,d] of old){if(d)Object.defineProperty(globalThis,k,d);else Reflect.deleteProperty(globalThis,k)}}
}
test('timeline scope resets pagination on navigation and preserves refresh/load behavior',async()=>fixture(async({mount,events})=>{
 let value;function Probe({page}){value=useTimelineScope(null,page);return null}
 const r=await mount(h(Probe,{page:'/social'}));
 assert.equal(value.visibleCount,40);const version=value.scopeVersion.current;
 await act(async()=>{value.setVisibleCount(120);value.setNewPosts(5);value.setPageBusy(true);value.pageRequest.current=true;value.scrollingPages.current=true;value.baseline.current=new Set(['old'])});
 await act(async()=>r.update(h(Probe,{page:'/social/f/test'})));
 assert.equal(value.visibleCount,40);assert.equal(value.newPosts,0);assert.equal(value.pageBusy,false);assert.equal(value.pageRequest.current,false);assert.equal(value.scrollingPages.current,false);assert.equal(value.baseline.current,null);assert.equal(value.scopeVersion.current,version+1);
 await act(async()=>value.loadMore(90,async()=>events.push(['load'])));assert.equal(value.visibleCount,80);
 await act(async()=>value.loadMore(80,async()=>events.push(['load'])));assert.deepEqual(events,[['load']]);
 await act(async()=>value.refreshTimeline(async()=>events.push(['reload'])));assert.equal(value.visibleCount,40);assert.deepEqual(events.slice(-2),[['scroll',0,0],['reload']]);
}));
test('algorithm changes preserve other settings and omit normal priority overrides',async()=>fixture(async({requests})=>{
 const algorithm={...defaultAlgorithm(),priorities:{old:'high',keep:'low'}};
 const a=algorithmActions(algorithm,async fn=>{await fn()});
 a.setPriority('old','normal');a.setPriority('new','high');a.updateAlgorithm({priorities:{only:'low'}});a.saveAlgorithm(algorithm);
 const bodies=requests.map(([url,init])=>{assert.equal(url,'/api/social/algorithm');assert.equal(init.method,'PUT');return JSON.parse(init.body)});
 assert.deepEqual(bodies[0].priorities,{keep:'low'});assert.deepEqual(bodies[1].priorities,{old:'high',keep:'low',new:'high'});assert.deepEqual(bodies[2].priorities,{only:'low'});assert.deepEqual(bodies[3],algorithm);assert.deepEqual(algorithm.priorities,{old:'high',keep:'low'});
}));
test('story seen controller deduplicates locally and batches requests',async()=>fixture(async({mount,requests,events})=>{
 let mark,current,seen;function Probe(){const [state,setState]=useState({seen:['old']});current=state;seen=useRef(new Set());mark=useMarkSeen(seen,setState,v=>events.push(v));return null}await mount(h(Probe));
 await act(async()=>mark([]));assert.equal(requests.length,0);
 const ids=Array.from({length:1001},(_,i)=>'id-'+i);await act(async()=>mark([...ids,ids[0]]));
 assert.equal(seen.current.size,1001);assert.equal(current.seen.length,1002);assert.equal(requests.length,2);assert.equal(JSON.parse(requests[0][1].body).ids.length,1000);assert.deepEqual(JSON.parse(requests[1][1].body).ids,['id-1000']);assert.equal(events.length,0);
}));
