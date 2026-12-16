import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {act,create} from 'react-test-renderer';
import {PreferencesPage} from '../social/pages/preferences.tsx';
import {AlgorithmPage} from '../social/pages/algorithm.tsx';
import {defaultAlgorithm} from '../src/shared/feed-algorithm.ts';
async function fixture(fn){
 const old=new Map(),roots=[],win={confirm:()=>true};
 for(const [k,v] of Object.entries({window:win,IS_REACT_ACT_ENVIRONMENT:true})){old.set(k,Object.getOwnPropertyDescriptor(globalThis,k));Object.defineProperty(globalThis,k,{configurable:true,value:v})}
 const mount=async(element)=>{let r;await act(async()=>{r=create(element)});roots.push(r);return r};
 try{await fn({mount,win})}finally{for(const r of roots)await act(async()=>r.unmount());for(const [k,d] of old){if(d)Object.defineProperty(globalThis,k,d);else Reflect.deleteProperty(globalThis,k)}}
}
const h=React.createElement;
const text=r=>JSON.stringify(r.toJSON());
test('preferences preserve guest, demo and administrator visibility and navigation',async()=>fixture(async({mount,win})=>{
 const paths=[];const element=()=>h(PreferencesPage,{nav:p=>paths.push(p)});
 const r=await mount(element());assert.equal(r.root.findAllByType('button').length,5);
 for(const b of r.root.findAllByType('button'))await act(async()=>b.props.onClick());
 assert.deepEqual(paths,['/social/settings/federation','/social/settings/notifications','/social/settings/blacklist','/social/settings/algorithm','/social/settings/advertising']);
 win.__VW_GUEST_MODE__=true;win.__VW_DEMO__=true;
 await act(async()=>r.update(element()));assert.equal(r.root.findAllByType('button').length,2);
 win.__VW_INSTANCE_ADMIN__=true;await act(async()=>r.update(element()));assert.match(text(r),/System/);
 await act(async()=>r.root.findAllByType('button').at(-1).props.onClick());assert.equal(paths.at(-1),'/social/settings/system');
}));
test('algorithm settings preserve patches, disabled controls and confirmed reset',async()=>fixture(async({mount,win})=>{
 const patches=[],saved=[],paths=[];
 const props={algorithm:defaultAlgorithm(),working:false,nav:p=>paths.push(p),updateAlgorithm:p=>patches.push(p),saveAlgorithm:v=>saved.push(v)};
 const r=await mount(h(AlgorithmPage,props));
 const selects=r.root.findAllByType('select');assert.equal(selects[2].props.value,0);assert.match(text(r),/Favor less active sources/);
 for(const [i,value] of [[0,'priority'],[1,'50'],[2,'75'],[3,'hide']])await act(async()=>selects[i].props.onChange({target:{value}}));
 await act(async()=>r.root.findByType('input').props.onChange({target:{checked:true}}));
 assert.deepEqual(patches,[{order:'priority'},{diversity:50},{frequencyBoost:75},{read:'hide'},{balance:true}]);
 const buttons=r.root.findAllByType('button');await act(async()=>buttons[0].props.onClick());assert.deepEqual(paths,['/social/settings']);
 win.confirm=()=>false;await act(async()=>buttons[1].props.onClick());assert.equal(saved.length,0);
 win.confirm=()=>true;await act(async()=>buttons[1].props.onClick());assert.deepEqual(saved,[defaultAlgorithm()]);
 await act(async()=>r.update(h(AlgorithmPage,{...props,working:true})));assert.ok(r.root.findAllByType('select').every(s=>s.props.disabled));
}));
