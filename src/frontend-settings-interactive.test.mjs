import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {act,create} from 'react-test-renderer';
import {AdSensePlatformSettings,AdvertisingSettings} from '../social/features/advertising/settings.tsx';
import SystemHealth from '../social/system-health.tsx';
import {defaultImageQuality} from '../src/shared/image-quality.ts';
import {FederationKeySettings} from '../social/features/federation/key-settings.tsx';
const h=React.createElement;
async function fixture(fn){
 const calls=[],roots=[];
 const win={__VW_ACCOUNT_ID__:'profile',confirm:()=>true,SW_confirmSensitive:async()=>{}};
 let handler=()=>({});
 const originals=new Map();
 for(const [key,value] of Object.entries({window:win,IS_REACT_ACT_ENVIRONMENT:true,fetch:async(url,init)=>{calls.push({url,method:init.method,body:init.body?JSON.parse(init.body):undefined});try{return new Response(JSON.stringify(await handler(url,init)),{status:200})}catch(e){return new Response(JSON.stringify({error:e.message}),{status:400})}}})){
  originals.set(key,Object.getOwnPropertyDescriptor(globalThis,key));
  Object.defineProperty(globalThis,key,{configurable:true,value});
 }
 const mount=async(element)=>{let r;await act(async()=>{r=create(element)});roots.push(r);return r};
 try{await fn({mount,calls,win,respond:fn=>{handler=fn}})}
 finally{for(const r of roots)await act(async()=>r.unmount());for(const [k,d] of originals){if(d)Object.defineProperty(globalThis,k,d);else Reflect.deleteProperty(globalThis,k)}}
}
const change=async(node,value)=>act(async()=>node.props.onChange({target:{value,checked:value}}));
const submit=async(r)=>act(async()=>r.root.findByType('form').props.onSubmit({preventDefault(){}}));
const click=async(node)=>act(async()=>node.props.onClick());
const markup=r=>JSON.stringify(r.toJSON());
test('platform advertising requires passkey confirmation and disables incomplete configuration',async()=>fixture(async({mount,calls,win,respond})=>{
 const settings={enabled:false,hostPublisherId:'ca-pub-1234567890123456',privacyUrl:'https://example.com/privacy',googleCmpPublished:true,platformApproved:true};
 let refreshed=0,confirmed=0;
 win.SW_confirmSensitive=async()=>{confirmed++};
 respond((url,init)=>({settings:init.method==='PUT'?JSON.parse(init.body):settings}));
 const r=await mount(h(AdSensePlatformSettings,{refresh:async()=>{refreshed++}}));
 const checks=()=>r.root.findAllByType('input').filter(x=>x.props.type==='checkbox');
 assert.equal(checks()[2].props.disabled,false);
 await change(checks()[2],true);await submit(r);
 assert.equal(confirmed,1);assert.equal(refreshed,1);assert.equal(calls.at(-1).body.enabled,true);assert.match(markup(r),/Saved/);
 await change(r.root.findAllByType('input')[0],'ca-pub-0000000000000000');
 assert.equal(checks()[2].props.disabled,true);assert.equal(checks()[2].props.checked,false);
 delete win.SW_confirmSensitive;await submit(r);assert.match(markup(r),/Passkey confirmation unavailable/);
}));
test('advertising provider settings create both kinds, select and remove providers',async()=>fixture(async({mount,calls,respond,win})=>{
 const providers=[{id:'one',name:'Example',type:'affiliate',url:'https://example.com',bannerText:'Banner'},{id:'two',name:'AdSense',type:'adsense',publisherId:'ca-pub-1234567890123456',slotId:'1234567890'}];
 respond(()=>({}));let refreshed=0;
 const r=await mount(h(AdvertisingSettings,{providers,profileProvider:'one',enabled:false,refresh:async()=>{refreshed++}}));
 const inputs=()=>r.root.findAllByType('input');
 const selects=()=>r.root.findAllByType('select');
 await change(inputs()[0],'Ad');await change(inputs()[1],'ca-pub-1234567890123456');await change(inputs()[2],'1234567890');await submit(r);
 assert.equal(calls.at(-1).body.type,'adsense');
 await change(selects()[1],'affiliate');await change(inputs()[0],'Affiliate');await change(inputs()[1],'https://example.com');await change(inputs()[2],'Banner');await submit(r);
 assert.equal(calls.at(-1).body.url,'https://example.com');assert.equal(calls.at(-1).body.type,'affiliate');
 await change(selects()[0],'');assert.deepEqual(calls.at(-1).body,{providerId:null});
 const remove=r.root.findAllByType('button').find(b=>b.props.children==='Remove');
 win.confirm=()=>false;const count=calls.length;await click(remove);assert.equal(calls.length,count);
 win.confirm=()=>true;await click(remove);assert.equal(calls.at(-1).method,'DELETE');assert.equal(refreshed,4);
 respond(()=>{throw Error('Denied')});await submit(r);assert.match(markup(r),/Denied/);
}));
test('federation settings distinguish personal and administrator rotation and errors',async()=>fixture(async({mount,calls,respond,win})=>{
 respond((url,init)=>url.endsWith('rotate-all')?{rotated:3}:{keyId:init.method==='POST'?'new-key':'old-key',createdAt:1000});
 const personal=await mount(h(FederationKeySettings,{}));assert.match(markup(personal),/old-key/);
 await click(personal.root.findByType('button'));assert.match(markup(personal),/new-key/);assert.match(markup(personal),/Federation key rotated/);
 const admin=await mount(h(FederationKeySettings,{admin:true}));await click(admin.root.findByType('button'));assert.match(markup(admin),/Profiles rotated/);assert.equal(calls.at(-1).url,'/api/social/federation/rotate-all');
 win.confirm=()=>false;const count=calls.length;await click(admin.root.findByType('button'));assert.equal(calls.length,count);
 win.confirm=()=>true;respond(()=>{throw Error('Forbidden')});await click(admin.root.findByType('button'));assert.match(markup(admin),/Forbidden/);
}));

test('system health displays saved searches, not obsolete scanner controls',async()=>{
 const old=Object.getOwnPropertyDescriptor(globalThis,'document');
 Object.defineProperty(globalThis,'document',{configurable:true,value:{hidden:false,addEventListener(){},removeEventListener(){}}});
 try{
  await fixture(async({mount,calls,respond})=>{
   respond(url=>url==='/api/admin/image-quality'?defaultImageQuality:{
    sampledAt:'2026-12-23T12:00:00Z',uptimeSeconds:60,cpuUsageMicroseconds:null,cpuQuota:null,containerMemoryBytes:null,containerMemoryLimitBytes:null,webRssBytes:1048576,diskTotalBytes:1048576,diskAvailableBytes:1048576,databaseBytes:1024,profiles:1,sources:2,publications:3,searches:4,rssCache:{estimatedBytes:0,budget:1048576},imageCache:{},queues:{},security:{nonRoot:true}
   });
   const r=await mount(h(SystemHealth,{t:s=>s}));
   assert.match(markup(r),/Saved searches/);assert.match(markup(r),/Non-root web process/);
   assert.doesNotMatch(markup(r),/Scraping settings|Scraper and security|Manual scraping/);
   assert.ok(calls.some(x=>x.url==='/api/admin/health'));assert.ok(calls.some(x=>x.url==='/api/admin/image-quality'));
   assert.ok(!calls.some(x=>x.url==='/api/admin/scraping'));
  });
 }finally{if(old)Object.defineProperty(globalThis,'document',old);else Reflect.deleteProperty(globalThis,'document')}
});
