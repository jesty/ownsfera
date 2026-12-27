import test from 'node:test';
import assert from 'node:assert/strict';
import React,{useState} from 'react';
import {act,create} from 'react-test-renderer';
import {AudiencePicker} from '../social/features/circles/audience-picker.tsx';
import {CircleSettings} from '../social/features/circles/settings.tsx';
const h=React.createElement;
test('custom circle management and multi-circle selection',async()=>{
 const originals=new Map();const requests=[];
 for(const [key,value] of Object.entries({IS_REACT_ACT_ENVIRONMENT:true,window:{__VW_ACCOUNT_ID__:'profile',confirm:()=>true},fetch:async(url,init)=>{requests.push([url,init.method,init.body?JSON.parse(init.body):undefined]);return new Response('{}')}})){originals.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{configurable:true,value})}
 let r;
 try{
  const circles=[{id:'one',owner:'me',name:'Friends',members:[]},{id:'two',owner:'me',name:'Family',members:[]}];let selected;
  function Probe(){const [value,change]=useState({kind:'public'});selected=value;return h(AudiencePicker,{circles,value,change})}
  await act(async()=>{r=create(h(Probe))});
  await act(async()=>r.root.findByType('select').props.onChange({target:{value:'circles'}}));
  for(const node of r.root.findAllByType('input'))await act(async()=>node.props.onChange({target:{checked:true}}));
  assert.deepEqual(selected,{kind:'circles',circleIds:['one','two']});
  await act(async()=>r.root.findAllByType('input')[0].props.onChange({target:{checked:false}}));
  assert.deepEqual(selected.circleIds,['two']);
  await act(async()=>r.root.findByType('select').props.onChange({target:{value:'private'}}));assert.equal(selected.kind,'private');
  await act(async()=>r.root.findByType('select').props.onChange({target:{value:'public'}}));assert.equal(selected.kind,'public');
  await act(async()=>r.update(h(CircleSettings,{circles,working:false,action:async fn=>fn()})));
  const forms=()=>r.root.findAllByType('form');
  await act(async()=>forms()[0].findByType('textarea').props.onChange({target:{value:'https://remote.example/profile'}}));
  await act(async()=>forms()[0].props.onSubmit({preventDefault(){}}));
  assert.deepEqual(requests.at(-1),['/api/social/circles/one','PUT',{name:'Friends',members:['https://remote.example/profile']}]);
  await act(async()=>forms()[0].findAllByType('button')[1].props.onClick());assert.equal(requests.at(-1)[1],'DELETE');
  await act(async()=>forms()[2].findByType('input').props.onChange({target:{value:'Work'}}));
  await act(async()=>forms()[2].props.onSubmit({preventDefault(){}}));assert.equal(requests.at(-1)[2].name,'Work');
 }finally{if(r)await act(async()=>r.unmount());for(const [k,d] of originals){if(d)Object.defineProperty(globalThis,k,d);else Reflect.deleteProperty(globalThis,k)}}
});
