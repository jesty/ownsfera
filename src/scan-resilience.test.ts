import {test} from 'node:test';
import assert from 'node:assert/strict';
import {MarketplaceBackoff,MarketplaceHttpError,throttledStatus,retryAfterTime,type Cooldown} from './modules/searches/marketplace-backoff.js';
import {inspectMarketplaceResponse} from './modules/searches/marketplace-http-error.js';
import {eligibleSearches,nextScanTime,needsPriorityScan} from './modules/searches/scan-scheduling.js';
import {executeSearch,executeScheduledSearch,scanIdentity,type ScanLog} from './modules/searches/scan-execution.js';
import {enrichSearch} from './modules/searches/enrich-search.js';
import {MARKETPLACE_VERIFICATION_NOTICE} from './shared/marketplace-access.js';
import type {Item,Watch} from './modules/searches/model.js';

const url='https://www.vinted.it/catalog?brand_ids%5B%5D=123';
const now=Date.parse('2026-12-19T10:00:00Z');
const iso=new Date(now).toISOString();
const listing=(id:string,fields:Partial<Item>={}):Item=>({id,title:'Listing '+id,url:'https://www.vinted.it/items/'+id,firstSeen:iso,...fields});
const watch=(fields:Partial<Watch>={}):Watch=>({id:'s',url,name:'Private search',latest:[],seenIds:[],initialized:false,...fields});

test('403/429 circuit breaker escalates by domain, survives restart and recovers gradually',()=>{
 let time=now;const disk=new Map<string,Cooldown>();
 const storage={read:(domain:string)=>disk.get(domain),write:(domain:string,state:Cooldown)=>disk.set(domain,state)};
 let gate=new MarketplaceBackoff(storage,()=>time);
 assert.equal(gate.ready('vinted.it'),true);gate.succeeded('vinted.it');assert.equal(disk.size,0);
 for(const [i,minutes] of [5,15,30,60,60].entries()){
  const state=gate.blocked('vinted.it');
  assert.equal(state.failures,Math.min(i+1,4));assert.equal(state.retryAt,time+minutes*60_000);
  assert.equal(gate.ready('vinted.it'),false);assert.equal(gate.ready('vinted.de'),true);
  gate=new MarketplaceBackoff(storage,()=>time);assert.equal(gate.retryAt('vinted.it'),state.retryAt);
  time=state.retryAt-1;assert.equal(gate.ready('vinted.it'),false);
  time++;assert.equal(gate.ready('vinted.it'),true);
 }
 gate.succeeded('vinted.it');assert.deepEqual(disk.get('vinted.it'),{failures:3,retryAt:0});
 assert.equal(gate.blocked('vinted.it').failures,4);
 assert.equal(throttledStatus(new MarketplaceHttpError(403)),403);
 assert.equal(throttledStatus(new MarketplaceHttpError(429)),429);
 assert.equal(throttledStatus(new MarketplaceHttpError(500)),undefined);
 assert.equal(throttledStatus(Error('HTTP 403 from Vinted')),undefined);
});

test('pending requests survive cooldown while other domains and priority scans proceed',()=>{
 const a=url,b='https://www.vinted.it/catalog?brand_ids%5B%5D=42',c='https://www.vinted.de/catalog',d='https://www.vinted.es/catalog';
 const active=new Set([a,b,c]),requests=[{url:b,requested:1},{url:c,requested:2},{url:d,requested:3}];
 const ready=(u:string)=>!u.includes('vinted.it');
 assert.deepEqual([...eligibleSearches(requests,active,true,ready)],[c]);
 assert.deepEqual([...eligibleSearches(requests,active,false,()=>true)],[b,c]);
 assert.equal(requests.length,3);
 assert.deepEqual([...eligibleSearches([],active,true,()=>true)],[a,b,c]);
 const retryAt=(u:string)=>ready(u)?0:now+5*60_000;
 assert.equal(nextScanTime(active,requests,now+180000,retryAt,now),iso);
 assert.equal(nextScanTime(new Set([a,b]),requests,now+180000,retryAt,now),new Date(now+5*60_000).toISOString());
 assert.equal(nextScanTime(new Set([a]),[],now+600000,retryAt,now),new Date(now+600000).toISOString());
 assert.equal(nextScanTime(new Set([c]),[{url:'',requested:1}],now+600000,retryAt,now),iso);
 assert.equal(nextScanTime(new Set(),requests,now,retryAt,now),null);
 assert.equal(needsPriorityScan(undefined,180000,now),true);
 assert.equal(needsPriorityScan(watch(),180000,now),true);
 assert.equal(needsPriorityScan(watch({initialized:true}),180000,now),true);
 assert.equal(needsPriorityScan(watch({initialized:true,lastChecked:'invalid'}),180000,now),true);
 assert.equal(needsPriorityScan(watch({initialized:true,lastChecked:new Date(now-180000).toISOString()}),180000,now),true);
 assert.equal(needsPriorityScan(watch({initialized:true,lastChecked:iso}),180000,now),false);
});

function executionHarness(items:Item[]){
 const commits:{watch:Watch;items:Item[]}[]=[],logs:ScanLog[]=[],released:string[]=[];
 return {commits,logs,released,deps:{
  fetch:async()=>({items,request:'session'}),enrich:async(_items:Item[],_fresh:Set<string>,_request:string)=>{},
  release:async(request:string)=>{released.push(request)},commit:(saved:Watch,events:Item[])=>commits.push({watch:structuredClone(saved),items:structuredClone(events)}),
  log:(event:ScanLog)=>logs.push(event),now:()=>now
 }};
}
test('catalog is committed before enrichment; updates preserve batch ids and emit notifications once',async()=>{
 const old=listing('1',{firstSeen:'2026-12-18T10:00:00Z',scanId:'original',imagePath:'/previous'});
 const fresh=listing('2');
 const h=executionHarness([listing('1'),fresh]);
 h.deps.enrich=async(items,freshIds,request)=>{
  assert.equal(request,'session');assert.deepEqual([...freshIds],['1','2']);
  assert.equal(h.commits.length,1);assert.deepEqual(h.commits[0].items.map(i=>i.id),['2']);
  assert.equal(h.commits[0].watch.latest.find(i=>i.id==='2')?.scanId,iso);
  items.find(i=>i.id==='1')!.imagePath=undefined;
  items.find(i=>i.id==='2')!.imagePath='/new';
 };
 const outcome=await executeSearch(watch({initialized:true,latest:[old],seenIds:['1']}),h.deps);
 assert.equal(outcome.ok,true);assert.equal(h.commits.length,2);
 assert.deepEqual(h.commits[1].items,[]);
 assert.equal(h.commits[1].watch.latest.find(i=>i.id==='1')?.scanId,'original');
 assert.equal(h.commits[1].watch.latest.find(i=>i.id==='1')?.firstSeen,old.firstSeen);
 assert.equal(h.commits[1].watch.latest.find(i=>i.id==='1')?.imagePath,undefined);
 assert.equal(h.commits[1].watch.latest.find(i=>i.id==='2')?.imagePath,'/new');
 assert.deepEqual(h.released,['session']);
 assert.deepEqual(h.logs.map(l=>l.event),['catalog_saved','scan_finished']);
 assert.equal(h.logs[0].search,scanIdentity(url));assert.ok(!JSON.stringify(h.logs).includes(url));
});
test('first successful empty or non-empty catalog initializes without old-listing notifications',async()=>{
 for(const items of [[],[listing('1')]]){
  const h=executionHarness(items),outcome=await executeSearch(watch(),h.deps);
  assert.equal(outcome.ok,true);assert.equal(h.commits.length,1);assert.equal(h.commits[0].watch.initialized,true);
  assert.deepEqual(h.commits[0].items,[]);assert.equal(h.commits[0].watch.latest.length,items.length);
 }
});
test('catalog block retains cache and detail block retains published results with partial enrichment',async()=>{
 const old=listing('1');
 let h=executionHarness([]);
 h.deps.fetch=async()=>{throw new MarketplaceHttpError(403)};
 const blocked=await executeSearch(watch({initialized:true,latest:[old],seenIds:['1']}),h.deps);
 assert.equal(blocked.blocked,403);assert.equal(blocked.phase,'catalog');assert.deepEqual(h.commits[0].watch.latest,[old]);assert.equal(h.released.length,0);
 h=executionHarness([listing('2')]);
 h.deps.enrich=async items=>{items[0].imagePath='/cached';throw new MarketplaceHttpError(429)};
 const partial=await executeSearch(watch(),h.deps);
 assert.equal(partial.blocked,429);assert.equal(partial.phase,'enrichment');
 assert.equal(h.commits[1].watch.initialized,true);assert.equal(h.commits[1].watch.latest[0].imagePath,'/cached');assert.equal(h.commits[1].watch.error,'HTTP 429 from Vinted');
 assert.deepEqual(h.commits[1].items,[]);assert.deepEqual(h.released,['session']);
 assert.equal(h.logs.at(-1)?.status,429);
 h=executionHarness([]);
 h.deps.fetch=async()=>{throw 'broken'};
 assert.equal((await executeSearch(watch(),h.deps)).blocked,undefined);assert.equal(h.commits[0].watch.error,'Search unavailable');
});
test('storage failure releases the browser and is not mistaken for a marketplace failure',async()=>{
 const h=executionHarness([listing('1')]);
 h.deps.commit=()=>{throw Error('lease lost')};
 await assert.rejects(executeSearch(watch(),h.deps),/lease lost/);
 assert.deepEqual(h.released,['session']);
 assert.equal(h.logs.length,0);
});

function enrichmentHarness(){
 const calls:string[]=[];
 return {calls,deps:{
  now:()=>now,pace:async(u:string)=>{calls.push('pace:'+u)},finished:(u:string)=>{calls.push('done:'+u)},
  shouldYield:()=>false,fileExists:async(p:string)=>p==='/keep',
  listingImagePath:(u:string)=>'/cache/'+u,
  publicationTime:async(_request:string,target:string)=>{calls.push('detail:'+target);return target.endsWith('/1')?{publishedAt:iso,publicationPrecision:'exact' as const}:null},
  cacheImage:async(u:string,_request:string)=>{calls.push('image:'+u);return u.endsWith('/1')?'/cache/'+u:undefined},
  screenshot:async(_request:string,id:string)=>{calls.push('screenshot:'+id);return id==='2'?Buffer.from('image'):undefined},
  cacheScreenshot:async(id:string,_buffer:Buffer)=>'/shot/'+id
 }};
}
test('serial bounded enrichment keeps existing metadata and repairs image paths',async()=>{
 const h=enrichmentHarness(),items=[listing('1',{imageUrl:'https://images.vinted.net/1'}),listing('2',{imagePath:'/missing'}),listing('3',{imagePath:'/keep',publishedAt:iso}),listing('4')];
 await enrichSearch(items,new Set(['1','2','4']),'session',h.deps);
 assert.equal(items[0].publishedAt,iso);assert.equal(items[0].publicationPrecision,'exact');assert.equal(items[0].imagePath,'/cache/https://images.vinted.net/1');
 assert.equal(items[1].imagePath,'/shot/2');assert.equal(items[2].imagePath,'/keep');assert.equal(items[3].imagePath,undefined);
 assert.equal(items[1].publicationCheckedAt,iso);assert.ok(!h.calls.includes('detail:'+items[2].url));
 assert.ok(h.calls.indexOf('pace:'+items[0].url)<h.calls.indexOf('detail:'+items[0].url));
 const many=Array.from({length:20},(_,i)=>listing(String(i+10),{imageUrl:'https://images.vinted.net/'+i}));
 h.calls.length=0;await enrichSearch(many,new Set(many.map(i=>i.id)),'session',h.deps);
 assert.equal(h.calls.filter(c=>c.startsWith('detail:')).length,6);
 assert.equal(h.calls.filter(c=>c.startsWith('image:')).length,12);
});
test('priority requests interrupt enrichment without new network calls; detail block stops subsequent work',async()=>{
 const h=enrichmentHarness(),items=[listing('1'),listing('2')];
 h.deps.shouldYield=()=>true;
 await enrichSearch(items,new Set(['1']),'session',h.deps);assert.deepEqual(h.calls,[]);
 h.deps.shouldYield=()=>h.calls.some(c=>c.startsWith('pace:'));
 await enrichSearch(items,new Set(['1']),'session',h.deps);assert.equal(h.calls.length,1);assert.equal(items[0].publicationCheckedAt,undefined);
 h.calls.length=0;h.deps.shouldYield=()=>false;
 h.deps.publicationTime=async()=>{throw new MarketplaceHttpError(403)};
 await assert.rejects(enrichSearch(items,new Set(['1','2']),'session',h.deps),/403/);
 assert.deepEqual(h.calls,['pace:'+items[0].url,'done:'+items[0].url]);
});

test('scheduled failures apply a shared cooldown and respect a valid retry-after header',async()=>{
 const disk=new Map<string,Cooldown>();let time=now;
 const backoff=new MarketplaceBackoff({read:d=>disk.get(d),write:(d,state)=>{disk.set(d,state)}},()=>time);
 let h=executionHarness([]);h.deps.fetch=async()=>{throw new MarketplaceHttpError(403,'900')};
 const notices:{domain:string;status:number;state:Cooldown}[]=[];
 const notify=(domain:string,status:number,state:Cooldown)=>notices.push({domain,status,state});
 await executeScheduledSearch(watch(),'vinted.it',h.deps,backoff,notify);
 assert.deepEqual(notices,[{domain:'vinted.it',status:403,state:{failures:1,retryAt:now+900000}}]);
 assert.equal(backoff.ready('vinted.it'),false);assert.equal(backoff.ready('vinted.fr'),true);
 time+=900000;h=executionHarness([listing('2')]);
 await executeScheduledSearch(watch(),'vinted.it',h.deps,backoff,notify);
 assert.deepEqual(disk.get('vinted.it'),{failures:0,retryAt:0});assert.equal(notices.length,1);
 h=executionHarness([]);h.deps.fetch=async()=>{throw new MarketplaceHttpError(500)};
 await executeScheduledSearch(watch(),'vinted.it',h.deps,backoff,notify);assert.equal(notices.length,1);
 assert.equal(retryAfterTime(new Date(now+7200000).toUTCString(),now),now+7200000);
 assert.equal(retryAfterTime('999999999',now),now+86400000);
 assert.equal(retryAfterTime('not-a-date',now),0);assert.equal(retryAfterTime('0',now),0);
});

test('verification notices and log-only diagnostics preserve catalog/enrichment cooldown',async()=>{
 const disk=new Map<string,Cooldown>();
 const backoff=new MarketplaceBackoff({read:d=>disk.get(d),write:(d,state)=>{disk.set(d,state)}},()=>now);
 for(const [phase,status] of [['catalog',403],['enrichment',429]] as const){
  const h=executionHarness([listing('3')]);
  const error=await inspectMarketplaceResponse({status:()=>status,headers:()=>({'retry-after':'3600','cf-mitigated':'challenge'})},
   {evaluate:async()=>({title:'Access denied',text:'private HTML text'})});
  assert.ok(error);
  if(phase==='catalog')h.deps.fetch=async()=>{throw error};
  else h.deps.enrich=async()=>{throw error};
  const outcome=await executeScheduledSearch(watch(),'vinted.it',h.deps,backoff,()=>{});
  assert.equal(outcome.phase,phase);assert.equal(outcome.blocked,status);
  assert.equal(backoff.retryAt('vinted.it'),now+3600000);
  assert.equal(h.logs.at(-1)?.event,'scan_failed');assert.deepEqual(h.logs.at(-1)?.diagnostic,error.diagnostic);
  assert.equal(h.commits.at(-1)?.watch.error,MARKETPLACE_VERIFICATION_NOTICE);
  assert.equal(h.logs.at(-1)?.accessReason,'verification_required');
  assert.deepEqual(h.logs.at(-1)?.verification,{state:'required',resolution:'not_attempted'});
  assert.ok(!JSON.stringify(h.commits).includes('diagnostic'));assert.ok(!JSON.stringify(outcome).includes('diagnostic'));
  assert.ok(!JSON.stringify(h.logs).includes('private HTML text'));
  assert.ok(h.logs.filter(log=>log.event!=='scan_failed').every(log=>!('diagnostic' in log)));
 }
});

test('explicit challenge with HTTP 200 is a refusal, preserves cache, and cannot publish a false empty catalog',async()=>{
 const disk=new Map<string,Cooldown>();
 let time=now;
 const backoff=new MarketplaceBackoff({read:d=>disk.get(d),write:(d,state)=>{disk.set(d,state)}},()=>time);
 const previous=watch({initialized:true,latest:[listing('old')],seenIds:['old']});
 const h=executionHarness([]);
 let calls=0,enrichCalls=0;
 h.deps.fetch=async()=>{
  calls++;
  const refusal=await inspectMarketplaceResponse({status:()=>200,headers:()=>({'cf-mitigated':'challenge'})},
   {evaluate:async()=>({title:'',text:''})});
  if(refusal)throw refusal;
  return {items:[],request:'session'};
 };
 h.deps.enrich=async()=>{enrichCalls++};
 const out=await executeScheduledSearch(previous,'vinted.it',h.deps,backoff,()=>{});
 assert.equal(out.status,200);assert.equal(out.blocked,403);assert.equal(out.ok,false);
 assert.equal(calls,1);assert.equal(enrichCalls,0);assert.equal(h.commits.length,1);
 assert.deepEqual(h.commits[0].watch.latest,previous.latest);
 assert.equal(h.commits[0].watch.error,MARKETPLACE_VERIFICATION_NOTICE);
 assert.deepEqual(h.logs.map(l=>l.event),['scan_failed']);assert.equal(h.logs[0].accessReason,'verification_required');
 assert.equal(backoff.ready('vinted.it'),false);assert.equal(backoff.retryAt('vinted.it'),now+300000);
 time+=300000;
 assert.equal(backoff.ready('vinted.it'),true);
 const recovered=executionHarness([listing('new')]);
 await executeScheduledSearch(h.commits[0].watch,'vinted.it',recovered.deps,backoff,()=>{});
 assert.equal(recovered.commits[0].watch.error,undefined);
 assert.equal(backoff.ready('vinted.it'),true);
 assert.deepEqual(recovered.logs.map(l=>l.event),['catalog_saved','scan_finished']);
 assert.ok(recovered.logs.every(l=>!('accessReason' in l)));
 assert.deepEqual(recovered.logs[0].verification,{state:'catalog_available_after_refusal',resolution:'not_attempted'});
});

test('repeat verification logs distinguish an existing refusal from ordinary denial',async()=>{
 const w=watch({error:MARKETPLACE_VERIFICATION_NOTICE});
 const h=executionHarness([]);
 const refusal=await inspectMarketplaceResponse({status:()=>403,headers:()=>({'cf-mitigated':'challenge'})},{evaluate:async()=>({title:'',text:''})});
 assert.ok(refusal);h.deps.fetch=async()=>{throw refusal};
 await executeSearch(w,h.deps);
 assert.deepEqual(h.logs[0].verification,{state:'required_again',resolution:'not_attempted'});
 const denied=executionHarness([]);denied.deps.fetch=async()=>{throw new MarketplaceHttpError(403)};
 await executeSearch(w,denied.deps);
 assert.equal(denied.logs[0].verification,undefined);
 const empty=executionHarness([]);await executeSearch(w,empty.deps);
 assert.deepEqual(empty.logs[0].verification,{state:'catalog_available_after_refusal',resolution:'not_attempted'});
});
