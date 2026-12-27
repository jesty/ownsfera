import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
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
  const {createProfileKey}=await import('./profile-federation.js');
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
  changeCircle(owner,a,'Friends',[]);
  assert.equal(await readPrivateFile(owner,a,remote),null);
  assert.deepEqual(await privateItems(owner,local),[],'stale generation fails closed');
  await generatePrivateFiles(owner,user);
  assert.equal((await privateItems(owner,local)).length,1,'other membership still grants access');
  deleteCircle(owner,b);await generatePrivateFiles(owner,user);
  assert.deepEqual(await privateItems(owner,local),[]);
  assert.equal(await readPrivateFile(owner,'manifest',local),null);
 }finally{closeStorage();await rm(root,{recursive:true,force:true})}
});
