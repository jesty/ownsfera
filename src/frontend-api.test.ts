import test from 'node:test';
import assert from 'node:assert/strict';
import {api,watchApi} from '../social/api/client.js';

test('frontend API preserves endpoint, selected profile, method and JSON body',async t=>{
 t.mock.method(globalThis,'fetch',async(input:unknown,init:RequestInit)=>{
  assert.equal(input,'/api/social/posts');assert.equal(init.method,'POST');
  assert.deepEqual(init.headers,{'Content-Type':'application/json','X-Ownsfera-Profile':'selected-profile'});
  assert.equal(init.body,'{"text":"Hello"}');return new Response('{"ok":true}');
 });
 const descriptor=Object.getOwnPropertyDescriptor(globalThis,'window');
 Object.defineProperty(globalThis,'window',{configurable:true,value:{__VW_ACCOUNT_ID__:'selected-profile'}});
 try{assert.deepEqual(await api('posts','POST',{text:'Hello'}),{ok:true})}
 finally{if(descriptor)Object.defineProperty(globalThis,'window',descriptor);else Reflect.deleteProperty(globalThis,'window')}
});
test('watch API defaults to GET and omits body without selected profile',async t=>{
 t.mock.method(globalThis,'fetch',async(input:unknown,init:RequestInit)=>{
  assert.equal(input,'/api/watches');assert.equal(init.method,'GET');assert.equal(init.body,undefined);
  assert.deepEqual(init.headers,{'Content-Type':'application/json','X-Ownsfera-Profile':''});
  return new Response('[]');
 });
 const descriptor=Object.getOwnPropertyDescriptor(globalThis,'window');
 Object.defineProperty(globalThis,'window',{configurable:true,value:{}});
 try{assert.deepEqual(await watchApi('watches'),[])}
 finally{if(descriptor)Object.defineProperty(globalThis,'window',descriptor);else Reflect.deleteProperty(globalThis,'window')}
});
test('frontend API preserves server error and fallback message',async t=>{
 const descriptor=Object.getOwnPropertyDescriptor(globalThis,'window');
 Object.defineProperty(globalThis,'window',{configurable:true,value:{}});
 const fetchMock=t.mock.method(globalThis,'fetch',async()=>new Response('{"error":"Denied"}',{status:403}));
 try{
  await assert.rejects(api('state'),/Denied/);
  fetchMock.mock.mockImplementation(async()=>new Response('{}',{status:500}));
  await assert.rejects(watchApi('watches'),/Request failed/);
 }finally{if(descriptor)Object.defineProperty(globalThis,'window',descriptor);else Reflect.deleteProperty(globalThis,'window')}
});
