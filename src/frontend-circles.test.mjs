import test from 'node:test';
import assert from 'node:assert/strict';
import React,{useState} from 'react';
import {act,create} from 'react-test-renderer';
import {AudiencePicker} from '../social/features/circles/audience-picker.tsx';
import {CircleSettings} from '../social/features/circles/settings.tsx';
const h=React.createElement;
test('custom circle management and multi-circle selection',async()=>{
 const originals=new Map();const requests=[];let fail=false;
 for(const [key,value] of Object.entries({IS_REACT_ACT_ENVIRONMENT:true,window:{__VW_ACCOUNT_ID__:'profile',confirm:()=>true},fetch:async(url,init)=>{requests.push([url,init.method,init.body?JSON.parse(init.body):undefined]);return url.includes('followers?')?(fail?new Response(JSON.stringify({error:'Load failed'}),{status:400}):new Response(JSON.stringify({profiles:[{id:'p',name:'Follower',url:'https://local.example/profile',isFollowing:false}],total:1}))):new Response('{}')}})){originals.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{configurable:true,value})}
 let r;
 try{
  const circles=[{id:'one',owner:'me',name:'Friends',members:[]},{id:'two',owner:'me',name:'Family',members:[]}];let selected,opened=0;
  function Probe(){const [value,change]=useState({kind:'public'});selected=value;return h(AudiencePicker,{circles,value,change,edit:()=>opened++})}
  await act(async()=>{r=create(h(Probe))});
  const radio=kind=>r.root.findAllByType('input').find(n=>n.props.type==='radio'&&n.props.value===kind);
  const checks=()=>r.root.findAllByType('input').filter(n=>n.props.type==='checkbox');
  assert.equal(radio('public').props.checked,true);
  await act(async()=>r.root.findByType('button').props.onClick());assert.equal(opened,1);
  await act(async()=>radio('circles').props.onChange());
  for(const node of checks())await act(async()=>node.props.onChange({target:{checked:true}}));
  assert.deepEqual(selected,{kind:'circles',circleIds:['one','two']});
  await act(async()=>checks()[0].props.onChange({target:{checked:false}}));
  assert.deepEqual(selected.circleIds,['two']);
  await act(async()=>radio('private').props.onChange());assert.equal(selected.kind,'private');
  await act(async()=>radio('public').props.onChange());assert.equal(selected.kind,'public');
  await act(async()=>r.update(h(CircleSettings,{circles,working:false,action:async fn=>fn()})));
  const buttons=text=>r.root.findAllByType('button').filter(b=>b.props.children===text);
  const form=()=>r.root.findByType('form');
  await act(async()=>buttons('Edit')[0].props.onClick());
  assert.equal(requests.at(-1)[0],'/api/social/followers?offset=0');
  assert.equal(r.root.findAllByType('textarea').length,0);
  await act(async()=>form().findAllByType('input')[0].props.onChange({target:{value:'Close friends'}}));
  await act(async()=>form().findAllByType('input').find(i=>i.props.type==='search').props.onChange({target:{value:'Follower'}}));
  await act(async()=>form().findAllByType('input').find(i=>i.props.type==='checkbox').props.onChange({target:{checked:true}}));
  await act(async()=>form().props.onSubmit({preventDefault(){}}));
  assert.deepEqual(requests.at(-1),['/api/social/circles/one','PUT',{name:'Close friends',members:['https://local.example/profile']}]);
  await act(async()=>buttons('Delete')[0].props.onClick());assert.equal(requests.at(-1)[1],'DELETE');
  await act(async()=>form().findByType('input').props.onChange({target:{value:'Work'}}));
  await act(async()=>form().props.onSubmit({preventDefault(){}}));assert.equal(requests.at(-1)[2].name,'Work');
  await act(async()=>r.update(h(CircleSettings,{circles:[...circles,{id:'three',owner:'me',name:'Work',members:[]}],working:false,action:async fn=>fn()})));assert.equal(r.root.findAllByType('form').length,0);
  fail=true;await act(async()=>buttons('Edit')[0].props.onClick());assert.equal(r.root.findByProps({role:'alert'}).props.children,'Load failed');
  fail=false;await act(async()=>buttons('Retry')[0].props.onClick());assert.equal(r.root.findAllByProps({role:'alert'}).length,0);
  await act(async()=>buttons('Cancel')[0].props.onClick());assert.equal(buttons('Edit').length,3);
 }finally{if(r)await act(async()=>r.unmount());for(const [k,d] of originals){if(d)Object.defineProperty(globalThis,k,d);else Reflect.deleteProperty(globalThis,k)}}
});
