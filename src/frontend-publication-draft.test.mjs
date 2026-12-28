import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {act,create} from 'react-test-renderer';
import {usePublicationDraft} from '../social/features/publications/use-publication-draft.ts';
async function fixture(fn){
 const errors=[],revoked=[],created=[];
 const old=new Map();
 class Reader{readAsDataURL(file){this.result='data:'+file.type+';base64,AA';this.onload()}}
 const values={window:{},fetch:async()=>new Response(JSON.stringify({kind:'video',url:'https://example.org/processed.mp4',duration:8}),{status:201}),FileReader:Reader,IS_REACT_ACT_ENVIRONMENT:true,requestAnimationFrame:fn=>{fn();return 1},cancelAnimationFrame:()=>{}};
 for(const [k,v] of Object.entries(values)){old.set(k,Object.getOwnPropertyDescriptor(globalThis,k));Object.defineProperty(globalThis,k,{configurable:true,value:v})}
 const createUrl=URL.createObjectURL,revoke=URL.revokeObjectURL;
 URL.createObjectURL=file=>{created.push(file);return 'blob:test'};
 URL.revokeObjectURL=url=>revoked.push(url);
 let draft,root,focused=0;
 function Probe(){draft=usePublicationDraft('/social/create',React.useRef({focus(){focused++}}),v=>errors.push(v));return null}
 try{await act(async()=>{root=create(React.createElement(Probe))});await fn({get:()=>draft,errors,created,revoked,focused:()=>focused})}
 finally{if(root)await act(async()=>root.unmount());URL.createObjectURL=createUrl;URL.revokeObjectURL=revoke;for(const [k,d] of old){if(d)Object.defineProperty(globalThis,k,d);else Reflect.deleteProperty(globalThis,k)}}
}
const file=(type,name='sample')=>new File(['test'],name,{type});
test('draft accepts one attachment, previews it and clears object URLs',async()=>fixture(async({get,errors,created,revoked})=>{
 const pdf=file('application/pdf');
 await act(async()=>get().chooseFiles([pdf]));
 assert.equal(get().file,pdf);assert.equal(get().preparedFile,pdf);assert.equal(get().mediaPreview,'blob:test');assert.equal(created.length,1);
 await act(async()=>get().changeKind('story'));assert.equal(get().kind,'post');assert.match(errors.at(-1),/one image or video/);
 await act(async()=>get().setFile(null));assert.equal(get().mediaPreview,null);assert.deepEqual(revoked,['blob:test']);
 await act(async()=>get().chooseFiles([pdf,pdf]));assert.match(errors.at(-1),/Choose photos or one attachment/);
 await act(async()=>get().changeKind('story'));await act(async()=>get().chooseFiles([pdf]));assert.equal(get().file,null);
 const video=file('video/mp4');await act(async()=>get().chooseFiles([video]));assert.equal(get().file,video);assert.equal(get().mediaPreview,'https://example.org/processed.mp4');assert.equal(get().preparedVideo.duration,8);
}));
test('draft gallery limits, image previews, focus and processing failure',async()=>fixture(async({get,errors,focused})=>{
 // Small image fixture uses the same browser image pipeline as production.
 const prev=Object.getOwnPropertyDescriptor(globalThis,'createImageBitmap'),doc=Object.getOwnPropertyDescriptor(globalThis,'document');
 const bitmap={width:64,height:64,close(){}};
 Object.defineProperty(globalThis,'createImageBitmap',{configurable:true,value:async()=>bitmap});
 Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:()=>({getContext:()=>({drawImage(){}}),toBlob:cb=>cb(new Blob(['jpeg'],{type:'image/jpeg'}))})}});
 try{
  const pictures=Array.from({length:11},(_,i)=>file('image/png','photo'+i+'.png'));
  await act(async()=>get().chooseFiles(pictures));assert.equal(get().galleryFiles.length,10);assert.match(errors.at(-1),/Up to 10 photos/);assert.match(get().mediaPreview,/data:image\/jpeg/);assert.ok(focused());
  await act(async()=>get().changeKind('story'));assert.equal(get().kind,'post');
  await act(async()=>get().setFile(null));await act(async()=>get().changeKind('story'));
  await act(async()=>get().chooseFiles([pictures[0]]));assert.equal(get().galleryFiles.length,1);
  Object.defineProperty(globalThis,'createImageBitmap',{configurable:true,value:async()=>bitmap});
  Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:()=>({getContext:()=>null})}});
  await act(async()=>get().setFile(pictures[1]));assert.equal(get().file,null);assert.match(errors.at(-1),/photo could not be processed/);
 }finally{if(prev)Object.defineProperty(globalThis,'createImageBitmap',prev);else Reflect.deleteProperty(globalThis,'createImageBitmap');if(doc)Object.defineProperty(globalThis,'document',doc);else Reflect.deleteProperty(globalThis,'document')}
}));

test('a masked draft cannot switch to a post or video until its masks are removed',async()=>fixture(async({get,errors})=>{
 await act(async()=>get().changeKind('story'));
 await act(async()=>get().setStoryDesign({...get().storyDesign,faceMask:{circleId:'one',stickers:[{id:'a',x:50,y:50,size:30}]}}));
 await act(async()=>get().changeKind('post'));assert.equal(get().kind,'story');
 await act(async()=>get().chooseFiles([file('video/mp4')]));assert.equal(get().file,null);
 assert.equal(errors.filter(e=>e==='Remove face masks before changing media type').length,2);
}));

test('shared links open optional details, including when sharing the same URL again',async()=>fixture(async({get})=>{
 assert.equal(get().detailsOpen,false);
 await act(async()=>get().setDetailsOpen(true));
 await act(async()=>get().setLink('https://example.org/manual'));
 assert.equal(get().detailsOpen,true);
 await act(async()=>get().setDetailsOpen(false));
 await act(async()=>get().setSharedLink('https://example.org/shared'));
 assert.equal(get().detailsOpen,true);
 assert.equal(get().link,'https://example.org/shared');
 await act(async()=>get().setDetailsOpen(false));
 await act(async()=>get().setSharedLink('https://example.org/shared'));
 assert.equal(get().detailsOpen,true);
 await act(async()=>get().setLink(''));
 assert.equal(get().detailsOpen,true);
 await act(async()=>get().setSharedLink(''));
 assert.equal(get().detailsOpen,false);
}));

test('post masks follow photo identity when reordered and disappear only with the removed photo',async()=>fixture(async({get,errors})=>{
 const prev=Object.getOwnPropertyDescriptor(globalThis,'createImageBitmap'),doc=Object.getOwnPropertyDescriptor(globalThis,'document');
 Object.defineProperty(globalThis,'createImageBitmap',{configurable:true,value:async()=>({width:64,height:64,close(){}})});
 Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:()=>({getContext:()=>({drawImage(){}}),toBlob:cb=>cb(new Blob(['jpeg'],{type:'image/jpeg'}))})}});
 try{
  const a=file('image/png','a'),b=file('image/png','b');
  await act(async()=>get().chooseFiles([a,b]));
  const mask={circleId:'one',stickers:[{id:'a',x:50,y:50,size:30}]};
  await act(async()=>get().setPostMask(a,mask));
  await act(async()=>get().setGalleryFiles([b,a]));assert.equal(get().postMasks.get(a),mask);assert.equal(get().postMasks.has(b),false);
  await act(async()=>get().changeKind('story'));assert.equal(get().kind,'post');assert.match(errors.at(-1),/Remove face masks/);
  await act(async()=>get().chooseFiles([file('video/mp4')]));assert.equal(get().file,b);
  await act(async()=>get().setGalleryFiles([b]));assert.equal(get().postMasks.size,0);
 }finally{if(prev)Object.defineProperty(globalThis,'createImageBitmap',prev);else Reflect.deleteProperty(globalThis,'createImageBitmap');if(doc)Object.defineProperty(globalThis,'document',doc);else Reflect.deleteProperty(globalThis,'document')}
}));
