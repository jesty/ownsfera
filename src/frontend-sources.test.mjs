import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToString} from 'react-dom/server';
import {filterFollowedRows} from '../social/features/sources/filter.ts';
import {FollowedList} from '../social/features/sources/followed-list.tsx';
import {InterestPicker} from '../social/features/sources/interest-picker.tsx';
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

