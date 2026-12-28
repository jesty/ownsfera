import {database} from '../../sqlite-store.js';
import {origin} from '../../comment-federation.js';
import {profileId} from '../../profile-federation.js';
import {safeHttp} from '../../safe-http.js';
import {ByteLru,WorkGate} from '../../performance.js';
import {checkPeer} from '../../messaging-store.js';

export type PeerProfile={name:string;avatar:string};
const cache=new ByteLru<{value:PeerProfile;expires:number}>(256_000,256,120_000);
const gate=new WorkGate(4,24);

export function peerProfileFields(peer:string,name:unknown,avatar:unknown):PeerProfile{
 const url=new URL(peer),id=profileId(peer,url.origin).slice(2);
 let image='';
 if(typeof avatar==='string'&&avatar.length<=1024){
  try{const u=new URL(avatar,peer);if(u.origin===url.origin&&!u.username&&!u.password&&!u.search&&!u.hash&&new RegExp('^/social/media/'+id+'/[a-f0-9]{64}\\.webp$').test(u.pathname))image=u.href}catch{}
 }
 return {name:typeof name==='string'?name.trim().slice(0,100):'',avatar:image};
}

export async function peerProfile(owner:string,peer:string):Promise<PeerProfile>{
 checkPeer(owner,peer);
 const url=new URL(peer);
 if(url.origin===origin()){
  const row=database().prepare("SELECT json_extract(data,'$.profile.nick') AS name,json_extract(data,'$.profile.avatar') AS avatar FROM profiles WHERE id=?").get(profileId(peer,origin()));
  return peerProfileFields(peer,row?.name,row?.avatar);
 }
 const cached=cache.get(peer);
 if(cached&&cached.expires>Date.now())return cached.value;
 return gate.run(async()=>{
  const existing=cache.get(peer);if(existing&&existing.expires>Date.now())return existing.value;
  const response=await safeHttp(new URL('feed.json',peer).href,{redirects:0,timeoutMs:5000,maxBytes:1_500_000});
  const metadata=JSON.parse(response.body.toString('utf8'))._ownsfera;
  if(metadata?.version!==1||metadata.id!==profileId(peer,url.origin))throw Error('Invalid public profile');
  const value=peerProfileFields(peer,metadata.name,metadata.avatar);
  cache.set(peer,{value,expires:Date.now()+120_000});return value;
 });
}

export async function remotePeerAvatar(owner:string,peer:string){
 const value=await peerProfile(owner,peer);
 if(new URL(peer).origin===origin()||!value.avatar)throw Error('Profile photo unavailable');
 return gate.run(async()=>{
  const response=await safeHttp(value.avatar,{redirects:0,timeoutMs:5000,maxBytes:2_000_000});
  if(!/^image\/webp(?:;|$)/i.test(response.contentType)||response.body.toString('ascii',0,4)!=='RIFF'||response.body.toString('ascii',8,12)!=='WEBP')throw Error('Invalid profile photo');
  return response.body;
 });
}
