import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import type {IncomingMessage,ServerResponse} from 'node:http';
import type {Identity} from './auth.js';
import type {SocialMutate} from './modules/profiles/mutations.js';
import type {Post} from './modules/feed/types.js';

test('circle snapshots, membership isolation, revocation and signed requests',async()=>{
 const root=await mkdtemp(join(tmpdir(),'ownsfera-circles-'));
 process.env.WATCH_DATA_DIR=root;process.env.PUBLIC_URL='https://owner.example';
 const {openStorage,closeStorage}=await import('./sqlite-store.js');
 await openStorage(root);
 try{
  const {createCircle,changeCircle,deleteCircle,validateVisibility}=await import('./modules/circles/repository.js');
  const {generatePrivateFiles,privateItems,readPrivateFile}=await import('./modules/circles/static-feeds.js');
  const {postItems,generatePublicFiles}=await import('./modules/publications/render.js');
  const {blank}=await import('./modules/profiles/repository.js');
  const {baseUrl}=await import('./modules/feed/public-urls.js');
  const {createProfileKey,certifyProfileKey}=await import('./profile-federation.js');
  const {signPrivateGet,parsePrivateGet,verifyPrivateGet}=await import('./modules/circles/http-signatures.js');
  const owner='u_'+'a'.repeat(40),local=baseUrl('u_'+'b'.repeat(40)),remote='https://remote.example/social/u/'+'c'.repeat(40)+'/',outsider=baseUrl('u_'+'d'.repeat(40));
  const a=createCircle(owner,'Friends'),b=createCircle(owner,'Family'),c=createCircle(owner,'Work');
  assert.throws(()=>createCircle(owner,'Fourth'));
  assert.throws(()=>validateVisibility('u_'+'d'.repeat(40),{kind:'circles',circleIds:[a]}));
  changeCircle(owner,a,'Friends',[local,remote]);changeCircle(owner,b,'Family',[local]);changeCircle(owner,c,'Work',[]);
  const user=blank({id:owner,name:'Owner',provider:'passkey'});
  function post(text:string,visibility?:Post['visibility']):Post{return {id:randomUUID(),type:'post',title:text,text,image:null,link:null,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),visibility}}
  const secret=post('SECRET CIRCLE',{kind:'circles',circleIds:[a,b]});
  user.posts=[post('PUBLIC'),secret,post('OWNER ONLY',{kind:'private'})];
  assert.equal(await readPrivateFile(owner,a,local),null,'missing snapshot fails closed');
  assert.equal(postItems(owner,user).length,1);
  await generatePublicFiles(owner,user);
  const publicDir=join(root,'social','public',owner.slice(2));
  for(const name of ['rss.xml','atom.xml','feed.json','index.html']){
   const content=await readFile(join(publicDir,name),'utf8');
   assert.ok(content.includes('PUBLIC'));
   assert.ok(!content.includes('SECRET CIRCLE')&&!content.includes('OWNER ONLY')&&!content.includes(secret.id));
  }
  await assert.rejects(readFile(join(publicDir,'post',secret.id+'.html')),/ENOENT/);
  await generatePrivateFiles(owner,user);
  assert.equal((await privateItems(owner,local)).length,1);
  assert.equal((await privateItems(owner,remote)).length,1);
  assert.equal((await privateItems(owner,baseUrl(owner))).length,2);
  assert.equal(await readPrivateFile(owner,a,outsider),null);
  assert.equal(await readPrivateFile(owner,'manifest',outsider),null);
  assert.equal(await readPrivateFile(owner,'personal',remote),null);
  assert.deepEqual(JSON.parse((await readPrivateFile(owner,'manifest',local))!.toString()).feeds.sort(),[a,b].sort());
  assert.equal(await readPrivateFile(owner,'../../secret',local),null);
  const target='https://owner.example/federation/private/'+owner+'/'+a,key=createProfileKey(),now=1700000000;
  const signed=signPrivateGet(target,remote,key,now);
  assert.throws(()=>verifyPrivateGet(parsePrivateGet(target+'/other',signed,now),key.publicKey,now));
  assert.throws(()=>verifyPrivateGet(parsePrivateGet(target,{...signed,'x-ownsfera-actor':outsider},now),key.publicKey,now));
  assert.throws(()=>parsePrivateGet(target,signed,now+61));
  assert.equal(verifyPrivateGet(parsePrivateGet(target,signed,now),key.publicKey,now),remote);
  assert.throws(()=>verifyPrivateGet(parsePrivateGet(target,signed,now),key.publicKey,now),/Replayed/);
  const {handleCircles}=await import('./modules/circles/routes.js');
  const {privateFederation}=await import('./modules/circles/federation.js');
  const principal:Identity={id:owner,name:'Owner',provider:'passkey'};
  const mutate:SocialMutate=async(_owner,_identity,fn)=>{const result=await fn(user);await generatePrivateFiles(owner,user);return result};
  function request(method:string,data:unknown={},headers:Record<string,string>={}){
   let status=0,body:Buffer|undefined,returnedHeaders:Record<string,string>={};
   const req=Object.assign(Readable.from([Buffer.from(JSON.stringify(data))]),{method,headers}) as unknown as IncomingMessage;
   const res={writeHead:(code:number,h:Record<string,string>)=>{status=code;returnedHeaders=h},end:(value?:Buffer|string)=>{if(value)body=Buffer.from(value)}} as unknown as ServerResponse;
   return {req,res,status:()=>status,body:()=>body?.toString(),headers:()=>returnedHeaders};
  }
  async function localRequest(method:string,path:string,identity=principal,data:unknown={}){
   const f=request(method,data);assert.equal(await handleCircles(f.req,f.res,path,method,identity,mutate),true);return f;
  }
  process.env.OWNSFERA_EXPERIMENTAL_CIRCLES='0';
  assert.equal((await localRequest('GET','circles')).status(),404);
  process.env.OWNSFERA_EXPERIMENTAL_CIRCLES='1';
  const list=await localRequest('GET','circles');
  assert.equal(JSON.parse(list.body()!).circles.length,3);
  assert.equal((await localRequest('GET','circles',{...principal,provider:'anonymous'})).status(),404);
  const localFeed=await localRequest('GET','private-feed/'+owner+'/'+a,{...principal,id:'u_'+'b'.repeat(40)});
  assert.equal(localFeed.status(),200);assert.equal(localFeed.headers()['Cache-Control'],'private, no-store');assert.ok(localFeed.body()?.includes('SECRET CIRCLE'));
  assert.equal((await localRequest('GET','private-feed/'+owner+'/'+a,{...principal,id:'u_'+'d'.repeat(40)})).status(),404);
  assert.equal((await localRequest('GET','circles/invalid')).status(),404);
  assert.equal((await localRequest('DELETE','circles/'+c)).status(),200);
  assert.equal((await localRequest('POST','circles',principal,{name:'Replacement'})).status(),201);
  assert.equal((await localRequest('PUT','circles/'+b,principal,{name:'Family updated',members:[local]})).status(),200);
  const instance=createProfileKey(),certificate=certifyProfileKey(remote,'https://remote.example',key,instance.privateKey);
  let discoveryCalls=0;
  const remoteFetch=async(url:string)=>{discoveryCalls++;if(url.endsWith('/.well-known/ownsfera.json'))return {origin:'https://remote.example',version:1,profileKeys:true,publicKey:instance.publicKey};if(url===remote+'federation-key.json')return certificate;throw Error('Unexpected request')};
  async function federationRequest(headers:Record<string,string>,method='GET'){
   const f=request(method,{},headers);assert.equal(await privateFederation(f.req,f.res,new URL(target),remoteFetch),true);return f;
  }
  assert.equal((await federationRequest({},'POST')).status(),404);
  assert.equal((await federationRequest({})).status(),404);
  assert.equal(discoveryCalls,0);
  const signedLive=signPrivateGet(target,remote,key);
  const response=await federationRequest(signedLive);
  assert.equal(response.status(),200);assert.equal(response.headers()['Cache-Control'],'private, no-store');assert.ok(response.body()?.includes('SECRET CIRCLE'));
  assert.equal((await federationRequest(signedLive)).status(),404);
  const forged=signPrivateGet(target,remote,createProfileKey());
  assert.equal((await federationRequest(forged)).status(),404);
  changeCircle(owner,a,'Friends',[]);
  const before=discoveryCalls;
  assert.equal((await federationRequest(signPrivateGet(target,remote,key))).status(),404);
  assert.equal(discoveryCalls,before,'revoked remote member cannot trigger discovery');

  assert.equal(await readPrivateFile(owner,a,remote),null);
  assert.deepEqual(await privateItems(owner,local),[],'stale generation fails closed');
  await generatePrivateFiles(owner,user);
  assert.equal((await privateItems(owner,local)).length,1,'other membership still grants access');
  deleteCircle(owner,b);await generatePrivateFiles(owner,user);
  assert.deepEqual(await privateItems(owner,local),[]);
  assert.equal(await readPrivateFile(owner,'manifest',local),null);
 }finally{closeStorage();await rm(root,{recursive:true,force:true})}
});
