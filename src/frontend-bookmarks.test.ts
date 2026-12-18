import test from 'node:test';
import assert from 'node:assert/strict';
import {fetchBookmarks,toggleBookmark} from '../social/features/bookmarks/service.js';

test('bookmark service saves, removes and reloads without confusing kinds',async t=>{
 const old=Object.getOwnPropertyDescriptor(globalThis,'window');
 Object.defineProperty(globalThis,'window',{configurable:true,value:{__VW_ACCOUNT_ID__:'profile'}});
 const url='https://example.com/post';
 const saved={id:'saved',kind:'post' as const,title:'Post',url,sourceUrl:url,sourceName:'Feed',savedAt:'2026-01-01'};
 const calls:{url:string;method:string;body:unknown}[]=[];
 let records=[saved];
 t.mock.method(globalThis,'fetch',async(input:unknown,init:RequestInit)=>{
  assert.equal((init.headers as Record<string,string>)['X-Ownsfera-Profile'],'profile');
  calls.push({url:String(input),method:init.method||'GET',body:init.body});
  if(init.method==='DELETE')records=[];
  if(init.method==='POST')records=[saved];
  return new Response(JSON.stringify({bookmarks:records}));
 });
 try{
  assert.deepEqual(await fetchBookmarks(),[saved]);
  assert.deepEqual(await toggleBookmark([saved],'search',url,{url}),[saved]);
  assert.deepEqual(await toggleBookmark([saved],'post',url,{}),[]);
  assert.deepEqual(calls.map(c=>[c.url,c.method]),[['/api/social/bookmarks','GET'],['/api/social/bookmarks','POST'],['/api/social/bookmarks','GET'],['/api/social/bookmarks/saved','DELETE'],['/api/social/bookmarks','GET']]);
  assert.equal(calls[1].body,JSON.stringify({kind:'search',url}));
 }finally{if(old)Object.defineProperty(globalThis,'window',old);else Reflect.deleteProperty(globalThis,'window')}
});
test('failed bookmark mutation propagates server error without reloading',async t=>{
 const old=Object.getOwnPropertyDescriptor(globalThis,'window');
 Object.defineProperty(globalThis,'window',{configurable:true,value:{}});
 const fetchMock=t.mock.method(globalThis,'fetch',async()=>new Response('{"error":"Bookmark limit reached"}',{status:400}));
 try{await assert.rejects(toggleBookmark([],'post','https://example.com',{}),/Bookmark limit reached/);assert.equal(fetchMock.mock.callCount(),1)}
 finally{if(old)Object.defineProperty(globalThis,'window',old);else Reflect.deleteProperty(globalThis,'window')}
});
