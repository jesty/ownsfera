// Enables installed PWA integration. Do not cache authenticated pages or private feeds.
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));

let notificationQueue=Promise.resolve();
const notificationWords={feed:['new update','new updates'],comments:['new comment','new comments'],reactions:['new reaction','new reactions'],messages:['new private message','new private messages']};
function mergeActivity(data,current,options,group){
 const old=current?.data;
 // Only a still-visible notification using this protocol is an accumulation window.
 // Older absolute-count notifications deliberately start again with the incoming batch.
 const batches=Array.isArray(old?.batches)?old.batches:[];
 const prior=batches.find(entry=>entry.id===data.batchId);
 const count=Math.max(0,data.count-(prior?.count||0))+(Number.isSafeInteger(old?.activityCount)&&batches.length?old.activityCount:0);
 const words=notificationWords[group];
 options.body=count+' '+words[count===1?0:1];
 options.data.activityCount=count;
 options.data.batches=[...batches.filter(entry=>entry.id!==data.batchId),{id:data.batchId,count:Math.max(data.count,prior?.count||0)}].slice(-256);
 if(old?.updatedAt>options.data.updatedAt){options.data.updatedAt=old.updatedAt;options.data.path=old.path}
}
self.addEventListener('push',event=>{
 let data={};try{data=event.data?.json()||{}}catch{}
 notificationQueue=notificationQueue.catch(()=>{}).then(async()=>{
  const options={body:typeof data.body==='string'?data.body:'New activity',icon:'/icon-192.png',badge:'/icon-192.png',data:{path:typeof data.path==='string'?data.path:'/social'}};
  if(typeof data.tag==='string'&&/^ownsfera:[a-f0-9]{64}:(feed|comments|reactions|messages)$/.test(data.tag)){
   options.tag=data.tag;options.renotify=false;
   options.data.updatedAt=Number.isFinite(data.updatedAt)?data.updatedAt:0;
   let current;
   if(typeof self.registration.getNotifications==='function'){
    try{[current]=await self.registration.getNotifications({tag:data.tag})}catch{}
   }
   if(Number.isSafeInteger(data.count)&&data.count>0&&typeof data.batchId==='string'&&/^[a-f0-9]{64}$/.test(data.batchId)){
    mergeActivity(data,current,options,data.tag.split(':').pop());
   }else if(current&&(current.data?.activityCount||current.data?.updatedAt>options.data.updatedAt)){
    // Compatibility for queued payloads from older servers.
    options.body=current.body;options.data=current.data;
   }
  }
  await self.registration.showNotification('ownsfera',options);
 });
 event.waitUntil(notificationQueue);
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 event.waitUntil((async()=>{const u=new URL(event.notification.data?.path||'/social',self.location.origin);const target=u.origin===self.location.origin&&u.pathname.startsWith('/social')?u.href:self.location.origin+'/social';const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});const client=clients.find(c=>c.url===target);if(client)await client.focus();else await self.clients.openWindow(target)})());
});
