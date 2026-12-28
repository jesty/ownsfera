import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {act,create} from 'react-test-renderer';
import {PeerIdentity} from '../social/features/messaging/peer-identity.tsx';

test('chat identity displays current name and photo, links profile and falls back on image error',async()=>{
 const saved=new Map(),peer='https://instance.example/social/u/'+'a'.repeat(40)+'/';
 const location={origin:'https://instance.example'};
 for(const [k,v] of Object.entries({window:{location,__VW_ACCOUNT_ID__:'u_'+'b'.repeat(40),__VW_PRINCIPAL_ID__:'u_'+'c'.repeat(40)},location,IS_REACT_ACT_ENVIRONMENT:true})){saved.set(k,Object.getOwnPropertyDescriptor(globalThis,k));Object.defineProperty(globalThis,k,{configurable:true,value:v})}
 let root;const calls=[];
 try{
  const api=async(path)=>{calls.push(path);return {name:'New name',avatar:'/social/media/avatar.webp'}};
  await act(async()=>{root=create(React.createElement(PeerIdentity,{peer,name:'Old name',subtitle:'instance.example',api,header:true}))});
  assert.equal(new URLSearchParams(calls[0].split('?')[1]).get('peer'),peer);
  const link=root.root.findByType('a');assert.deepEqual(link.children,['New name']);assert.equal(link.props.href,new URL(peer).pathname+'?profile=u_'+'b'.repeat(40));
  const img=root.root.findByType('img');assert.equal(img.props.src,'/social/media/avatar.webp');await act(async()=>img.props.onError());
  assert.deepEqual(root.root.findByProps({className:'sw-dm-avatar'}).children,['NE']);
  await act(async()=>root.update(React.createElement(PeerIdentity,{peer,name:'Old name',subtitle:'Message',api,header:false})));
  assert.equal(root.root.findAllByType('a').length,0);assert.deepEqual(root.root.findByType('strong').children,['New name']);
 }finally{if(root)await act(async()=>root.unmount());for(const [k,v] of saved){if(v)Object.defineProperty(globalThis,k,v);else Reflect.deleteProperty(globalThis,k)}}
});
