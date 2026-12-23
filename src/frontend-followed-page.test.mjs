import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {act,create} from 'react-test-renderer';
import {FollowedPage} from '../social/pages/followed.tsx';
import {FollowedList} from '../social/features/sources/followed-list.tsx';
import {sourceRows,searchRows} from '../social/features/sources/followed-rows.ts';
import {defaultAlgorithm} from '../src/shared/feed-algorithm.ts';
const now=Date.parse('2026-01-01T00:00:00Z');
const sources=[{slug:'local',type:'user',name:'Local',url:'https://example.org/local'},{slug:'remote',type:'rss',ownsfera:true,name:'Remote',url:'https://example.org/remote'},{slug:'rss',type:'rss',name:'RSS',url:'https://example.org/feed'}];
const feeds=[{slug:'local',checkedAt:'2025-12-31T23:00:00Z',expires:now-1,error:'offline'},{slug:'remote',checkedAt:'2025-12-31T23:00:00Z'},{slug:'rss',expires:now+60000},{slug:'search',watchId:'watch'}];
const watches=[{id:'watch',name:'Search',url:'https://example.org/search',estimatedNextFetchMinutes:5},{id:'missing',name:'Missing',url:'https://example.org/other',estimatedNextFetchMinutes:null}];
async function fixture(fn){
 const old=new Map(),roots=[],events=[],requests=[];
 const loc={origin:'https://example.org',pathname:'/social/settings'};
 const win={location:loc,__VW_ACCOUNT_ID__:'profile',confirm:()=>true,SW_confirmSensitive:async()=>events.push(['passkey'])};
 for(const [k,v] of Object.entries({window:win,location:loc,IS_REACT_ACT_ENVIRONMENT:true,fetch:async(url,init)=>{requests.push([url,init]);return new Response('{}',{status:200})}})){old.set(k,Object.getOwnPropertyDescriptor(globalThis,k));Object.defineProperty(globalThis,k,{configurable:true,value:v})}
 const mount=async(element)=>{let r;await act(async()=>{r=create(element)});roots.push(r);return r};
 try{await fn({mount,events,requests,win})}finally{for(const r of roots)await act(async()=>r.unmount());for(const [k,d] of old){if(d)Object.defineProperty(globalThis,k,d);else Reflect.deleteProperty(globalThis,k)}}
}
test('followed row projections preserve groups, schedules, errors and priority',async()=>fixture(async()=>{
 const r=sourceRows(sources,feeds,{local:'high'},['source:local'],now);
 assert.deepEqual(r.ownRows.map(x=>x.id),['local','remote']);assert.equal(r.ownRows[0].local,true);assert.equal(r.ownRows[1].local,false);assert.equal(r.ownRows[0].notify,true);assert.equal(r.ownRows[0].priority,'high');assert.match(r.ownRows[0].next,/On next refresh/);assert.equal(r.ownRows[1].next,'On next refresh');assert.equal(r.otherRows[0].id,'rss');assert.ok(r.otherRows[0].next);assert.equal(r.ownRows[0].error,'offline');
 assert.equal(sourceRows([{slug:'x',type:'rss'}],[],{},undefined,now).otherRows[0].next,undefined);
 const w=searchRows(watches,feeds,{search:'high'});assert.equal(w[0].priority,'high');assert.equal(w[0].notify,undefined);assert.equal(w[0].next,undefined);assert.equal(w[1].next,undefined);assert.equal(w[1].priority,'normal');
}));
test('followed page dispatches source and search actions with correct identifiers',async()=>fixture(async({mount,events,requests})=>{
 const props={state:{sources,feeds},followedWatches:watches,algorithm:defaultAlgorithm(),pushSettings:{sources:[]},working:false,pushBusy:false,blacklistEditable:true,changePush:(...v)=>events.push(['push',...v]),setPriority:(...v)=>events.push(['priority',...v]),doAction:async f=>{await f()},reloadWatches:async()=>events.push(['reload'])};
 const r=await mount(React.createElement(FollowedPage,props));const [own,other,search]=r.root.findAllByType(FollowedList).map(n=>n.props);
 assert.equal(own.rows.length,2);assert.equal(other.rows.length,1);assert.equal(search.rows.length,2);assert.equal(search.heading,'Saved searches');assert.equal(search.onNotify,undefined);
 await act(async()=>{own.onNotify('local',true);search.onPriority('watch','high');search.onPriority('missing','high');own.onPriority('local','high')});
 assert.deepEqual(events,[['push','source:local',true],['priority','search','high'],['priority','local','high']]);
 await act(async()=>own.onEdit('local','Renamed'));await act(async()=>other.onRemove('rss'));await act(async()=>search.onEdit('watch','Renamed search'));await act(async()=>search.onRemove('watch'));await act(async()=>own.onBlacklist('https://example.org/local'));
 assert.deepEqual(requests.map(([u,i])=>[u,i.method]),[['/api/social/sources/local','PATCH'],['/api/social/sources/rss','DELETE'],['/api/watches/watch','PATCH'],['/api/watches/watch','DELETE'],['/api/blacklist','POST']]);
 assert.equal(events.filter(e=>e[0]==='reload').length,2);assert.equal(events.filter(e=>e[0]==='passkey').length,1);
 await act(async()=>r.update(React.createElement(FollowedPage,{...props,pushSettings:null,blacklistEditable:false,pushBusy:true})));for(const n of r.root.findAllByType(FollowedList)){assert.equal(n.props.onNotify,undefined);assert.equal(n.props.onBlacklist,undefined);assert.equal(n.props.working,true)}
 await act(async()=>r.update(React.createElement(FollowedPage,{...props,followedWatches:[]})));assert.equal(r.root.findAllByType(FollowedList).length,2);
}));
