import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToString} from 'react-dom/server';
import {filterFollowedRows} from '../social/features/sources/filter.ts';
import {FollowedList} from '../social/features/sources/followed-list.tsx';
import {InterestPicker} from '../social/features/sources/interest-picker.tsx';
import {searchRows} from '../social/features/sources/followed-rows.ts';
import {MARKETPLACE_VERIFICATION_NOTICE} from '../src/shared/marketplace-access.ts';
import {NotificationBell} from '../social/features/sources/notification-bell.tsx';
const rows=[{id:'a',name:'Alpha',url:'https://example.com/a'},{id:'b',name:'Beta',url:'https://example.com/b',error:'Timeout',priority:'high',notify:true,local:true,extra:'Local feed'}];
test('followed filtering searches fields, prioritizes failures and preserves input',()=>{
 assert.deepEqual(filterFollowedRows(rows,'',false).map(r=>r.id),['b','a']);
 assert.deepEqual(filterFollowedRows(rows,' TIMEOUT ',false).map(r=>r.id),['b']);
 assert.deepEqual(filterFollowedRows(rows,'local feed',false).map(r=>r.id),['b']);
 assert.deepEqual(filterFollowedRows(rows,'example.com/a',false).map(r=>r.id),['a']);
 assert.deepEqual(filterFollowedRows(rows,'',true).map(r=>r.id),['b']);
 assert.deepEqual(filterFollowedRows([rows[0]],'',true),[rows[0]]);
 assert.deepEqual(rows.map(r=>r.id),['a','b']);
});
test('followed list renders failures, priorities, notification states and empty results',()=>{
 const old=new Map(['window','location'].map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
 Object.defineProperty(globalThis,'window',{configurable:true,value:{}});
 Object.defineProperty(globalThis,'location',{configurable:true,value:{origin:'https://instance.example'}});
 const props={heading:'Followed',searchLabel:'Search',empty:'Nothing followed',working:false,onEdit:()=>{},onRemove:()=>{},onPriority:()=>{},onNotify:()=>{},onBlacklist:()=>{}};
 try{
  const html=renderToString(React.createElement(FollowedList,{...props,rows}));
  assert.match(html,/Timeout/);assert.match(html,/Show errors only/);assert.match(html,/High interest/);assert.match(html,/Same server/);assert.match(html,/aria-pressed="true"/);assert.match(html,/Add to blacklist/);assert.ok(html.indexOf('Beta')<html.indexOf('Alpha'));
  assert.match(renderToString(React.createElement(FollowedList,{...props,rows:[]})),/Nothing followed/);
  assert.match(renderToString(React.createElement(InterestPicker,{value:'low',name:'Alpha',disabled:true,onChange:()=>{}})),/Low interest/);
  assert.match(renderToString(React.createElement(NotificationBell,{enabled:false,name:'Alpha',disabled:true,onToggle:()=>{}})),/aria-pressed="false"/);
 }finally{for(const [k,d] of old){if(d)Object.defineProperty(globalThis,k,d);else Reflect.deleteProperty(globalThis,k)}}
});

test('followed Vinted rows explain first scan and active cooldown, retaining existing fetch errors',()=>{
 const now=Date.parse('2026-12-19T10:00:00Z');
 const watches=[{id:'a',name:'Pending',url:'https://www.vinted.it/catalog',initialized:false,estimatedNextFetchMinutes:2},{id:'b',name:'Blocked',url:'https://www.vinted.it/catalog',initialized:true,error:'HTTP 403',retryAt:now+300000,estimatedNextFetchMinutes:5},{id:'c',name:'Ready',url:'https://www.vinted.de/catalog',initialized:true,retryAt:now-1,estimatedNextFetchMinutes:null}];
 const old=new Map(['window','location'].map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
 Object.defineProperty(globalThis,'window',{configurable:true,value:{}});
 Object.defineProperty(globalThis,'location',{configurable:true,value:{origin:'https://instance.example'}});
 try{
  const rows=searchRows(watches,[],{},[],now);
  assert.equal(rows[0].status,'Waiting for first scan');assert.equal(rows[1].status,'Marketplace cooldown');assert.equal(rows[2].status,undefined);
  assert.equal(rows[1].error,'HTTP 403');assert.ok(rows[1].next);
  const html=renderToString(React.createElement(FollowedList,{heading:'Followed searches',searchLabel:'Search',empty:'Nothing followed',working:false,rows,onEdit:()=>{},onRemove:()=>{},onPriority:()=>{}}));
  assert.match(html,/Waiting for first scan/);assert.match(html,/Marketplace cooldown/);assert.match(html,/HTTP 403/);
 }finally{for(const [k,d] of old){if(d)Object.defineProperty(globalThis,k,d);else Reflect.deleteProperty(globalThis,k)}}
});

test('followed search localizes the verification notice and keeps the existing direct link and retry time',()=>{
 const now=Date.parse('2026-12-22T12:00:00Z');
 const url='https://www.vinted.it/catalog?brand_ids%5B%5D=123';
 const watch={id:'challenge',name:'Search',url,initialized:true,error:MARKETPLACE_VERIFICATION_NOTICE,retryAt:now+3600000,estimatedNextFetchMinutes:60};
 const old=new Map(['window','location'].map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
 Object.defineProperty(globalThis,'window',{configurable:true,value:{SW_I18N:{t:key=>key===MARKETPLACE_VERIFICATION_NOTICE?'Verifica richiesta; apri Vinted direttamente':key,date:value=>value}}});
 Object.defineProperty(globalThis,'location',{configurable:true,value:{origin:'https://instance.example'}});
 try{
  const rows=searchRows([watch],[],{},[],now);
  assert.equal(rows[0].error,'Verifica richiesta; apri Vinted direttamente');
  assert.equal(rows[0].status,'Marketplace cooldown');assert.ok(rows[0].next);
  const html=renderToString(React.createElement(FollowedList,{heading:'Followed searches',searchLabel:'Search',empty:'Nothing followed',working:false,rows,onEdit:()=>{},onRemove:()=>{},onPriority:()=>{}}));
  assert.match(html,/Verifica richiesta/);assert.match(html,/Marketplace cooldown/);assert.ok(html.includes('href="'+url+'"'));
  assert.ok(!html.includes(MARKETPLACE_VERIFICATION_NOTICE));assert.match(html,/noopener noreferrer/);
 }finally{for(const [k,d] of old){if(d)Object.defineProperty(globalThis,k,d);else Reflect.deleteProperty(globalThis,k)}}
});
