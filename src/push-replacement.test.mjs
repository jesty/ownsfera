import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const script=await readFile(new URL('../web/sw.js',import.meta.url),'utf8');
const tag=(profile,group)=>'ownsfera:'+profile.repeat(64)+':'+group;
function worker(){
 const handlers={},visible=new Map(),shown=[],opened=[];
 const registration={
  async getNotifications({tag}){return visible.has(tag)?[visible.get(tag)]:[]},
  async showNotification(title,options){shown.push({title,...options});visible.set(options.tag??Symbol(),options)}
 };
 const self={registration,location:{origin:'https://example.test'},addEventListener:(name,fn)=>handlers[name]=fn,clients:{claim(){},matchAll:async()=>[],openWindow:async url=>opened.push(url)},skipWaiting(){}};
 vm.runInNewContext(script,{self,URL},{filename:new URL('../web/sw.js',import.meta.url).pathname});
 async function dispatch(name,data){let promise;handlers[name]({...data,waitUntil:p=>promise=p});await promise}
 return {registration,visible,shown,opened,dispatch,push:data=>dispatch('push',{data:{json:()=>data}})};
}
test('push replaces one notification by profile and category, silently, with absolute counts',async()=>{
 const w=worker(),feed=tag('a','feed'),comments=tag('a','comments'),other=tag('b','feed');
 await w.push({tag:feed,body:'3 unread updates',updatedAt:10,path:'/social'});
 await w.push({tag:feed,body:'8 unread updates',updatedAt:20,path:'/social'});
 await w.push({tag:comments,body:'2 unread comments',updatedAt:22,path:'/social/notifications'});
 await w.push({tag:other,body:'1 unread update',updatedAt:23,path:'/social?profile=other'});
 assert.equal(w.visible.size,3);assert.equal(w.visible.get(feed).body,'8 unread updates');
 assert.equal(w.visible.get(feed).renotify,false);
 // Reordered delivery cannot roll back the count or path.
 await w.push({tag:feed,body:'3 unread updates',updatedAt:10,path:'/social/old'});
 assert.equal(w.visible.get(feed).body,'8 unread updates');assert.equal(w.visible.get(feed).data.path,'/social');
 w.visible.delete(feed);await w.push({tag:feed,body:'1 unread update',updatedAt:30});
 assert.equal(w.visible.get(feed).body,'1 unread update');assert.equal(w.visible.size,3);
 let closed=false;
 await w.dispatch('notificationclick',{notification:{data:w.visible.get(other).data,close:()=>{closed=true;w.visible.delete(other)}}});
 assert.equal(closed,true);assert.equal(w.opened[0],'https://example.test/social?profile=other');
});
test('old payloads, malformed payloads and unsupported notification lookup remain usable',async()=>{
 const w=worker();
 await w.push({body:'Test notification'});
 await w.push({tag:'untrusted',body:'legacy'});
 await w.dispatch('push',{data:{json(){throw Error('invalid')}}});
 assert.equal(w.shown[0].tag,undefined);assert.equal(w.shown[1].tag,undefined);assert.equal(w.shown[2].body,'New activity');
 w.registration.getNotifications=async()=>{throw Error('unsupported')};
 await w.push({tag:tag('a','messages'),body:'2 unread private messages'});
 assert.equal(w.visible.get(tag('a','messages')).body,'2 unread private messages');
 delete w.registration.getNotifications;
 await w.push({tag:tag('a','messages'),body:'3 unread private messages'});
 assert.equal(w.visible.get(tag('a','messages')).body,'3 unread private messages');
});

test('concurrent pushes are serialized and a failed display does not poison the next update',async()=>{
 const w=worker(),feed=tag('a','feed');
 await Promise.all([w.push({tag:feed,body:'8 unread updates',updatedAt:8}),w.push({tag:feed,body:'3 unread updates',updatedAt:3})]);
 assert.equal(w.visible.get(feed).body,'8 unread updates');
 const show=w.registration.showNotification;
 w.registration.showNotification=async()=>{throw Error('unavailable')};
 await assert.rejects(w.push({tag:feed,body:'9 unread updates',updatedAt:9}));
 w.registration.showNotification=show;
 await w.push({tag:feed,body:'10 unread updates',updatedAt:10});
 assert.equal(w.visible.get(feed).body,'10 unread updates');
});

test('300 historical unread items never carry into the next notification; opening and dismissing reset just that category',async()=>{
 const w=worker(),feed=tag('a','feed'),comments=tag('a','comments');
 const event=(tag,count,id,updatedAt)=>({tag,count,batchId:id.repeat(64),updatedAt,path:'/social',body:count+' new updates'});
 await w.push({tag:feed,body:'300 unread updates',updatedAt:1});
 await w.push(event(feed,10,'a',2));
 assert.equal(w.visible.get(feed).body,'10 new updates');
 await w.push({tag:feed,body:'310 unread updates',updatedAt:3});assert.equal(w.visible.get(feed).body,'10 new updates');
 await w.push(event(feed,3,'b',3));assert.equal(w.visible.get(feed).body,'13 new updates');
 await w.push(event(feed,3,'b',4));assert.equal(w.visible.get(feed).body,'13 new updates');
 await w.push(event(feed,5,'b',5));assert.equal(w.visible.get(feed).body,'15 new updates');
 await w.push(event(comments,2,'c',6));assert.equal(w.visible.get(comments).body,'2 new comments');
 await w.dispatch('notificationclick',{notification:{data:w.visible.get(feed).data,close:()=>w.visible.delete(feed)}});
 await w.push(event(feed,4,'d',7));assert.equal(w.visible.get(feed).body,'4 new updates');
 assert.equal(w.visible.get(comments).body,'2 new comments');
 w.visible.delete(feed);
 await w.push(event(feed,1,'e',8));assert.equal(w.visible.get(feed).body,'1 new update');
 await w.push(event(feed,2,'f',7));assert.equal(w.visible.get(feed).body,'3 new updates');
});
