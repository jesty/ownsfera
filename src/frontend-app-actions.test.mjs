import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {act,create} from 'react-test-renderer';
import {useSubmitPublication} from '../social/features/publications/use-submit-publication.ts';
import {useFollowLink} from '../social/features/sources/use-follow-link.ts';
async function fixture(fn){
 const old=new Map(),requests=[],events=[],roots=[];
 const loc={origin:'https://example.com',pathname:'/social',search:''};
 let respond=()=>({});
 const window={__VW_ACCOUNT_ID__:'profile',location:loc,history:{replaceState(){}}};
 for(const [k,v] of Object.entries({window,location:loc,IS_REACT_ACT_ENVIRONMENT:true,fetch:async(url,init)=>{requests.push([url,init]);try{return new Response(JSON.stringify(respond(url,init)),{status:200})}catch(e){return new Response(JSON.stringify({error:e.message}),{status:400})}}})){old.set(k,Object.getOwnPropertyDescriptor(globalThis,k));Object.defineProperty(globalThis,k,{configurable:true,value:v})}
 const setters=Object.fromEntries(['setKind','setAdv','setAiGenerated','setAgeRating','setAdProviderId','setTitle','setContent','setFile','setLink','setAlreadyFollowingNotice','setPublicationTab','setCandidates','setSharedChoice','setError','setUrl','setWorking','setSourceName','nav'].map(k=>[k,v=>events.push([k,v])]));
 const mount=async(Probe)=>{let r;await act(async()=>{r=create(React.createElement(Probe))});roots.push(r);return r};
 try{await fn({requests,events,setters,mount,respond:f=>{respond=f}})}
 finally{for(const r of roots)await act(async()=>r.unmount());for(const [k,d] of old){if(d)Object.defineProperty(globalThis,k,d);else Reflect.deleteProperty(globalThis,k)}}
}
test('publication submission preserves payload, resets composer and opens profile',async()=>fixture(async({requests,events,setters})=>{
 const submit=useSubmitPublication({...setters,kind:'post',extraPhotos:[],file:null,preparedFile:null,previewBusy:false,storyDesign:{},adv:false,aiGenerated:true,adProviderId:'',title:'Title',content:'Text',link:'',doAction:async f=>{await f()}});
 await submit({preventDefault(){}});
 const [url,init]=requests[0];assert.match(url,/posts$/);assert.equal(JSON.parse(init.body).aiGenerated,true);assert.equal(JSON.parse(init.body).text,'Text');assert.deepEqual(events.at(-1),['nav','/social/me']);
}));
test('publication submission rejects unprepared attachments and uploads prepared media',async()=>fixture(async({requests,setters,respond})=>{
 const photo=new File(['a'],'photo.jpg',{type:'image/jpeg'});
 const args={...setters,kind:'post',extraPhotos:[],file:photo,preparedFile:null,previewBusy:false,storyDesign:{},adv:false,aiGenerated:false,adProviderId:'',title:'',content:'Text',link:'',doAction:async f=>{await f()}};
 await assert.rejects(useSubmitPublication(args)({preventDefault(){}}),/being prepared/);
 respond(url=>url.includes('/media')?{url:'/api/images/a',kind:'image'}:{});
 await useSubmitPublication({...args,preparedFile:photo})({preventDefault(){}});
 assert.equal(requests[0][1].body,photo);assert.equal(JSON.parse(requests[1][1].body).image,'/api/images/a');
}));
test('follow controller handles invalid URLs, discovered feeds, and ambiguous sites',async()=>fixture(async({mount,respond,requests,events,setters})=>{
 let follow;await mount(()=>{follow=useFollowLink({...setters,page:'/social',reload:async()=>{}});return null});
 await act(async()=>follow('not a url'));assert.ok(events.some(e=>e[0]==='setError'&&e[1]));
 respond(url=>url.endsWith('/discover')?{candidates:[{url:'https://example.org/rss',name:'Feed'}]}:url.endsWith('/state')?{sources:[]}:{});
 await act(async()=>follow('https://example.org/'));assert.ok(requests.some(([url,init])=>url.endsWith('/sources')&&init.method==='POST'));
 requests.length=0;events.length=0;
 await act(async()=>follow('https://example.org/','shared note','',true));assert.ok(!requests.some(([url])=>url.endsWith('/sources')));assert.ok(events.some(e=>e[0]==='setSourceName'&&e[1]==='Feed'));assert.ok(events.some(e=>e[0]==='setSharedChoice'&&e[1]?.note==='shared note'));
 await act(async()=>follow('https://www.vinted.it/catalog?search_text=coat','','',true));assert.ok(!requests.some(([url])=>url.endsWith('/watches')));
 respond(()=>{throw Error('Not found')});await act(async()=>follow('https://example.org/'));assert.ok(events.some(e=>e[0]==='setSharedChoice'&&e[1]?.reason==='uncertain'));
}));

test('Bandcamp discovery errors stay on follow screen with original post or story choice',async()=>fixture(async({mount,respond,events,setters,requests})=>{
 let follow;await mount(()=>{follow=useFollowLink({...setters,page:'/social',reload:async()=>{}});return null});
 const url='https://queenofsaba.bandcamp.com/community?from=share';
 respond(()=>{throw Error('Bandcamp music catalogue metadata unavailable')});
 await act(async()=>follow(url,'caption','',true));
 assert.ok(events.some(e=>e[0]==='setError'&&e[1]==='Bandcamp music catalogue metadata unavailable'));
 assert.ok(events.some(e=>e[0]==='setSharedChoice'&&e[1]?.url===url&&e[1]?.note==='caption'));
 assert.ok(!events.some(e=>e[0]==='nav'));assert.ok(!requests.some(([url])=>url.endsWith('/sources')));
}));
test('circle publications upload media only to the private endpoint and submit explicit audience',async()=>fixture(async({requests,setters,respond})=>{
 const photo=new File(['a'],'photo.jpg',{type:'image/jpeg'});
 const args={...setters,kind:'post',extraPhotos:[],file:photo,preparedFile:photo,previewBusy:false,storyDesign:{},adv:false,aiGenerated:false,adProviderId:'',title:'Private',content:'Text',link:'',doAction:async f=>{await f()}};
 const visibility={kind:'circles',circleIds:['one','two']};
 respond(url=>url.includes('/private-media')?{url:'https://example.com/social/private-media/a',kind:'image'}:{});
 await useSubmitPublication({...args,visibility})({preventDefault(){}});
 assert.equal(requests[0][0],'/api/social/private-media');assert.deepEqual(JSON.parse(requests[1][1].body).visibility,visibility);
 await assert.rejects(useSubmitPublication({...args,visibility:{kind:'circles',circleIds:[]}})({preventDefault(){}}),/Choose at least one circle/);
}));

test('masked public stories always upload the source privately, and reject incomplete masks before upload',async()=>fixture(async({requests,setters,respond})=>{
 const photo=new File(['a'],'photo.jpg',{type:'image/jpeg'});
 const storyDesign={background:'#000000',layers:[],faceMask:{circleId:'one',stickers:[{id:'mask',x:50,y:50,size:30}]}};
 const args={...setters,kind:'story',extraPhotos:[],file:photo,preparedFile:photo,previewBusy:false,storyDesign,adv:false,aiGenerated:false,adProviderId:'',title:'',content:'Photo',link:'',doAction:async f=>{await f()}};
 const go=overrides=>useSubmitPublication({...args,...overrides})({preventDefault(){}});
 await assert.rejects(go({kind:'post'}),/Choose a circle/);
 await assert.rejects(go({visibility:{kind:'private'}}),/Choose a circle/);
 await assert.rejects(go({storyDesign:{...storyDesign,faceMask:{...storyDesign.faceMask,circleId:''}}}),/Choose a circle/);
 assert.equal(requests.length,0);
 respond(url=>url.includes('/private-media')?{url:'https://example.com/social/private-media/a',kind:'image'}:{});
 await go({});
 assert.equal(requests[0][0],'/api/social/private-media');
 assert.deepEqual(JSON.parse(requests[1][1].body).storyDesign.faceMask,storyDesign.faceMask);
 assert.equal(JSON.parse(requests[1][1].body).visibility,undefined);
}));

test('masked post photos are uploaded privately; unmasked gallery slots remain public',async()=>fixture(async({requests,setters,respond})=>{
 const photo=new File(['a'],'photo.jpg',{type:'image/jpeg'});
 const mask={circleId:'one',stickers:[{id:'mask',x:50,y:50,size:30}]};
 const args={...setters,kind:'post',extraPhotos:[],file:photo,preparedFile:photo,previewBusy:false,storyDesign:{},postMasks:new Map([[photo,mask]]),adv:false,aiGenerated:false,adProviderId:'',title:'',content:'Photo',link:'',doAction:async f=>{await f()}};
 const go=overrides=>useSubmitPublication({...args,...overrides})({preventDefault(){}});
 await assert.rejects(go({visibility:{kind:'private'}}),/Choose a circle/);
 await assert.rejects(go({postMasks:new Map([[photo,{...mask,circleId:''}]])}),/Choose a circle/);
 assert.equal(requests.length,0);
 respond(url=>url.includes('/private-media')?{url:'https://example.com/social/private-media/a',kind:'image'}:{});
 await go({});
 assert.equal(requests[0][0],'/api/social/private-media');
 assert.deepEqual(JSON.parse(requests[1][1].body).photoMasks,[{index:0,mask}]);
 assert.equal(JSON.parse(requests[1][1].body).storyDesign,undefined);
}));

test('multi-photo submission preserves each mask index and never sends its original to the public uploader',async()=>fixture(async({requests,setters,respond})=>{
 const oldBitmap=Object.getOwnPropertyDescriptor(globalThis,'createImageBitmap'),oldDoc=Object.getOwnPropertyDescriptor(globalThis,'document');
 Object.defineProperty(globalThis,'createImageBitmap',{configurable:true,value:async()=>({width:64,height:64,close(){}})});
 Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:()=>({getContext:()=>({drawImage(){}}),toBlob:cb=>cb(new Blob(['jpeg'],{type:'image/jpeg'}))})}});
 try{
  const a=new File(['a'],'a.jpg',{type:'image/jpeg'}),b=new File(['b'],'b.jpg',{type:'image/jpeg'}),c=new File(['c'],'c.jpg',{type:'image/jpeg'});
  const mask={circleId:'one',stickers:[{id:'mask',x:50,y:50,size:30}]},mask2={...mask,circleId:'two'};
  let count=0;respond(url=>url.includes('/media')||url.includes('/private-media')?{url:'https://example.com/image'+(++count),kind:'image'}:{});
  await useSubmitPublication({...setters,kind:'post',extraPhotos:[b,c],file:a,preparedFile:a,previewBusy:false,storyDesign:{},postMasks:new Map([[a,mask],[c,mask2]]),adv:false,aiGenerated:false,adProviderId:'',title:'',content:'Photo',link:'',doAction:async f=>{await f()}})({preventDefault(){}});
  assert.deepEqual(requests.map(([url])=>url),['/api/social/private-media','/api/social/media','/api/social/private-media','/api/social/posts']);
  assert.deepEqual(JSON.parse(requests[3][1].body).photoMasks,[{index:0,mask},{index:2,mask:mask2}]);
 }finally{if(oldBitmap)Object.defineProperty(globalThis,'createImageBitmap',oldBitmap);else Reflect.deleteProperty(globalThis,'createImageBitmap');if(oldDoc)Object.defineProperty(globalThis,'document',oldDoc);else Reflect.deleteProperty(globalThis,'document')}
}));
