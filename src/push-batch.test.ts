import {test} from 'node:test';
import assert from 'node:assert/strict';
import {appendPush,batchDue,batchMessage,pushInterval} from './push-batch.js';
test('push batch deadline is fixed at first event, including after serialization',()=>{
 let b=appendPush(undefined,{key:'source:a',name:'News',count:1,kind:'feed'},1000);
 b=appendPush(b,{key:'source:a',name:'News',count:2,kind:'feed'},200000);
 b=appendPush(b,{key:'comment',name:'',count:1,kind:'comment',post:'https://example.com/post'},250000);
 b=JSON.parse(JSON.stringify(b));assert.equal(b.first,1000);assert.equal(batchDue(b,5,300999),false);assert.equal(batchDue(b,5,301000),true);
 assert.equal(batchMessage(b.events).body,'4 new updates · 3 feed updates, 1 comment');
 assert.equal(batchDue(b,0,1000),true);assert.equal(batchDue({...b,retryAt:400000},5,301000),false);
});
test('push intervals and single event destinations',()=>{for(const n of [0,5,15,30,60])assert.equal(pushInterval(n),n);assert.throws(()=>pushInterval(7));assert.throws(()=>pushInterval('5'));assert.equal(batchMessage([{key:'c',name:'',kind:'comment',count:1}]).path,'/social/notifications')});

test('push categories preserve batch grouping but never expose source names or private content',async()=>{
 const {splitPushEvents,pushSummary}=await import('./push-batch.js');
 const groups=splitPushEvents([{key:'source:a',name:'Private name',kind:'feed',count:2},{key:'watch:a',name:'Search',kind:'watch',count:1},{key:'c',name:'Secret',kind:'comment',count:1},{key:'r',name:'Secret',kind:'reaction',count:2}]);
 assert.deepEqual([...groups.keys()],['feed','comments','reactions']);
 assert.equal(groups.get('feed')?.length,2);
 assert.deepEqual(pushSummary('feed',3),{body:'3 unread updates',path:'/social'});
 assert.deepEqual(pushSummary('comments',1),{body:'1 unread comment',path:'/social/notifications'});
 assert.deepEqual(pushSummary('reactions',2),{body:'2 unread reactions',path:'/social/notifications'});
 assert.deepEqual(pushSummary('messages',2),{body:'2 unread private messages',path:'/social/messages'});
});

test('feed count includes currently cached unread entries and falls back only for unavailable sources',async()=>{
 const {feedPushUnread}=await import('./push-batch.js');
 const events=[{key:'a',name:'A',kind:'feed' as const,count:3},{key:'b',name:'B',kind:'feed' as const,count:2}];
 assert.equal(feedPushUnread([{key:'a',unread:0},{key:'b',unread:4},{key:'c',unread:5},{key:'disabled',unread:100}],events,{a:[],b:[],c:[]}),9);
 assert.equal(feedPushUnread([{key:'a',unread:0},{key:'b',error:'offline'}],events,{a:[],b:[]}),2);
 assert.equal(feedPushUnread([],events,{a:[],b:[]}),0);
});
