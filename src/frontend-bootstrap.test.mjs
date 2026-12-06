import test from 'node:test';
import assert from 'node:assert/strict';

test('frontend bootstrap ignores an absent private root and handles invalid public story data', async t=>{
 const seen=[];
 const root={};
 const data={textContent:'{invalid json'};
 const previous=Object.getOwnPropertyDescriptor(globalThis,'document');
 Object.defineProperty(globalThis,'document',{configurable:true,value:{
  getElementById(id){
   seen.push(id);
   if(id==='public-stories-root')return root;
   if(id==='public-stories-data')return data;
   return null;
  }
 }});
 const warn=t.mock.method(console,'warn',()=>{});
 try{
  await import('../social/main.tsx');
  assert.deepEqual(seen,['social-root','public-stories-root','public-stories-data']);
  assert.equal(warn.mock.callCount(),1);
  assert.equal(warn.mock.calls[0].arguments[0],'Public stories unavailable');
  assert.ok(warn.mock.calls[0].arguments[1] instanceof SyntaxError);
 }finally{
  if(previous)Object.defineProperty(globalThis,'document',previous);
  else Reflect.deleteProperty(globalThis,'document');
 }
});

 test('app renders the authenticated shell with publication overlays', async()=>{
 const loc=new URL('https://instance.example/social');
 const globals={window:{location:loc,__VW_GUEST_MODE__:true},location:loc,document:{getElementById:()=>null},localStorage:{getItem:()=>null}};
 const old=new Map();
 for(const [key,value] of Object.entries(globals)){old.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{configurable:true,value})}
 try{
 const {App}=await import('../social/main.tsx');
 const {createElement}=await import('react');
 const {renderToStaticMarkup}=await import('react-dom/server');
 const html=renderToStaticMarkup(createElement(App));
 assert.match(html,/sw-social-shell/);
 assert.match(html,/Loading timeline/);
 assert.match(html,/Create or follow a feed/);
 assert.doesNotMatch(html,/sw-story-overlay/);
 }finally{for(const [key,d] of old){if(d)Object.defineProperty(globalThis,key,d);else Reflect.deleteProperty(globalThis,key)}}
 });
