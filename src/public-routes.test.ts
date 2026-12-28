import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import type {IncomingMessage,ServerResponse} from 'node:http';
import {baseUrl} from './modules/feed/public-urls.js';
import {profileFollowControl} from './server/profile-follow-control.js';
import {handlePublicRoutes} from './server/public-routes.js';
type Dependencies=NonNullable<Parameters<typeof handlePublicRoutes>[5]>;
const id='a'.repeat(40);
const path='/social/u/'+id+'/rss.xml';
function fixture(overrides:Partial<Dependencies>={}){
 const reads:string[]=[];const calls:string[]=[];
 const deps:Dependencies={
 localIdentity:()=>({id:'u_'+id,name:'Local',provider:'local'}),
 session:()=>null,profileAllowed:()=>false,serveMedia:async()=>false,
 federationMessages:async()=>{calls.push('messages');return false},
 publicComments:async()=>{calls.push('comments');return false},
 publicFile:async()=>({content:Buffer.from('<rss/>'),type:'application/rss+xml'}),
 recordFeedRead:(owner)=>{reads.push(owner)},adSenseAdsTxt:()=>'',loadSources:async()=>[],...overrides};
 async function call(urlPath:string,method='GET',headers:Record<string,string>={},guest=false,demo=false){
  const res=new EventEmitter();let status=0;let responseHeaders:Record<string,string>={};let payload:unknown;
  Object.assign(res,{writeHead:(code:number,h:Record<string,string>)=>{status=code;responseHeaders=h},end:(value:unknown)=>{payload=value;res.emit('finish')}});
  const handled=await handlePublicRoutes({method,headers} as IncomingMessage,res as unknown as ServerResponse,new URL(urlPath,'http://localhost'),guest,demo,deps);
  return {handled,status,headers:responseHeaders,payload};
 }
 return {call,reads,calls};
}
test('public feeds preserve cache validators and count only successful reads',async()=>{
 const f=fixture();const first=await f.call(path);assert.equal(first.status,200);assert.equal(first.headers['Content-Type'],'application/rss+xml; charset=utf-8');assert.deepEqual(f.reads,['u_'+id]);
 const cached=await f.call(path,'GET',{'if-none-match':first.headers.ETag});assert.equal(cached.status,304);assert.equal(cached.payload,undefined);assert.equal(f.reads.length,1);
 const demo=await f.call(path,'GET',{'if-none-match':first.headers.ETag},false,true);assert.equal(demo.headers['Cache-Control'],'no-store');
});
test('public routing preserves federation order and missing profile responses',async()=>{
 const f=fixture({publicFile:async()=>null});assert.equal((await f.call(path)).status,404);assert.deepEqual(f.calls,['messages','comments']);assert.equal((await f.call('/api/state')).handled,false);
});
test('media ownership is not granted to anonymous callers or another guest',async()=>{
 const allowed:boolean[]=[];const f=fixture({serveMedia:async(_req,_res,_path,own)=>{allowed.push(!!own);return false}});
 await f.call('/social/media/'+id+'/photo');await f.call('/social/media/'+id+'/photo','GET',{},true);await f.call('/social/media/'+'b'.repeat(40)+'/photo','GET',{},true);assert.deepEqual(allowed,[false,true,false]);
});

test('existing public HTML receives theme before cache validation, with untouched feed bytes',async()=>{
 const original='<html><head><meta name="color-scheme" content="light"><title>Existing publication</title></head><body><main>Story</main></body></html>';
 const f=fixture({publicFile:async()=>({content:Buffer.from(original),type:'text/html'})});
 const first=await f.call('/social/u/'+id+'/');const html=String(first.payload);
 assert.equal(first.status,200);assert.match(html,/public-page-theme-v1/);assert.match(html,/prefers-color-scheme: dark/);assert.doesNotMatch(html,/content="light">/);assert.match(html,/<main>Story<\/main>/);
 assert.equal((await f.call('/social/u/'+id+'/','GET',{'if-none-match':first.headers.ETag})).status,304);assert.equal(f.reads.length,0);
 const themed=fixture({publicFile:async()=>({content:Buffer.from(html),type:'text/html'})});
 assert.equal(String((await themed.call('/social/u/'+id+'/')).payload),html);
 const feed=fixture();assert.equal(String((await feed.call(path)).payload),'<rss/>');
});

test('static profile action is session-specific, never shared-cached and never leaks delegated profile state',async()=>{
 const marker='<!-- profile-follow-action --><a>Follow</a><!-- /profile-follow-action -->';
 const owner='u_'+id,other='u_'+'b'.repeat(40);
 const profile='/social/u/'+id+'/';
 const html='<html><head></head><body>'+marker+'</body></html>';
 const calls:string[]=[];
 const deps={publicFile:async()=>({content:Buffer.from(html),type:'text/html'}),profileAllowed:(_p:string,selected:string)=>selected===other||selected===owner,loadSources:async(p:string)=>{calls.push(p);return []}};
 const anon=fixture(deps);const a=await anon.call(profile);assert.match(String(a.payload),/>Follow</);assert.equal(a.headers['Cache-Control'],'private, no-store');assert.equal(a.headers.Vary,'Cookie');
 const own=fixture({...deps,session:()=>({id:owner,name:'Owner',provider:'passkey'})});assert.doesNotMatch(String((await own.call(profile)).payload),/>Follow</);
 const logged=fixture({...deps,session:()=>({id:other,name:'Other',provider:'passkey'})});
 assert.match(String((await logged.call(profile)).payload),/data-target=.*>Follow<\/button>/);
 assert.doesNotMatch(String((await logged.call(profile+'?profile=u_'+'c'.repeat(40))).payload),/>Follow</);
 assert.deepEqual(calls,[other]);
 assert.equal((await logged.call(profile,'GET',{'if-none-match':a.headers.ETag})).status,200);
 const followed=fixture({...deps,session:()=>({id:other,name:'Other',provider:'passkey'}),loadSources:async()=>[{slug:'source',name:'Author',url:baseUrl(owner)+'rss.xml',type:'rss',bio:'',handle:''}]});
 assert.match(String((await followed.call(profile)).payload),/data-source="source">Unfollow<\/button>/);
 assert.doesNotMatch(String((await followed.call(profile+'?profile='+owner)).payload),/>Unfollow</);
});

test('follow control recognizes alternate feed URLs and renders Unfollow with escaped source slug',()=>{
 const url='https://example.org/social/u/'+id+'/';
 const html='<!-- profile-follow-action -->guest<!-- /profile-follow-action -->';
 assert.match(profileFollowControl(html,'u_'+id,url,'u_'+'b'.repeat(40),[{url:url+'atom.xml',slug:'a"b'}]),/data-source="a&quot;b"/);
 assert.match(profileFollowControl(html,'u_'+id,url,'u_'+'b'.repeat(40),[{url:url+'rss.xml',slug:'source'}]),/>Unfollow<\/button>/);
});
