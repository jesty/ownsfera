import {randomUUID} from 'node:crypto';
import {origin,blocked,instanceKeys,remoteJson,INSTANCE_DISCOVERY_PATH} from './comment-federation.js';
import {profileId,ensureProfileKey,signValue,verifyValue,verifyProfileCertificate} from './profile-federation.js';
import {canonicalPeer,type MessagePayload} from './messaging-store.js';
export type Wire={version:1;type:'ownsfera-dm-v1';issuer:string;audience:string;issued:number;nonce:string;profileKeyId:string;payload:MessagePayload};
export type SignedMessage={intent:Wire;signature:string;profileSignature:string};
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
export function validateWire(i:Wire,audience:string,now=Date.now()){
 if(!i||i.version!==1||i.type!=='ownsfera-dm-v1'||i.audience!==audience||!Number.isSafeInteger(i.issued)||Math.abs(i.issued-now)>120000||typeof i.nonce!=='string'||!uuid.test(i.nonce)||typeof i.profileKeyId!=='string'||!/^[a-f0-9]{64}$/.test(i.profileKeyId))throw Error('Invalid message envelope');
 const p=i.payload;if(!p||typeof p.id!=='string'||!uuid.test(p.id)||typeof p.name!=='string'||!p.name.trim()||p.name.length>100||typeof p.text!=='string'||p.text.length>4000||!Number.isSafeInteger(p.created)||p.created<=0||p.created>now+120000||!(p.operation==='message'&&p.text.trim()||p.operation==='read'&&p.text===''))throw Error('Invalid message payload');
 if(canonicalPeer(p.sender)!==p.sender||canonicalPeer(p.recipient)!==p.recipient||new URL(p.sender).origin!==i.issuer||new URL(p.recipient).origin!==i.audience||i.issuer===i.audience||blocked(i.issuer)||new URL(i.issuer).protocol!=='https:')throw Error('Invalid message identity');
 return p;
}
export function signMessage(payload:MessagePayload):SignedMessage{
 const issuer=origin(),key=ensureProfileKey(profileId(payload.sender,issuer));const intent:Wire={version:1,type:'ownsfera-dm-v1',issuer,audience:new URL(payload.recipient).origin,issued:Date.now(),nonce:randomUUID(),profileKeyId:key.keyId,payload};
 return {intent,signature:signValue(intent,instanceKeys().privateKey),profileSignature:signValue(intent,key.privateKey)};
}
export async function verifyMessage(env:SignedMessage){
 const p=validateWire(env?.intent,origin()),i=env.intent;
 const discovery=await remoteJson(i.issuer+INSTANCE_DISCOVERY_PATH);
 if(discovery?.origin!==i.issuer||discovery?.version!==1||discovery?.messaging!==1||typeof discovery.publicKey!=='string'||discovery.publicKey.length>512||!verifyValue(i,env.signature,discovery.publicKey))throw Error('Invalid message instance signature');
 const certificate=await remoteJson(p.sender+'federation-key.json'),key=verifyProfileCertificate(certificate,i.issuer,p.sender,i.profileKeyId,discovery.publicKey);
 if(!verifyValue(i,env.profileSignature,key))throw Error('Invalid message profile signature');return p;
}
// Receipts are domain-separated, bind the original message and are signed by the recipient.
export type AckIntent={version:1;type:'ownsfera-dm-ack-v1';issuer:string;audience:string;sender:string;recipient:string;id:string;operation:'message'|'read';created:number;issued:number;profileKeyId:string};
export type SignedAck={intent:AckIntent;signature:string;profileSignature:string};
export function signAck(payload:MessagePayload):SignedAck{
 const issuer=origin(),key=ensureProfileKey(profileId(payload.recipient,issuer));
 const intent:AckIntent={version:1,type:'ownsfera-dm-ack-v1',issuer,audience:new URL(payload.sender).origin,sender:payload.recipient,recipient:payload.sender,id:payload.id,operation:payload.operation,created:payload.created,issued:Date.now(),profileKeyId:key.keyId};
 return {intent,signature:signValue(intent,instanceKeys().privateKey),profileSignature:signValue(intent,key.privateKey)};
}
export function checkAck(env:SignedAck,payload:MessagePayload,instancePublicKey:string,certificate:unknown,now=Date.now()){
 const i=env?.intent;if(!i||i.version!==1||i.type!=='ownsfera-dm-ack-v1'||i.issuer!==new URL(payload.recipient).origin||i.audience!==new URL(payload.sender).origin||i.sender!==payload.recipient||i.recipient!==payload.sender||i.id!==payload.id||i.operation!==payload.operation||i.created!==payload.created||!Number.isSafeInteger(i.issued)||Math.abs(i.issued-now)>120000||typeof i.profileKeyId!=='string'||!/^[a-f0-9]{64}$/.test(i.profileKeyId)||!verifyValue(i,env.signature,instancePublicKey))throw Error('Invalid message acknowledgement');
 const key=verifyProfileCertificate(certificate,i.issuer,i.sender,i.profileKeyId,instancePublicKey);if(!verifyValue(i,env.profileSignature,key))throw Error('Invalid acknowledgement profile signature');
}
export async function transmit(payload:MessagePayload){
 const target=new URL(payload.recipient).origin,discovery=await remoteJson(target+INSTANCE_DISCOVERY_PATH);if(discovery?.origin!==target||discovery?.messaging!==1||typeof discovery.publicKey!=='string'||discovery.publicKey.length>512)throw Error('Remote messaging unavailable');
 const response=await remoteJson(target+'/api/federation/messages',signMessage(payload));
 const certificate=await remoteJson(payload.recipient+'federation-key.json');checkAck(response,payload,discovery.publicKey,certificate);
}
