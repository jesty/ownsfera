import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {act,create} from 'react-test-renderer';
import {StoryLinkOverlay} from '../social/features/stories/story-link-overlay.tsx';
import {defaultImageTransform} from '../src/shared/publication-design.ts';
test('story link card supports independent drag and pinch and public link fallback',async()=>{
 const old=new Map();for(const [k,v] of Object.entries({window:{},IS_REACT_ACT_ENVIRONMENT:true})){old.set(k,Object.getOwnPropertyDescriptor(globalThis,k));Object.defineProperty(globalThis,k,{configurable:true,value:v})}
 let root;const values=[];let selected=0;
 const props={url:'https://example.org/article',transform:defaultImageTransform(),frame:{current:{getBoundingClientRect:()=>({left:0,top:0,width:200,height:400})}},editing:true,publicMode:false,onChange:v=>values.push(v),onSelect:()=>selected++};
 const h=React.createElement;
 try{
  await act(async()=>{root=create(h(StoryLinkOverlay,props))});
  const overlay=()=>root.root.findByProps({className:'sw-story-link-overlay editable'});
  const pointer=(id,x,y,extra={})=>({pointerId:id,clientX:x,clientY:y,pointerType:'touch',button:0,preventDefault(){},stopPropagation(){},currentTarget:{setPointerCapture(){}},...extra});
  await act(async()=>{overlay().props.onPointerDown(pointer(1,100,200));overlay().props.onPointerMove(pointer(1,120,240));});
  assert.equal(values.at(-1).x,60);assert.equal(values.at(-1).y,60);
  await act(async()=>{overlay().props.onPointerDown(pointer(2,160,240));overlay().props.onPointerMove(pointer(2,200,240));});
  assert.equal(values.at(-1).scale,2);assert.equal(selected,2);
  await act(async()=>{overlay().props.onPointerUp(pointer(1,120,240));overlay().props.onPointerCancel(pointer(2,200,240));overlay().props.onPointerMove(pointer(2,210,240));});
  assert.equal(values.length,2);
  await act(async()=>root.update(h(StoryLinkOverlay,{...props,editing:false,publicMode:true,transform:values.at(-1)})));
  assert.equal(root.root.findByType('a').props.href,props.url);
  await act(async()=>root.update(h(StoryLinkOverlay,{...props,url:'javascript:alert(1)'})));assert.equal(root.toJSON(),null);
 }finally{if(root)await act(async()=>root.unmount());for(const [k,d] of old){if(d)Object.defineProperty(globalThis,k,d);else Reflect.deleteProperty(globalThis,k)}}
});
