import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {act,create} from 'react-test-renderer';
import {useStoryWakeLock} from '../social/features/stories/use-story-wake-lock.ts';

async function fixture(fn){
 const old=new Map(),doc=Object.assign(new EventTarget(),{visibilityState:'visible'}),locks=[],requests=[];
 const makeLock=()=>{const sentinel=Object.assign(new EventTarget(),{released:false,async release(){this.released=true;this.dispatchEvent(new Event('release'))}});locks.push(sentinel);return sentinel};
 const nav={wakeLock:{request:async type=>{requests.push(type);return makeLock()}}};
 for(const [k,v] of Object.entries({document:doc,navigator:nav,IS_REACT_ACT_ENVIRONMENT:true})){old.set(k,Object.getOwnPropertyDescriptor(globalThis,k));Object.defineProperty(globalThis,k,{configurable:true,value:v})}
 let root;
 function Probe({enabled}){useStoryWakeLock(enabled);return null}
 const mount=async(enabled=true)=>{await act(async()=>{root=create(React.createElement(Probe,{enabled}))})};
 const update=async enabled=>act(async()=>root.update(React.createElement(Probe,{enabled})));
 const unmount=async()=>{if(root){await act(async()=>root.unmount());root=null}};
 const visibility=async state=>act(async()=>{doc.visibilityState=state;doc.dispatchEvent(new Event('visibilitychange'))});
 try{await fn({mount,update,unmount,visibility,nav,locks,requests,makeLock})}
 finally{await unmount();for(const [k,d] of old){if(d)Object.defineProperty(globalThis,k,d);else Reflect.deleteProperty(globalThis,k)}}
}
test('story wake lock follows viewer and visibility without duplicate acquisitions',async()=>fixture(async({mount,update,unmount,visibility,locks,requests})=>{
 await mount(false);assert.equal(requests.length,0);
 await update(true);assert.deepEqual(requests,['screen']);
 await visibility('visible');assert.equal(requests.length,1);
 await visibility('hidden');assert.equal(locks[0].released,true);
 await visibility('visible');assert.equal(requests.length,2);
 await act(async()=>locks[1].release());
 await visibility('visible');assert.equal(requests.length,3);
 await unmount();assert.equal(locks[2].released,true);
}));
test('late wake lock grants are released after closing or hiding the viewer',async()=>fixture(async({mount,unmount,visibility,nav,makeLock,locks})=>{
 let resolve;
 nav.wakeLock.request=()=>new Promise(r=>{resolve=r});
 await mount();await visibility('hidden');await visibility('visible');
 await act(async()=>resolve(makeLock()));assert.equal(locks[0].released,true);
 await unmount();await act(async()=>resolve(makeLock()));assert.equal(locks[1].released,true);
}));
test('unsupported or denied wake lock does not break stories',async()=>fixture(async({mount,update,visibility,nav,requests})=>{
 const api=nav.wakeLock;delete nav.wakeLock;
 await mount();assert.equal(requests.length,0);
 await update(false);nav.wakeLock=api;nav.wakeLock.request=async()=>{requests.push('denied');throw Error('denied')};
 await update(true);assert.deepEqual(requests,['denied']);
 await visibility('hidden');await visibility('visible');assert.deepEqual(requests,['denied','denied']);
}));
