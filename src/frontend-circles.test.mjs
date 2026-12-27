import test from 'node:test';
import assert from 'node:assert/strict';
import React,{useState} from 'react';
import {act,create} from 'react-test-renderer';
import {AudiencePicker} from '../social/features/circles/audience-picker.tsx';
import {CircleSettings,CircleManagerDialog} from '../social/features/circles/settings.tsx';
const h=React.createElement;
test('custom circle management and multi-circle selection',async()=>{
 const originals=new Map();const requests=[];let fail=false;
 for(const [key,value] of Object.entries({IS_REACT_ACT_ENVIRONMENT:true,window:{__VW_ACCOUNT_ID__:'profile',confirm:()=>true},fetch:async(url,init)=>{requests.push([url,init.method,init.body?JSON.parse(init.body):undefined]);return fail?new Response(JSON.stringify({error:'Save failed'}),{status:400}):new Response('{}')}})){originals.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{configurable:true,value})}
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
  const forms=()=>r.root.findAllByType('form');
  await act(async()=>forms()[0].findByType('input').props.onChange({target:{value:'Close friends'}}));
  await act(async()=>forms()[0].findByType('textarea').props.onChange({target:{value:'https://remote.example/profile'}}));
  await act(async()=>forms()[0].props.onSubmit({preventDefault(){}}));
  assert.deepEqual(requests.at(-1),['/api/social/circles/one','PUT',{name:'Close friends',members:['https://remote.example/profile']}]);
  await act(async()=>forms()[0].findAllByType('button')[1].props.onClick());assert.equal(requests.at(-1)[1],'DELETE');
  await act(async()=>forms()[2].findByType('input').props.onChange({target:{value:'Work'}}));
  await act(async()=>forms()[2].props.onSubmit({preventDefault(){}}));assert.equal(requests.at(-1)[2].name,'Work');
  await act(async()=>r.update(h(CircleSettings,{circles:[...circles,{id:'three',owner:'me',name:'Work',members:[]}],working:false,action:async fn=>fn()})));assert.equal(forms().length,3);
  let prevented=0;const dialog={current:null};
  await act(async()=>r.update(h(CircleManagerDialog,{dialog,circles,working:true,action:async fn=>fn()})));
  await act(async()=>r.root.findByType('dialog').props.onCancel({preventDefault:()=>prevented++}));assert.equal(prevented,1);
  await act(async()=>r.update(h(CircleManagerDialog,{dialog,circles,working:false,action:async fn=>fn().catch(()=>{})})));
  await act(async()=>r.root.findByType('dialog').props.onCancel({preventDefault:()=>prevented++}));assert.equal(prevented,1);
  const close=r.root.findAllByType('button').find(b=>b.props.children==='Close');
  fail=true;await act(async()=>forms()[0].props.onSubmit({preventDefault(){}}));
  assert.equal(r.root.findByProps({role:'alert'}).props.children,'Save failed');
  await act(async()=>r.root.findByType('dialog').props.onClose());
  assert.equal(r.root.findAllByProps({role:'alert'}).length,0);
  assert.equal(close.props.disabled,false);
 }finally{if(r)await act(async()=>r.unmount());for(const [k,d] of originals){if(d)Object.defineProperty(globalThis,k,d);else Reflect.deleteProperty(globalThis,k)}}
});
