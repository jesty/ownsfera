import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {act,create} from 'react-test-renderer';
import {sectionForPage,messagePeerFromSearch,useNavigation} from '../social/hooks/use-navigation.ts';
import {useOverlayDismissal} from '../social/hooks/use-overlay-dismissal.ts';
import {usePushPreferences} from '../social/features/notifications/use-push-preferences.ts';
import {useFollowedWatches} from '../social/features/sources/use-followed-watches.ts';
import {useBlacklistEditable} from '../social/features/sources/use-blacklist-editable.ts';
import {useProfileDraft} from '../social/features/profiles/use-profile-draft.ts';
test('page routing and peer validation preserve public paths',()=>{
 for(const [path,section] of [['/social','timeline'],['/social/messages','messages'],['/social/preferences','preferences'],['/social/notifications','notifications'],['/social/bookmarks','bookmarks'],['/social/settings/notifications','push-settings'],['/social/settings/federation','federation'],['/social/settings/blacklist','blacklist'],['/social/settings/system','health'],['/social/post/x','post'],['/social/settings/advertising','advertising'],['/social/family','family'],['/social/create','create'],['/social/create/circles','circles'],['/social/follow','follow'],['/social/me','me'],['/social/devices','devices'],['/social/settings/algorithm','algorithm'],['/social/settings','settings']])assert.equal(sectionForPage(path),section);
 const valid='https://example.com/social/u/'+'a'.repeat(40)+'/';
 assert.equal(messagePeerFromSearch('?peer='+encodeURIComponent(valid)),valid);
 assert.equal(messagePeerFromSearch('?peer='+encodeURIComponent(valid+'?x=1')),undefined);
 assert.equal(messagePeerFromSearch(''),undefined);
});
async function fixture(fn){
 const old=new Map(),roots=[],requests=[],history=[];
 const win=Object.assign(new EventTarget(),{__VW_ACCOUNT_ID__:'profile',__VW_PRINCIPAL_ID__:'owner',history:{state:{swInternalBack:true},pushState:(...v)=>history.push(v),replaceState:(...v)=>history.splice(-1,1,v)},scrollTo(){}});
 const doc=new EventTarget();
 win.document=doc;
 const loc={origin:'https://example.com',pathname:'/social',search:''};
 win.location=loc;
 let response=(url)=>url.includes('blacklist')?{editable:true}:url.includes('push')?{enabled:true}:{watches:[]};
 for(const [k,v] of Object.entries({window:win,document:doc,location:loc,IS_REACT_ACT_ENVIRONMENT:true,fetch:async(url,init)=>{requests.push([url,init]);return new Response(JSON.stringify(response(url)),{status:200})}})){old.set(k,Object.getOwnPropertyDescriptor(globalThis,k));Object.defineProperty(globalThis,k,{configurable:true,value:v})}
 const mount=async(Probe)=>{let r;await act(async()=>{r=create(React.createElement(Probe))});roots.push(r);return r};
 try{await fn({mount,win,doc,loc,requests,history,respond:f=>{response=f}})}
 finally{for(const r of roots)await act(async()=>r.unmount());for(const [k,d] of old){if(d)Object.defineProperty(globalThis,k,d);else Reflect.deleteProperty(globalThis,k)}}
}
test('navigation preserves account scope and closes overlays on history changes',async()=>fixture(async({mount,win,loc,history})=>{
 let nav,events=[];
 const actions=Object.fromEntries(['setPage','setActiveFeed','setViewer','setMenu','setCreatePicker','setCameraPicker'].map(k=>[k,v=>events.push([k,v])]));
 await mount(()=>{nav=useNavigation(actions);return null});
 await act(async()=>nav('/social/f/example'));assert.match(history[0][2],/profile=profile/);assert.ok(events.some(e=>e[0]==='setActiveFeed'&&e[1]==='example'));
 await act(async()=>nav('/social/create'));assert.equal(history.length,2);
 await act(async()=>nav('/social/me','replace'));assert.equal(history.length,2);assert.match(history[1][2],/^\/social\/me\?profile=profile$/);assert.ok(history.every(v=>!v[2].includes('/social/create')));
 loc.pathname='/social';events=[];await act(async()=>win.dispatchEvent(new Event('popstate')));assert.ok(events.some(e=>e[0]==='setViewer'&&e[1]===null));
}));
test('overlay Escape closes topmost dialog and returns focus',async()=>fixture(async({mount,doc})=>{
 const events=[];const ref={current:{focus:()=>events.push('focus')}};
 await mount(()=>{useOverlayDismissal({menu:true,cameraPicker:true,createPicker:true,globalMenuRef:ref,menuTrigger:ref,cameraMenu:ref,cameraTrigger:ref,createDialog:ref,createTrigger:ref,setMenu:v=>events.push(['menu',v]),setCameraPicker:v=>events.push(['camera',v]),setCreatePicker:v=>events.push(['create',v])});return null});
 await act(async()=>doc.dispatchEvent(Object.assign(new Event('keydown'),{key:'Escape'})));assert.deepEqual(events,[['create',false],'focus']);
}));
test('settings hooks load and update preferences, watches and blacklist access',async()=>fixture(async({mount,requests})=>{
 let push,watches,editable,profile;const errors=[];
 await mount(()=>{push=usePushPreferences(v=>errors.push(v));watches=useFollowedWatches('/social/settings',v=>errors.push(v));editable=useBlacklistEditable('/social/settings');profile=useProfileDraft(null);return null});
 assert.equal(editable,true);assert.deepEqual(watches.followedWatches,[]);assert.ok(push.pushSettings);
 await act(async()=>push.changePush('comments',true));assert.ok(requests.some(([url,init])=>url.includes('push/preferences')&&init.method==='PUT'));
 await act(async()=>profile.setNick('Alice'));assert.equal(profile.nick,'Alice');assert.deepEqual(errors,[]);
}));
