import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import type {IncomingMessage} from 'node:http';
import webpush from 'web-push';

test('durable push sends scoped new-activity counts and retries only failed categories',async t=>{
 const root=await mkdtemp(join(process.cwd(),'.push-test-'));process.env.WATCH_DATA_DIR=root;process.env.PUBLIC_URL='https://local.example';
 const s=await import('./sqlite-store.js'),sessions=await import('./device-sessions.js'),family=await import('./family-store.js'),dm=await import('./messaging-store.js'),push=await import('./web-push.js'),{profileUrl}=await import('./profile-federation.js');
 const alice='u_'+'a'.repeat(40),bob='u_'+'b'.repeat(40);
 try{
  await s.openStorage(root);family.initializeFamilies([alice,bob]);dm.initMessaging();
  const session=sessions.newSession(alice,'passkey',{headers:{}} as IncomingMessage,Date.now()+600000);
  const principal={id:alice,provider:'passkey' as const,name:'Alice',sessionId:session.id};
  const sub={endpoint:'https://fcm.googleapis.com/fcm/send/fixture',keys:{p256dh:Buffer.alloc(65,1).toString('base64url'),auth:Buffer.alloc(16,2).toString('base64url')}};
  const sent:any[]=[];let failComments=true;
  t.mock.method(webpush,'sendNotification',async (_sub:unknown,body:string)=>{const payload=JSON.parse(body);sent.push(payload);if(payload.tag?.endsWith(':comments')&&failComments)throw Error('network');return {}});
  push.subscribePush(alice,principal,sub);
  push.setPushPreference(alice,{key:'source:a',enabled:true},new Set(['source:a']));
  push.setPushPreference(alice,{interval:0},new Set());
  let ids=Array.from({length:300},(_,i)=>'old-'+i),unread=300;
  const feeds=async()=>[{key:'source:a',name:'Do not expose',ids,unread}];
  await push.pollPush(feeds);assert.equal(sent.length,0);
  ids.push(...Array.from({length:10},(_,i)=>'new-'+i));unread=310;
  const add=(id:string,kind:string,seen:number)=>s.database().prepare('INSERT INTO interaction_notifications VALUES(?,?,?,?,?,?,?,?,?)').run(alice,id,'https://example.test/post',kind,'actor','private name','private content',new Date().toISOString(),seen);
  add('a','comment',0);add('b','reaction',0);add('c','comment',1);
  await push.pollPush(feeds);
  assert.equal(sent.length,3);assert.equal(sent[0].body,'10 new updates');assert.match(sent[0].tag,/^ownsfera:[a-f0-9]{64}:feed$/);
  assert.deepEqual(sent.slice(1).map(p=>p.body),['1 new comment','1 new reaction']);
  assert.ok(sent.every(p=>!JSON.stringify(p).includes('private content')&&!JSON.stringify(p).includes('Do not expose')));
  const [key]=s.recordIds('push-batch');const pending=s.getRecord<any>('push-batch',key)!;assert.equal(pending.events.length,1);assert.equal(pending.events[0].kind,'comment');
  s.putRecord('push-batch',key,{...pending,retryAt:0});failComments=false;await push.pollPush(feeds);
  assert.equal(sent.length,4);assert.equal(sent[3].tag,sent[1].tag);assert.equal(sent[3].batchId,sent[1].batchId);assert.equal(s.recordIds('push-batch').length,0);
  // A read item does not cause a replacement with an incorrect cumulative count.
  ids.push('read');unread=0;await push.pollPush(feeds);assert.equal(sent.length,4);
  const a=profileUrl(alice,process.env.PUBLIC_URL!),b=profileUrl(bob,process.env.PUBLIC_URL!);
  const {blank}=await import('./modules/profiles/repository.js'),{pushSourceFeeds}=await import('./social.js');
  const author=blank(),reader=blank(),now=new Date().toISOString();
  const readId='11111111-1111-4111-8111-111111111111',unreadId='22222222-2222-4222-8222-222222222222';
  author.posts=[readId,unreadId].map(id=>({id,title:'',text:'private text',type:'post',image:null,link:null,createdAt:now,updatedAt:now}));
  reader.sources=[{slug:'person',name:'Bob',url:b,bio:'',handle:'',type:'user'}];reader.read=['person:'+readId];
  s.writeSocial(bob,author);s.writeSocial(alice,reader);
  const source=await pushSourceFeeds(alice,new Set(['source:person']));
  assert.equal(source[0].unread,1);assert.deepEqual(new Set(source[0].ids),new Set([readId,unreadId]));
  assert.equal((await pushSourceFeeds(alice,new Set())).length,0);
  dm.sendMessage(bob,a,'secret body','Bob');assert.equal(push.messagePushUnread(alice),1);
  const result=await push.deliverMessagePush(alice,[],()=>true,'message-1');assert.equal(result.retry,false);
  assert.equal(sent[4].body,'1 new private message');assert.equal(sent[4].path,'/social/messages');assert.match(sent[4].tag,/:messages$/);
  await push.deliverMessagePush(alice,result.done,()=>true,'message-1');assert.equal(sent.length,5);
  dm.threadAction(alice,b,'accept');dm.threadAction(alice,b,'mute');assert.equal(push.messagePushUnread(alice),0);
  assert.equal((await push.deliverMessagePush(alice,[],()=>true,'message-1')).retry,false);assert.equal(sent.length,5);
  dm.setMessageSettings(alice,false);assert.equal(push.messagePushUnread(alice),0);
 }finally{s.closeStorage();await rm(root,{recursive:true,force:true})}
});
