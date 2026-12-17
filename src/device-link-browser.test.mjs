import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as tick} from 'node:timers/promises';

test('approved family key invitation completes on a browser without WebAuthn and clears the displayed key',async()=>{
 const nodes=new Map();
 function element(id){
  if(!nodes.has(id))nodes.set(id,{hidden:false,disabled:false,checked:false,value:'',textContent:'',handlers:{},addEventListener(type,fn){this.handlers[type]=fn}});
  return nodes.get(id);
 }
 const requests=[],navigations=[],clipboard=[];
 const key='os_'+'a'.repeat(43);
 const windowEvents={};
 const before=new Map();
 function inject(name,value){
  before.set(name,Object.getOwnPropertyDescriptor(globalThis,name));
  Object.defineProperty(globalThis,name,{value,configurable:true,writable:true});
 }
 inject('window',{isSecureContext:true,SW_I18N:{t:s=>s},addEventListener:(type,fn)=>{windowEvents[type]=fn}});
 inject('document',{getElementById:element});
 inject('navigator',{clipboard:{writeText:async value=>clipboard.push(value)}});
 inject('confirm',()=>true);
 inject('location',{assign:value=>navigations.push(value)});
 inject('fetch',async(path,options)=>{
  const input=JSON.parse(options.body);requests.push({path,input});
  const data=path.endsWith('/start')?{id:'public',secret:'private',expiresAt:Date.now()+120000,qr:'data:image/png;base64,abc'}:
   path.endsWith('/status')?{status:'approved',expiresAt:Date.now()+300000,enrollmentMethod:'access-key',existingAccount:false}:
   path.endsWith('/prepare')?{username:'member',key}:{ok:true};
  return {ok:true,json:async()=>data};
 });
 try{
  await import('../web/device-link.js');
  await tick();
  assert.equal(element('family-key').hidden,false);
  assert.equal(element('continue').hidden,true);
  assert.equal(element('existing').hidden,true);
  element('family-username').value='Member';
  element('family-generate').handlers.click();
  await tick();
  assert.equal(element('family-key-value').textContent,key);
  assert.equal(element('family-finish').disabled,true);
  element('family-finish').handlers.click();
  await tick();
  assert.equal(requests.filter(r=>r.path.endsWith('/finish')).length,0);
  await element('family-copy').handlers.click();
  assert.deepEqual(clipboard,[key]);
  element('family-saved').checked=true;element('family-saved').handlers.change();
  assert.equal(element('family-finish').disabled,false);
  element('family-finish').handlers.click();
  await tick();
  assert.deepEqual(requests.at(-1),{path:'/api/devices/link/access-key/finish',input:{id:'public',secret:'private',username:'member',key}});
  assert.deepEqual(navigations,['/social/devices']);
  assert.equal(element('family-key-value').textContent,'');
  windowEvents.pagehide();
 }finally{
  for(const [name,descriptor] of before)if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];
 }
});
