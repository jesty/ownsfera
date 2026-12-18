/** One-time, time-bounded pairing requests; the displayed QR never contains the
 * initiator's private proof, so scanning it cannot enroll an attacker.
 * For clustered deployments use a shared atomic store instead of memory.
 */
import {createHash,randomBytes,timingSafeEqual} from 'node:crypto';
import type {Identity} from './auth.js';
import type {EnrollmentMethod} from './family-store.js';
import {generateAccessKey,normalizeAccessUsername} from './modules/auth/access-key-repository.js';
type FamilyApproval={managerId:string;method:EnrollmentMethod};
const completing=new Set<string>();

type Pair={
 id:string;secret:string;created:number;expires:number;approvedAt?:number;
 owner?:Identity;family?:FamilyApproval;draft?:{username:string;digest:Buffer};previousAccount?:string;state:'pending'|'approved'|'registering'|'completed';
};
const requests=new Map<string,Pair>();
const QR_TTL=120_000;
const ENROLL_TTL=300_000;
const MAX_PENDING=100;
const now=()=>Date.now();
function sweep(){
 const time=now();
 for(const [id,p] of requests){
  if((p.approvedAt?time>p.approvedAt+ENROLL_TTL:time>p.expires)||p.state==='completed')requests.delete(id);
 }
}
function find(id:string,secret:string):Pair{
 sweep();
 const pair=requests.get(id);
 if(!pair||!/^[A-Za-z0-9_-]{43}$/.test(secret)||secret.length!==pair.secret.length||!timingSafeEqual(Buffer.from(secret),Buffer.from(pair.secret)))throw Error('Pairing request expired or invalid');
 return pair;
}
export function startDeviceLink(previousAccount?:string){
 sweep();
 if(requests.size>=MAX_PENDING)throw Error('Too many device requests. Try again shortly.');
 const id=randomBytes(24).toString('base64url'),secret=randomBytes(32).toString('base64url');
 const pair:Pair={id,secret,created:now(),expires:now()+QR_TTL,previousAccount,state:'pending'};
 requests.set(id,pair);
 return {id,secret,expiresAt:pair.expires};
}
export function requestForQr(id:string){
 sweep();const pair=requests.get(id);
 return pair&&pair.state==='pending'&&pair.expires>now()?{id,expiresAt:pair.expires}:null;
}
export function approveDeviceLink(id:string,owner:Identity,family?:FamilyApproval){
 sweep();const pair=requests.get(id);
 if(!pair||pair.state!=='pending'||pair.expires<=now())throw Error('QR code expired. Start a new request on the new device.');
 if(!/^u_[a-f0-9]{40}$/.test(owner.id))throw Error('Invalid account');
 if(pair.previousAccount===owner.id)throw Error('This device is already signed in to your account.');
 pair.owner={id:owner.id,name:owner.name,provider:'passkey',profileScope:owner.profileScope};
 pair.family=family;pair.approvedAt=now();pair.state='approved';
 return {expiresAt:pair.approvedAt+ENROLL_TTL};
}
export function deviceLinkStatus(id:string,secret:string){
 const p=find(id,secret);
 return {status:p.state,expiresAt:p.approvedAt?p.approvedAt+ENROLL_TTL:p.expires,existingAccount:!!p.previousAccount&&p.previousAccount!==p.owner?.id,...(p.family?{enrollmentMethod:p.family.method}:{})};
}
export function linkRegistrationOwner(id:string,secret:string,starting:boolean):Identity{
 const p=find(id,secret);
 if(!p.owner||!p.approvedAt||p.approvedAt+ENROLL_TTL<=now())throw Error('Device pairing is not approved or has expired');
 if(p.family?.method==='access-key')throw Error('This invitation requires an access key');
 if(starting){
  if(p.state!=='approved'&&p.state!=='registering')throw Error('Device pairing is no longer available');
  p.state='registering';
 }else if(p.state!=='registering')throw Error('Device pairing is not awaiting passkey verification');
 return p.owner;
}
/** Sign in with an existing synced key whether the new-device flow has attempted
 * registration or not. Both paths require the approved owner and private proof. */
export function linkExistingCredentialOwner(id:string,secret:string):Identity{
 const p=find(id,secret);
 if(!p.owner||!p.approvedAt||p.approvedAt+ENROLL_TTL<=now())throw Error('Device pairing is not approved or has expired');
 if(p.family?.method==='access-key')throw Error('This invitation requires an access key');
 if(p.state!=='approved'&&p.state!=='registering')throw Error('Device pairing is no longer available');
 p.state='registering';
 return p.owner;
}
export function finishDeviceLink(id:string,secret:string){
 const p=find(id,secret);
 if(p.state!=='registering')throw Error('Device pairing is not awaiting verification');
 p.state='completed';requests.delete(id);
}
export function resetDeviceLink(id:string,secret:string){
 const p=find(id,secret);if(p.state==='registering')p.state='approved';
}

/** Re-authorize the original manager and pending target at completion, not just QR approval. */
export function familyDeviceGrant(id:string,secret:string){
 const p=find(id,secret);
 return p.family&&p.owner?{...p.family,principalId:p.owner.id}:null;
}
/** Serialize completion across different approved QRs for the same pending principal. */
export function lockFamilyCompletion(principalId:string){
 if(completing.has(principalId))throw Error('Family enrollment already in progress');
 completing.add(principalId);
 return ()=>{completing.delete(principalId)};
}
/** Called while the pending principal's completion lock is held. */
export function invalidateFamilyDeviceLinks(principalId:string){
 for(const [id,p] of requests)if(p.family&&p.owner?.id===principalId)requests.delete(id);
}
function accessKeyPair(id:string,secret:string){
 const p=find(id,secret);
 if(!p.owner||p.family?.method!=='access-key'||p.state!=='approved')throw Error('Access key invitation required');
 return p;
}
export function prepareFamilyAccessKey(id:string,secret:string,value:unknown){
 const p=accessKeyPair(id,secret),username=normalizeAccessUsername(value);
 if(!username)throw Error('Invalid username');
 const generated=generateAccessKey();
 p.draft={username,digest:generated.digest};
 return {username,key:generated.key};
}
export function finishFamilyAccessKey<T>(id:string,secret:string,value:unknown,key:unknown,complete:(principalId:string,username:string,digest:Buffer)=>T,resumeVerified=false):T{
 const p=accessKeyPair(id,secret),draft=p.draft;
 const username=normalizeAccessUsername(value);
 if(!username||typeof key!=='string'||key.length!==46)throw Error('Invalid or expired registration');
 const digest=createHash('sha256').update(key).digest();
 if(!resumeVerified&&(!draft||username!==draft.username||!timingSafeEqual(digest,draft.digest)))throw Error('Invalid or expired registration');
 const release=lockFamilyCompletion(p.owner!.id);
 try{
  const result=complete(p.owner!.id,username,digest);
  p.state='completed';requests.delete(id);
  return result;
 }finally{release()}
}
