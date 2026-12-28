import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {act,create} from 'react-test-renderer';
import {renderToStaticMarkup} from 'react-dom/server';
import {PageStatus} from '../social/app/page-status.tsx';
import {mutationAction} from '../social/app/mutation-action.ts';
import {photoApplyAction} from '../social/features/media/photo-apply-action.ts';
import {useOwnProfiles} from '../social/features/profiles/use-own-profiles.ts';
const h=React.createElement;
async function fixture(fn){
 const old=new Map(),roots=[],events=[],requests=[];
 const globals={window:{},IS_REACT_ACT_ENVIRONMENT:true,requestAnimationFrame:fn=>{fn();return 1},fetch:async(url,init)=>{requests.push([url,init]);return new Response(JSON.stringify({profiles:[{id:'p',name:'Owner'}]}),{status:200})}};
 for(const [k,v] of Object.entries(globals)){old.set(k,Object.getOwnPropertyDescriptor(globalThis,k));Object.defineProperty(globalThis,k,{configurable:true,value:v})}
 const mount=async(element)=>{let r;await act(async()=>{r=create(element)});roots.push(r);return r};
 try{await fn({mount,events,requests,win:globals.window})}finally{for(const r of roots)await act(async()=>r.unmount());for(const [k,d] of old){if(d)Object.defineProperty(globalThis,k,d);else Reflect.deleteProperty(globalThis,k)}}
}
test('mutation action retains busy guard, reload, error and cleanup',async()=>{
 const events=[];const props={working:false,setWorking:v=>events.push(['working',v]),setError:v=>events.push(['error',v]),reload:async()=>events.push(['reload'])};
 await mutationAction({...props,working:true})(async()=>events.push(['run']));assert.deepEqual(events,[]);
 await mutationAction(props)(async()=>events.push(['run']));assert.deepEqual(events,[['working',true],['error',''],['run'],['reload'],['working',false]]);
 events.length=0;await mutationAction(props)(async()=>{throw Error('failed')});assert.deepEqual(events,[['working',true],['error',''],['error','failed'],['working',false]]);
});
test('photo apply action preserves avatar, gallery, composer focus and null guard',async()=>fixture(async({events})=>{
 const photo=new File(['a'],'photo.jpg',{type:'image/jpeg'}),edited=new File(['b'],'edited.jpg',{type:'image/jpeg'});
 const props={photoToEdit:null,saveAvatar:async v=>events.push(['avatar',v]),galleryFiles:[photo,photo],setGalleryFiles:v=>events.push(['gallery',v]),setPhotoToEdit:v=>events.push(['close',v]),setPrimaryFile:v=>events.push(['primary',v]),messageInput:{current:{focus:()=>events.push(['focus'])}}};
 photoApplyAction(props)(edited);assert.deepEqual(events,[]);
 photoApplyAction({...props,photoToEdit:{file:photo,target:'avatar'}})(edited);assert.deepEqual(events,[['avatar',edited]]);
 events.length=0;photoApplyAction({...props,photoToEdit:{file:photo,target:'gallery',index:1}})(edited);assert.deepEqual(events,[['gallery',[photo,edited]],['close',null]]);
 events.length=0;photoApplyAction({...props,photoToEdit:{file:photo,target:'post'}})(edited);assert.deepEqual(events,[['primary',edited],['close',null],['focus']]);
}));
test('menu profiles are fetched only when opened by a non-guest',async()=>fixture(async({mount,requests,win})=>{
 let value;function Probe({menu}){value=useOwnProfiles(menu);return null}const r=await mount(h(Probe,{menu:false}));assert.deepEqual(value,[]);assert.equal(requests.length,0);
 await act(async()=>r.update(h(Probe,{menu:true})));assert.deepEqual(value,[{id:'p',name:'Owner'}]);assert.equal(requests[0][0],'/api/family');assert.equal(requests[0][1].cache,'no-store');
 await act(async()=>r.update(h(Probe,{menu:false})));win.__VW_GUEST_MODE__=true;await act(async()=>r.update(h(Probe,{menu:true})));assert.equal(requests.length,1);
}));
test('page status keeps headings, loading, offline and dismiss behavior',async()=>fixture(async({mount,events})=>{
 const props={section:'timeline',error:'Failure',offline:true,loading:true,setError:v=>events.push(v)};
 const r=await mount(h(PageStatus,props));assert.match(JSON.stringify(r.toJSON()),/Failure/);assert.match(JSON.stringify(r.toJSON()),/Offline or unreachable/);assert.match(JSON.stringify(r.toJSON()),/Loading timeline/);
 await act(async()=>r.root.findByType('button').props.onClick());assert.deepEqual(events,['']);
 for(const [section,label] of [['circles','Trusted circles'],['follow','Follow a source'],['advertising','Advertising'],['algorithm','My algorithm'],['family','Family and profiles'],['health','System'],['push-settings','Notifications'],['federation','Federation security'],['blacklist','Blacklist'],['bookmarks','Bookmarks'],['preferences','Settings'],['settings','Followed']])assert.match(renderToStaticMarkup(h(PageStatus,{...props,section,error:'',offline:false,loading:false})),new RegExp(label));
 assert.doesNotMatch(renderToStaticMarkup(h(PageStatus,{...props,section:'create'})),/<h1|New post|New story/);
}));
