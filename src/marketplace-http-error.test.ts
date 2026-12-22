import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {createHash} from 'node:crypto';
import {MarketplaceHttpError,inspectMarketplaceResponse} from './modules/searches/marketplace-http-error.js';
import {throttledStatus} from './modules/searches/marketplace-backoff.js';

const response=(status:number,headers:Record<string,string>={})=>({status:()=>status,headers:()=>headers});
const snapshot=(title:string,text:string)=>({evaluate:async()=>({title,text})});
async function marketplaceHttpError(...args:Parameters<typeof inspectMarketplaceResponse>){
 const error=await inspectMarketplaceResponse(...args);assert.ok(error);return error;
}

test('403 diagnostics classify known denial, protection and explicit IP restriction signs without raw data',async()=>{
 const id='1234567890abcdef-IAD',privateValue='private-account-token-ABCDEF';
 const error=await marketplaceHttpError(response(403,{
  server:'Cloudflare; '+privateValue,'cf-ray':id,'cf-mitigated':'challenge','x-datadome':privateValue,
  'x-request-id':'a'.repeat(129),'x-correlation-id':'Bearer '+privateValue,'x-datadome-cid':privateValue,
  'set-cookie':privateValue,authorization:privateValue,location:'https://example.test/?token='+privateValue,'retry-after':'120'
 }),snapshot('Just a moment - Cloudflare '+privateValue,'CAPTCHA. Access denied. Your IP address has been blacklisted. Request blocked. DataDome '+privateValue));
 assert.ok(error instanceof MarketplaceHttpError);assert.equal(throttledStatus(error),403);
 assert.equal(error.message,'HTTP 403 from Vinted');assert.equal(error.retryAfter,'120');
 assert.deepEqual(error.diagnostic,{
  server:'cloudflare',headers:['cf-ray','cf-mitigated','x-datadome','x-datadome-cid','x-request-id','x-correlation-id'],
  challengeHeader:true,retryAfterPresent:true,requestIdFingerprints:{'cf-ray':createHash('sha256').update(id).digest('hex').slice(0,20)},
  pageSample:'read',titleSignals:['challenge','cloudflare'],bodySignals:['captcha','access_denied','request_blocked','ip_restriction','blacklist','datadome']
 });
 const log=JSON.stringify(error.diagnostic);
 for(const secret of [privateValue,id,'set-cookie','authorization','https://','Just a moment','Access denied','blacklisted','a'.repeat(129)])assert.ok(!log.includes(secret),secret);
});
test('429 identifies rate limiting in the current page; unknown metadata cannot be copied to logs',async()=>{
 const error=await marketplaceHttpError(response(429,{server:'private-unknown-value','x-request-id':'valid-request-id','x-sucuri-id':'secret','cf-mitigated':'unrecognized'}),snapshot('Troppe richieste','Too many requests. Akamai Sucuri'));
 assert.equal(throttledStatus(error),429);
 assert.deepEqual(error.diagnostic?.titleSignals,['rate_limited']);
 assert.deepEqual(error.diagnostic?.bodySignals,['rate_limited','akamai','sucuri']);
 assert.equal(error.diagnostic?.server,'other');
 assert.equal(error.diagnostic?.challengeHeader,false);
 assert.equal(error.diagnostic?.retryAfterPresent,false);
 assert.match(error.diagnostic?.requestIdFingerprints['x-request-id']??'',/^[a-f0-9]{20}$/);
 assert.ok(!JSON.stringify(error.diagnostic).includes('private-unknown-value'));
});
test('other HTTP statuses preserve previous error semantics without inspecting the page',async()=>{
 let sampled=0;
 const error=await marketplaceHttpError(response(500,{'retry-after':'90'}),{evaluate:async()=>{sampled++;return null}});
 assert.equal(sampled,0);assert.equal(error.message,'HTTP 500 from Vinted');
 assert.equal(error.retryAfter,'90');assert.equal(error.diagnostic,undefined);
 assert.equal(throttledStatus(error),undefined);
});
test('unknown content, missing page, failed sampling and a stalled browser preserve the refusal',async()=>{
 for(const page of [
  {evaluate:async()=>null},
  {evaluate:async()=>({title:12,text:'private'})},
  {evaluate:async()=>{throw Error('private-browser-error')}},
  {evaluate:()=>new Promise<unknown>(()=>{})}
 ]){
  const error=await marketplaceHttpError(response(403,{'retry-after':'120','cf-ray':'correlate-123'}),page);
  assert.equal(error.message,'HTTP 403 from Vinted');assert.equal(error.retryAfter,'120');
  assert.equal(error.diagnostic?.pageSample,'unavailable');assert.equal(error.diagnostic?.server,'absent');
  assert.deepEqual(error.diagnostic?.titleSignals,[]);assert.deepEqual(error.diagnostic?.bodySignals,[]);
  assert.match(error.diagnostic?.requestIdFingerprints['cf-ray']??'',/^[a-f0-9]{20}$/);
  assert.ok(!JSON.stringify(error.diagnostic).includes('private'));
 }
});
test('browser script visits a bounded number of nodes, skips script text and returns bounded samples',async()=>{
 const textNode=(nodeValue:string,tagName='P')=>({nodeType:3,nodeValue,parentElement:{tagName}});
 const nodes=[{nodeType:1},textNode('CAPTCHA','SCRIPT'),textNode('DataDome','STYLE'),textNode('Access denied'),...Array.from({length:252},()=>({nodeType:1})),textNode('IP address blocked')];
 let reads=0;
 const run=(source:string,title:string,nodes:unknown[],body:unknown={})=>runInNewContext(source,{
  document:{title,body,createTreeWalker:()=>({nextNode:()=>nodes[reads++]??null})},NodeFilter:{SHOW_ALL:-1}
 });
 const sampled=await marketplaceHttpError(response(403),{evaluate:async source=>run(source,'x'.repeat(256)+'Cloudflare',nodes)});
 assert.equal(reads,256);assert.deepEqual(sampled.diagnostic?.titleSignals,[]);assert.deepEqual(sampled.diagnostic?.bodySignals,['access_denied']);
 reads=0;
 const large=await marketplaceHttpError(response(429),{evaluate:async source=>run(source,'',[
  textNode('Too many requests '+'x'.repeat(4096)+'Cloudflare'),textNode('CAPTCHA')
 ])});
 assert.equal(reads,1);assert.deepEqual(large.diagnostic?.bodySignals,['rate_limited']);
 reads=0;
 const empty=await marketplaceHttpError(response(403),{evaluate:async source=>run(source,'Forbidden',[],null)});
 assert.equal(reads,0);assert.deepEqual(empty.diagnostic?.titleSignals,['access_denied']);assert.deepEqual(empty.diagnostic?.bodySignals,[]);
 reads=0;
 const short=await marketplaceHttpError(response(403),{evaluate:async source=>run(source,'',[textNode('Accesso negato')])});
 assert.equal(reads,2);assert.deepEqual(short.diagnostic?.bodySignals,['access_denied']);
});

test('native access policy recognizes a challenge even when HTTP status is successful or unexpected',async()=>{
 for(const status of [200,403,429,503]){
  let sampled=0;
  const error=await inspectMarketplaceResponse(response(status,{'cf-mitigated':'challenge','cf-ray':'correlate-123','retry-after':'120'}),{evaluate:async()=>{sampled++;return {title:'',text:''}}});
  assert.ok(error);assert.equal(error.status,status);
  assert.equal(error.access.reason,'verification_required');assert.equal(throttledStatus(error),status===429?429:403);
  assert.equal(error.retryAfter,'120');assert.equal(error.diagnostic?.challengeHeader,true);assert.equal(sampled,1);
 }
});
test('successful page metadata never triggers DOM sampling and provider hints alone do not prove a challenge',async()=>{
 let sampled=0;
 const page={evaluate:async()=>{sampled++;return {title:'CAPTCHA',text:'Challenge'}}};
 for(const status of [200,204,299]){
  assert.equal(await inspectMarketplaceResponse(response(status,{server:'cloudflare','cf-ray':'correlate-123','cf-mitigated':'other'}),page),undefined);
 }
 assert.equal(sampled,0);
 for(const [status,reason,blocked] of [[403,'access_denied',403],[429,'rate_limited',429],[500,'http_error',undefined],[302,'http_error',undefined]] as const){
  const error=await marketplaceHttpError(response(status,{server:'cloudflare','cf-ray':'correlate-123'}),page);
  assert.equal(error.access.reason,reason);assert.equal(throttledStatus(error),blocked);
 }
 assert.equal(sampled,2);
});
