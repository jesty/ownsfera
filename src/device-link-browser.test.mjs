import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as tick} from 'node:timers/promises';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';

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

test('pairing page uses the selected language for static copy, status, buttons and errors',async()=>{
 const dictionary=await readFile(new URL('../web/i18n.js',import.meta.url),'utf8');
 const page=await readFile(new URL('../web/device-add.html',import.meta.url),'utf8');
 const script=await readFile(new URL('../web/device-link.js',import.meta.url),'utf8');
 const staticCopy=[...page.replace(/<style>[\s\S]*?<\/style>|<script[^>]*>[\s\S]*?<\/script>/g,'').matchAll(/>([^<]+)</g)].map(m=>m[1].trim()).filter(v=>v&&!['ownsfera','ownsfera · Add this device','120','s'].includes(v));
 for(const language of ['en','it','fr','es','pt']){
  const window={isSecureContext:true,PublicKeyCredential:function(){},addEventListener(){}};
  const document={readyState:'loading',addEventListener(){},title:'',getElementById(id){
   if(!nodes.has(id))nodes.set(id,{hidden:false,disabled:false,checked:false,value:'',textContent:'',handlers:{},addEventListener(type,fn){this.handlers[type]=fn}});
   return nodes.get(id);
  }};
  const nodes=new Map();
  const navigator={languages:[language],credentials:{create:async()=>{throw Object.assign(Error('Native browser error'),{name:'NotAllowedError'})}}};
  runInNewContext(dictionary,{window,document,navigator,localStorage:{getItem:()=>language}});
  const t=window.SW_I18N.t;
  for(const copy of [...staticCopy,'e.g. Pixel, iPad, laptop','120-second device linking QR']){
   if(language==='en')assert.equal(t(copy),copy);
   else assert.notEqual(t(copy),copy,'Missing '+language+' translation: '+copy);
  }
  let confirmation='';
  runInNewContext(script,{window,document,navigator,setInterval:()=>1,clearInterval(){},atob,btoa,location:{assign(){}},confirm:message=>{confirmation=message;return true},
   fetch:async(path)=>{
    const data=path.endsWith('/start')?{id:'public',secret:'private',expiresAt:Date.now()+120000,qr:'data:image/png;base64,abc'}:
     path.endsWith('/status')?{status:'approved',expiresAt:Date.now()+300000,existingAccount:false}: {challenge:'AA',user:{id:'AA'}};
    return {ok:true,json:async()=>data};
   }});
  await tick();
  assert.equal(document.title,'ownsfera · '+t('Add this device'));
  assert.equal(nodes.get('status').textContent,t('Device approved. You have 5 minutes to create a passkey on this device.'));
  assert.equal(nodes.get('continue').textContent,t('Verify and create passkey'));
  assert.equal(nodes.get('code').alt,t('120-second device linking QR'));
  nodes.get('continue').handlers.click();await tick();
  assert.equal(confirmation,t("Important: linking this device does NOT merge data from another account previously used here. That other account is not deleted, but its data may become permanently inaccessible if you lose its original passkey. This device will show the approved account's data after linking. Do you want to continue?"));
  assert.equal(nodes.get('error').textContent,t('The browser or passkey manager interrupted registration. Check your screen lock and passkey manager. Try an up-to-date Chrome browser outside private browsing. If you switch browsers, generate a new QR code.'));
  assert.equal(nodes.get('status').textContent,t('Registration incomplete. Retry within 5 minutes using the same approval, or generate a new QR code.'));
 }
});
