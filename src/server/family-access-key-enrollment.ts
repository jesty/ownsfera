import type {IncomingMessage,ServerResponse} from 'node:http';
import {correctOrigin,accessKeySignIn} from '../auth.js';
import {familyDeviceGrant,prepareFamilyAccessKey,finishFamilyAccessKey} from '../device-link.js';
import {pairingPrincipal,finishFamilyPairing} from '../family-store.js';
import {listPasskeyPrincipals} from '../passkeys.js';
import {credentials} from './access-key-routes.js';
import {body,json} from './http.js';

/** Mounted behind the existing device-auth rate limiter. Never accepts a
 * client-provided principal ID or exposes a key on the approving device. */
export async function handleFamilyAccessKeyEnrollment(req:IncomingMessage,res:ServerResponse,url:URL,enabled:boolean):Promise<boolean>{
 if(!['/api/devices/link/access-key/prepare','/api/devices/link/access-key/finish'].includes(url.pathname))return false;
 if(req.method!=='POST'){json(res,405,{error:'Method not allowed'});return true}
 if(!enabled||!req.headers.origin||!correctOrigin(req)){json(res,403,{error:'Access key registration unavailable'});return true}
 try{
  const input=await body(req,4096),pairId=String(input.id||''),secret=String(input.secret||'');
  const grant=familyDeviceGrant(pairId,secret);
  if(!grant||grant.method!=='access-key'||pairingPrincipal(grant.managerId,grant.principalId).enrollmentMethod!=='access-key')throw Error('Access key invitation required');
  const keys=credentials();
  if((await listPasskeyPrincipals()).includes(grant.principalId))throw Error('Account already has a passkey');
  // The async inventory read must not allow a competing enrollment to finalize first.
  pairingPrincipal(grant.managerId,grant.principalId);
  familyDeviceGrant(pairId,secret); // Recheck expiry after the asynchronous read.
  if(url.pathname.endsWith('/prepare')){
   const interrupted=keys.find(grant.principalId);
   if(interrupted){json(res,200,{username:interrupted.username,resume:true});return true}
   if(keys.findUsername(input.username))throw Error('Username or account unavailable');
   json(res,201,prepareFamilyAccessKey(pairId,secret,input.username));return true;
  }
  // Commit the SQLite credential before activating the JSON family registry.
  // If activation was interrupted, only the saved key plus a valid approved QR can resume.
  const interrupted=keys.authenticate(input.username,input.key);
  const resume=interrupted?.principalId===grant.principalId;
  const account=finishFamilyAccessKey(pairId,secret,input.username,input.key,(principalId,username,digest)=>{
   const account=resume?interrupted:keys.enrollDigest(principalId,username,digest);
   if(!account)throw Error('Username or account unavailable');
   finishFamilyPairing(principalId);
   return account;
  },resume);
  accessKeySignIn(res,account.principalId,account.username,req);
  json(res,201,{ok:true});return true;
 }catch(error){json(res,400,{error:error instanceof Error?error.message:'Invalid registration'});return true}
}
