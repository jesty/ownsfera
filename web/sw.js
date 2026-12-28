// Enables installed PWA integration. Do not cache authenticated pages or private feeds.
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));

let notificationQueue=Promise.resolve();
self.addEventListener('push',event=>{
 let data={};try{data=event.data?.json()||{}}catch{}
 notificationQueue=notificationQueue.catch(()=>{}).then(async()=>{
  const options={body:typeof data.body==='string'?data.body:'New activity',icon:'/icon-192.png',badge:'/icon-192.png',data:{path:typeof data.path==='string'?data.path:'/social'}};
  if(typeof data.tag==='string'&&/^ownsfera:[a-f0-9]{64}:(feed|comments|reactions|messages)$/.test(data.tag)){
   options.tag=data.tag;options.renotify=false;
   options.data.updatedAt=Number.isFinite(data.updatedAt)?data.updatedAt:0;
   // An older delivery must not overwrite a newer count still on this device.
   if(typeof self.registration.getNotifications==='function'){
    try{
     const [current]=await self.registration.getNotifications({tag:data.tag});
     if(current&&current.data?.updatedAt>options.data.updatedAt){
      options.body=current.body;options.data=current.data;
     }
    }catch{} // Older browsers can still replace notifications by tag.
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
