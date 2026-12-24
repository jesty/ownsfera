import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {act,create} from 'react-test-renderer';
import {AppHeader} from '../social/app/header.tsx';
import {GlobalMenu} from '../social/app/global-menu.tsx';
const h=React.createElement;
async function fixture(fn){
 const old=new Map(),roots=[],events=[];
 const loc={assign:v=>events.push(['assign',v]),reload:()=>events.push(['reload'])};
 const win={location:loc,history:{state:null,back:()=>events.push(['back'])},__VW_ACCOUNT_ID__:'profile'};
 for(const [k,v] of Object.entries({window:win,location:loc,localStorage:{setItem:(...v)=>events.push(['storage',...v])},IS_REACT_ACT_ENVIRONMENT:true})){old.set(k,Object.getOwnPropertyDescriptor(globalThis,k));Object.defineProperty(globalThis,k,{configurable:true,value:v})}
 const mount=async(element)=>{let r;await act(async()=>{r=create(element)});roots.push(r);return r};
 const callbacks=names=>Object.fromEntries(names.split(',').map(k=>[k,(...v)=>events.push([k,...v])]));
 try{await fn({mount,events,callbacks,win})}finally{for(const r of roots)await act(async()=>r.unmount());for(const [k,d] of old){if(d)Object.defineProperty(globalThis,k,d);else Reflect.deleteProperty(globalThis,k)}}
}
const markup=r=>JSON.stringify(r.toJSON());
const click=async node=>act(async()=>node.props.onClick());
test('global menu preserves navigation, account switching, language and theme',async()=>fixture(async({mount,events,callbacks,win})=>{
 const props={globalMenuRef:{current:null},ownProfiles:[{id:'profile',name:'Owner'},{id:'child',name:'Child'}],darkMode:false,...callbacks('nav,openBookmarks,setDarkMode'),signOut:async()=>events.push(['signOut'])};
 const r=await mount(h(GlobalMenu,props));for(const label of ['My profile','Family and profiles','Followed','Bookmarks','Settings','Sign out'])await click(r.root.findAllByType('button').find(b=>b.props.children===label));
 const selects=r.root.findAllByType('select');await act(async()=>selects[0].props.onChange({target:{value:'child'}}));await act(async()=>selects[1].props.onChange({target:{value:'it'}}));
 await act(async()=>r.root.findByType('input').props.onChange({target:{checked:true}}));
 assert.ok(events.some(e=>e[0]==='assign'&&e[1]==='/social?profile=child'));assert.ok(events.some(e=>e[0]==='storage'&&e[2]==='it'));assert.ok(events.some(e=>e[0]==='signOut'));assert.ok(events.some(e=>e[0]==='setDarkMode'&&e[1]));
 win.__VW_DEMO__=true;win.__VW_GUEST_MODE__=true;await act(async()=>r.update(h(GlobalMenu,props)));assert.doesNotMatch(markup(r),/Family and profiles|Devices/);
}));
test('header preserves filters, back behavior, camera and notifications',async()=>fixture(async({mount,events,callbacks,win})=>{
 const ref={current:null};
 const props={section:'timeline',activeFeed:null,filter:{feed:true},menu:false,cameraPicker:false,createPicker:false,remaining:120,messageStatus:{available:true,unread:2},unreadNotifications:3,ownProfiles:[],darkMode:false,cameraTrigger:ref,createTrigger:ref,quickCameraInput:ref,quickVideoInput:ref,cameraMenu:ref,menuTrigger:ref,globalMenuRef:ref,...callbacks('setFilter,nav,setMenu,setCameraPicker,setCreatePicker,openMessages,openNotifications,captureMedia,openBookmarks,setDarkMode,signOut')};
 const r=await mount(h(AppHeader,props));const button=label=>r.root.findAllByType('button').find(b=>b.props['aria-label']===label);
 const filters=r.root.findAllByType('input').filter(i=>i.props.type==='checkbox');assert.equal(filters.length,1);assert.equal(filters[0].props['aria-label'],'Show feeds');assert.doesNotMatch(markup(r),/Show searches/);await act(async()=>filters[0].props.onChange({target:{checked:false}}));assert.deepEqual(events[0],['setFilter',{feed:false}]);
 await click(button('Take a photo for a post'));await click(button('Create or follow a feed'));await click(button('Messages'));await click(button('Notifications'));await click(button('Open settings menu'));
 const files=r.root.findAllByType('input').filter(i=>i.props.type==='file');const photo=new File(['a'],'photo.jpg',{type:'image/jpeg'});const video=new File(['a'],'video.mp4',{type:'video/mp4'});
 await act(async()=>files[0].props.onChange({target:{files:[photo],value:'photo'}}));await act(async()=>files[1].props.onChange({target:{files:[video],value:'video'}}));assert.ok(events.some(e=>e[0]==='captureMedia'&&e[1]==='post'&&e[2]===photo));assert.ok(events.some(e=>e[0]==='captureMedia'&&e[1]==='story'&&e[2]===video));
 await act(async()=>r.update(h(AppHeader,{...props,section:'me',cameraPicker:true})));await click(button('Back'));assert.ok(events.some(e=>e[0]==='nav'&&e[1]==='/social'));
 win.history.state={swInternalBack:true};await click(button('Back'));assert.ok(events.some(e=>e[0]==='back'));
 const picker=r.root.findByProps({className:'sw-camera-picker'});for(const b of picker.findAllByType('button'))await click(b);
 const layer=r.root.findByProps({className:'sw-header-dismiss-layer'});await act(async()=>layer.props.onClick({preventDefault(){},stopPropagation(){}}));
}));
