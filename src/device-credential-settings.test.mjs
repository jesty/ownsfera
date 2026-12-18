import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {act,create} from 'react-test-renderer';
import {DeviceCredentialSettings} from '../social/features/devices/credential-settings.tsx';
import {FamilyAccessKey} from '../social/features/family/family-access-key.tsx';
import FamilySettings from '../social/family-settings.tsx';
import Devices from '../social/devices.tsx';
import {FamilyMemberPairing} from '../social/features/family/member-pairing.tsx';
import {QrScanner} from '../social/qr-tools.tsx';

globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function fixture(access,settings,{allow=true,fail=false}={}){
 const previousFetch=globalThis.fetch,previousWindow=globalThis.window;
 const posts=[];let proofs=0,renderer;
 globalThis.window={confirm:()=>allow};
 globalThis.fetch=async (url,options)=>{
  if(options.method==='GET'){
   const data=url.endsWith('/access-key/status')?access:settings;
   return data?Response.json(data):Response.json({error:'Not found'},{status:404});
  }
  posts.push({url,body:JSON.parse(options.body)});
  if(fail)return Response.json({error:'Invalid or expired recovery code'},{status:403});
  return Response.json(url.endsWith('/settings')?{enabled:JSON.parse(options.body).enabled}:{ok:true});
 };
 await act(async()=>{renderer=create(React.createElement(React.Fragment,null,React.createElement(DeviceCredentialSettings,{t:v=>v}),React.createElement(FamilyAccessKey,{t:v=>v,confirmSensitive:async()=>{proofs++}})));await tick()});
 return {root:renderer.root,posts,proofs:()=>proofs,async click(label){await act(async()=>{renderer.root.findAllByType('button').find(b=>b.props.children===label).props.onClick();await tick()})},async close(){await act(async()=>renderer.unmount());globalThis.fetch=previousFetch;globalThis.window=previousWindow}};
}
const buttonLabels=root=>root.findAllByType('button').map(b=>b.props.children);
test('passkey-only member sees no access key or recovery enrollment; passkey manager sees authorization only',async()=>{
 for(const canApprove of [false,true]){
  const f=await fixture({method:'passkey',username:null},{enabled:false,canEnable:false,canApprove});
  try{
   assert.equal(f.root.findAllByType('a').length,0);
   assert.deepEqual(buttonLabels(f.root),canApprove?['Authorize family recovery']:[]);
   if(canApprove){
    await f.click('Authorize family recovery');
    const inputs=f.root.findAllByType('input');
    assert.equal(f.root.findAllByType('button').find(b=>b.props.children==='Approve recovery').props.disabled,true);
    await act(async()=>{inputs[0].props.onChange({target:{value:'alice'}});inputs[1].props.onChange({target:{value:'12345678'}})});
    assert.equal(f.root.findAllByType('button').find(b=>b.props.children==='Approve recovery').props.disabled,false);
    await act(async()=>{f.root.findByType('form').props.onSubmit({preventDefault(){}});await tick()});
    assert.equal(f.proofs(),1);assert.deepEqual(f.posts,[{url:'/api/family-recovery/approve',body:{username:'alice',code:'12345678'}}]);
    assert.equal(f.root.findByProps({role:'status'}).props.children,'Recovery approved');
    assert.equal(f.root.findAllByType('form').length,0);
   }
  }finally{await f.close()}
 }
});
test('access-key session exposes replacement not creation; toggles recovery after explicit proof',async()=>{
 const f=await fixture({method:'access-key',username:'alice'},{enabled:false,canEnable:true,canApprove:false});
 try{
  assert.equal(f.root.findByType('a').props.children,'Replace access key');assert.equal(f.root.findByType('a').props.href,'/access-key');
  await f.click('Enable family recovery');assert.equal(f.proofs(),1);assert.deepEqual(buttonLabels(f.root),['Disable family recovery']);
  await f.click('Disable family recovery');assert.equal(f.proofs(),2);assert.deepEqual(f.posts.map(p=>p.body),[{enabled:true},{enabled:false}]);
 }finally{await f.close()}
});
test('cancelled consent never posts, explicit errors displayed, and disabled endpoints hide cards',async()=>{
 const f=await fixture({method:'passkey',username:'alice'},{enabled:false,canEnable:true,canApprove:false},{allow:false});
 try{await f.click('Enable family recovery');assert.equal(f.proofs(),0);assert.equal(f.posts.length,0);assert.equal(f.root.findAllByType('a').length,0)}finally{await f.close()}
 const g=await fixture({method:'access-key',username:'alice'},{enabled:false,canEnable:true,canApprove:false},{fail:true});
 try{await g.click('Enable family recovery');assert.equal(g.root.findByProps({role:'alert'}).props.children,'Invalid or expired recovery code')}finally{await g.close()}
 const h=await fixture(null,null);
 try{assert.deepEqual(buttonLabels(h.root),[]);assert.equal(h.root.findAllByType('section').length,0)}finally{await h.close()}
});

test('Family Security Management is the last card in Family and Profiles, never in Devices; personal key replacement stays in Devices',async()=>{
 const previousFetch=globalThis.fetch,previousWindow=globalThis.window;
 const requests=[];
 let renderer;
 globalThis.window={__VW_ACCESS_KEY_AUTH__:true,__VW_ACCOUNT_ID__:'principal',location:{search:''},SW_confirmSensitive:async()=>{},confirm:()=>true};
 const family={instanceAdmin:true,restricted:false,profiles:[{id:'principal',name:'Primary'}],family:{id:'family',name:'Family',role:'admin',members:[{id:'principal',name:'Primary',role:'admin',pending:false}]}};
 let state=family;
 globalThis.fetch=async (url)=>{
  requests.push(url);
  if(url==='/api/family')return Response.json(state);
  if(url==='/api/devices/sessions')return Response.json({sessions:[]});
  if(url==='/api/access-key/status')return Response.json({method:'access-key',username:'alice'});
  if(url==='/api/family-recovery/settings')return Response.json({enabled:true,canEnable:true,canApprove:true});
  throw Error('Unexpected request '+url);
 };
 try{
  await act(async()=>{renderer=create(React.createElement(Devices,{t:v=>v}));await tick()});
  assert.equal(renderer.root.findAllByType('h2').some(n=>n.props.children==='Family Security Management'),false);
  assert.ok(renderer.root.findAllByType('a').some(n=>n.props.children==='Replace access key'));
  assert.ok(!requests.includes('/api/family-recovery/settings'));
  await act(async()=>renderer.unmount());
  requests.length=0;
  await act(async()=>{renderer=create(React.createElement(FamilySettings,{t:v=>v}));await tick();await tick()});
  const headings=renderer.root.findAllByType('h2').map(n=>n.props.children);
  assert.equal(headings.at(-1),'Family Security Management');
  const security=renderer.root.findAllByType('section').find(n=>n.props.className?.includes('sw-family-security'));
  const actions=security.findAllByType('button');assert.deepEqual(actions.map(b=>b.props.children),['Scan new family member QR Code','Disable family recovery','Authorize family recovery']);assert.ok(actions.every(b=>b.props.className==='sw-primary'));
  assert.ok(buttonLabels(renderer.root).includes('Scan new family member QR Code'));
  assert.ok(!renderer.root.findAllByType('a').some(a=>a.props.href==='/social/devices'));
  assert.ok(buttonLabels(renderer.root).includes('Disable family recovery'));
  assert.ok(buttonLabels(renderer.root).includes('Authorize family recovery'));
  assert.ok(!requests.includes('/api/access-key/status'));
  await act(async()=>renderer.unmount());
  requests.length=0;state={...family,restricted:true};
  await act(async()=>{renderer=create(React.createElement(FamilySettings,{t:v=>v}));await tick()});
  assert.ok(!renderer.root.findAllByType('h2').some(n=>n.props.children==='Family Security Management'));
  assert.ok(!requests.includes('/api/family-recovery/settings'));
  await act(async()=>renderer.unmount());
  requests.length=0;state=family;globalThis.window.__VW_ACCESS_KEY_AUTH__=false;
  await act(async()=>{renderer=create(React.createElement(FamilySettings,{t:v=>v}));await tick()});
  assert.ok(renderer.root.findAllByType('h2').some(n=>n.props.children==='Family Security Management'));
  assert.ok(buttonLabels(renderer.root).includes('Scan new family member QR Code'));
  assert.ok(!buttonLabels(renderer.root).includes('Authorize family recovery'));
  assert.ok(!requests.includes('/api/family-recovery/settings'));
 }finally{
  if(renderer)await act(async()=>renderer.unmount());
  globalThis.fetch=previousFetch;globalThis.window=previousWindow;
 }
});

test('family scanner validates the QR, requires a pending member and fresh proof, and never approves the administrator account',async()=>{
 const previousFetch=globalThis.fetch,previousWindow=globalThis.window,previousCancel=globalThis.cancelAnimationFrame;
 const requests=[];let proofs=0,allow=false,fail=false,renderer;
 globalThis.window={location:{origin:'https://example.test'},confirm:()=>allow,addEventListener(){},removeEventListener(){}};
 globalThis.cancelAnimationFrame=()=>{};
 globalThis.fetch=async(url,options)=>{
  requests.push({url,body:JSON.parse(options.body)});
  return fail?Response.json({error:'QR code expired. Start a new request on the new device.'},{status:400}):Response.json({ok:true});
 };
 const members=[{id:'owner',name:'Owner',pending:false},{id:'a',name:'Alice',pending:true},{id:'b',name:'Bob',pending:true}];
 const props={t:v=>v,confirmSensitive:async()=>{proofs++},members};
 const click=async label=>{await act(async()=>{renderer.root.findAllByType('button').find(b=>b.props.children===label).props.onClick();await tick()})};
 const qr='https://example.test/social/devices?approve='+'a'.repeat(32);
 const scan=async url=>{
  await click('Scan new family member QR Code');
  await act(async()=>{renderer.root.findByType(QrScanner).props.onFollow(url);await tick()});
 };
 try{
  await act(async()=>{renderer=create(React.createElement(FamilyMemberPairing,props))});
  await scan('https://other.test/social/devices?approve='+'a'.repeat(32));
  assert.equal(renderer.root.findByProps({role:'alert'}).props.children,'This QR code is not a ownsfera device pairing code.');
  await scan('https://example.test/social/devices?approve=wrong');
  assert.equal(renderer.root.findByProps({role:'alert'}).props.children,'Invalid pairing QR code.');
  await scan(qr);
  const select=renderer.root.findByType('select');
  assert.deepEqual(select.findAllByType('option').map(o=>o.props.value),['','a','b']);
  const approve=()=>renderer.root.findAllByType('button').find(b=>b.props.children==='Approve new family member');
  assert.equal(approve().props.disabled,true);
  await act(async()=>select.props.onChange({target:{value:'owner'}}));
  await click('Approve new family member');
  assert.equal(proofs,0);
  await act(async()=>select.props.onChange({target:{value:'b'}}));
  assert.equal(approve().props.disabled,false);
  await click('Approve new family member');
  assert.equal(proofs,0);
  allow=true;fail=true;
  await click('Approve new family member');
  assert.equal(proofs,1);assert.equal(renderer.root.findByProps({role:'alert'}).props.children,'QR code expired. Start a new request on the new device.');
  fail=false;
  await click('Approve new family member');
  assert.equal(proofs,2);
  assert.deepEqual(requests,[{url:'/api/devices/approve',body:{id:'a'.repeat(32),target:'b'}},{url:'/api/devices/approve',body:{id:'a'.repeat(32),target:'b'}}]);
  assert.equal(renderer.root.findByProps({role:'status'}).props.children,'Device approved. Complete registration on the new device.');
  await act(async()=>renderer.update(React.createElement(FamilyMemberPairing,{...props,members:[members[0],members[1]]})));
  await scan(qr);assert.equal(renderer.root.findByType('select').props.value,'a');
  await click('Cancel');assert.equal(renderer.root.findAllByType('select').length,0);
  await act(async()=>renderer.update(React.createElement(FamilyMemberPairing,{...props,members:[members[0]]})));
  assert.equal(renderer.root.findAllByType('button').find(b=>b.props.children==='Scan new family member QR Code').props.disabled,true);
 }finally{
  if(renderer)await act(async()=>renderer.unmount());
  globalThis.fetch=previousFetch;globalThis.window=previousWindow;globalThis.cancelAnimationFrame=previousCancel;
 }
});

test('Family & Profiles collapses creation forms, edits names and dates, and changes only pending enrollment methods',async()=>{
 const previousFetch=globalThis.fetch,previousWindow=globalThis.window;
 const requests=[];let proofs=0,renderer;
 const state={instanceAdmin:true,restricted:false,profiles:[{id:'owner',name:'Primary'},{id:'profile',name:'Work',birthDate:'1990-01-01'}],family:{id:'family',name:'Family',role:'admin',members:[{id:'owner',name:'Primary',role:'admin',pending:false},{id:'pending',name:'Pending',role:'adult',pending:true,enrollmentMethod:'passkey',birthDate:'1990-01-01'},{id:'active',name:'Active',role:'adult',pending:false,birthDate:'1991-01-01'}]}};
 globalThis.window={__VW_ACCESS_KEY_AUTH__:true,__VW_ACCOUNT_ID__:'owner',location:{origin:'https://example.test'},confirm:()=>true,SW_confirmSensitive:async()=>{proofs++}};
 globalThis.fetch=async(url,options)=>{
  if(url==='/api/family-recovery/settings')return Response.json({enabled:true,canEnable:true,canApprove:true});
  if(options?.method==='POST')requests.push({url,body:JSON.parse(options.body)});
  return Response.json(state);
 };
 try{
  await act(async()=>{renderer=create(React.createElement(FamilySettings,{t:v=>v}));await tick();await tick()});
  const root=renderer.root;
  const click=async label=>{await act(async()=>{root.findAllByType('button').find(b=>b.props.children===label||b.props['aria-label']===label).props.onClick();await tick()})};
  const form=()=>root.findByType('form');
  const fill=async(name,date)=>{const [n,d]=form().findAllByType('input');await act(async()=>{n.props.onChange({target:{value:name}});d.props.onChange({target:{value:date}})})};
  const submit=async()=>{await act(async()=>{form().props.onSubmit({preventDefault(){}});await tick()})};
  assert.equal(root.findAllByType('form').length,0);
  await click('New profile');await fill('Home','1990-01-01');await submit();assert.equal(root.findAllByType('form').length,0);
  await click('Authorize new member');await fill('Invite','1992-01-01');await act(async()=>form().findByType('select').props.onChange({target:{value:'access-key'}}));await submit();assert.equal(root.findAllByType('form').length,0);
  const editControl=root.findByProps({'aria-label':'Edit Work'});
  assert.equal(editControl.findByType('svg').props['aria-hidden'],'true');assert.equal(editControl.props.title,'Edit Work');
  const switchControl=root.findByProps({'aria-label':'Switch profile Work'});
  assert.equal(switchControl.props.href,'/social?profile=profile');assert.equal(switchControl.props.title,'Switch profile Work');assert.equal(switchControl.findByType('svg').props['aria-hidden'],'true');
  await click('New profile');await click('Authorize new member');assert.equal(root.findAllByType('form').length,2);
  await click('Edit Work');assert.equal(root.findAllByType('form').length,1);assert.equal(root.findAllByType('button').find(b=>b.props.children==='New profile').props['aria-expanded'],false);assert.equal(root.findAllByType('button').find(b=>b.props.children==='Authorize new member').props['aria-expanded'],false);
  await fill('Renamed','1993-01-01');await submit();
  await click('Edit Pending');assert.equal(form().findByType('select').props.value,'passkey');await fill('Changed','1994-01-01');await act(async()=>form().findByType('select').props.onChange({target:{value:'access-key'}}));await submit();
  await click('Edit Active');assert.equal(form().findAllByType('select').length,0);await fill('Active edited','1995-01-01');await submit();
  await click('New profile');await fill('Unsaved','1990-01-01');await click('Edit Pending');assert.equal(root.findAllByType('form').length,1);await click('Cancel');assert.equal(root.findAllByType('form').length,0);await click('New profile');assert.equal(form().findAllByType('input')[0].props.value,'Unsaved');await click('New profile');assert.equal(root.findAllByType('form').length,0);
  assert.equal(proofs,5);
  assert.deepEqual(requests,[{url:'/api/family/profile',body:{name:'Home',birthDate:'1990-01-01'}},{url:'/api/family/invite',body:{name:'Invite',birthDate:'1992-01-01',enrollmentMethod:'access-key'}},{url:'/api/family/edit',body:{id:'profile',name:'Renamed',birthDate:'1993-01-01'}},{url:'/api/family/edit',body:{id:'pending',name:'Changed',birthDate:'1994-01-01',enrollmentMethod:'access-key'}},{url:'/api/family/edit',body:{id:'active',name:'Active edited',birthDate:'1995-01-01'}}]);
 }finally{if(renderer)await act(async()=>renderer.unmount());globalThis.fetch=previousFetch;globalThis.window=previousWindow}
});
