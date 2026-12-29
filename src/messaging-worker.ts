import {ROOT} from './multi-store.js';
import {openStorage,waitForWebStorage} from './sqlite-store.js';
import {initMessaging,workerLease,dueMessages,finishMessage,eligible,familyPeerAllowed,checkPeer,dueMessagePush,pushAllowed,finishMessagePush} from './messaging-store.js';
import {transmit} from './messaging-federation.js';
import {deliverMessagePush} from './web-push.js';
import {randomUUID} from 'node:crypto';
const owner=randomUUID(),abort=new AbortController();
process.once('SIGTERM',()=>abort.abort());process.once('SIGINT',()=>abort.abort());
const sleep=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms));
async function main(){
 if(!await waitForWebStorage(ROOT,{signal:abort.signal}))return;await openStorage(ROOT);initMessaging();
 console.info('Messaging worker ready pid='+process.pid);
 while(!abort.signal.aborted){
  if(workerLease(owner)){
   // Renew lease before each job; signed requests are idempotent on remote servers.
   for(const job of dueMessages()){
    if(abort.signal.aborted||!workerLease(owner))break;
    try{if(!eligible(job.owner)||!familyPeerAllowed(job.owner,job.payload.recipient)){finishMessage(job,false,true);continue}checkPeer(job.owner,job.payload.recipient);await transmit(job.payload);if(workerLease(owner))finishMessage(job,true)}
    catch(e){if(workerLease(owner))finishMessage(job,false);console.warn('Message delivery deferred')}
   }
   for(const job of dueMessagePush()){
    if(abort.signal.aborted||!workerLease(owner))break;
    try{if(!pushAllowed(job.owner,job.id)){finishMessagePush(job,[],false);continue}const result=await deliverMessagePush(job.owner,job.done,()=>pushAllowed(job.owner,job.id)&&workerLease(owner),job.id);if(workerLease(owner))finishMessagePush(job,result.done,result.retry)}catch{if(workerLease(owner))finishMessagePush(job,job.done,true)}
   }
  }
  await sleep(1000);
 }
}
main().catch(e=>{console.error('Messaging worker failed',e instanceof Error?e.message:'unknown');process.exit(1)});
