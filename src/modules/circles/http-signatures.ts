import {randomUUID,sign,verify,createPublicKey} from 'node:crypto';
import {database,transaction,storageReady} from '../../sqlite-store.js';
import {canonicalMember,uuidPattern} from './repository.js';
import {keyFingerprint,type ProfileKey} from '../../profile-federation.js';

// Application profile of RFC 9421: one signature, fixed ordered component set,
// HTTPS GET only, canonical structured-field serialization.
const components='("@method" "@target-uri" "x-ownsfera-actor")';
const paramsPattern=/^\("@method" "@target-uri" "x-ownsfera-actor"\);created=(\d{1,12});expires=(\d{1,12});nonce="([a-f0-9-]{36})";keyid="([a-f0-9]{64})";alg="ed25519"$/;
const signatureBase=(target:string,actor:string,params:string)=>'"@method": GET\n"@target-uri": '+target+'\n"x-ownsfera-actor": '+actor+'\n"@signature-params": '+params;
function targetValid(target:string){const url=new URL(target);if(url.protocol!=='https:'||url.href!==target||url.username||url.password||url.hash||url.search||url.port)throw Error('Invalid HTTPS target')}
export function signPrivateGet(target:string,actor:string,key:ProfileKey,now=Math.floor(Date.now()/1000),nonce=randomUUID()){
 targetValid(target);canonicalMember(actor);
 if(!uuidPattern.test(nonce))throw Error('Invalid nonce');
 const params=components+';created='+now+';expires='+(now+60)+';nonce="'+nonce+'";keyid="'+key.keyId+'";alg="ed25519"';
 return {'x-ownsfera-actor':actor,'signature-input':'ownsfera='+params,signature:'ownsfera=:'+sign(null,Buffer.from(signatureBase(target,actor,params)),key.privateKey).toString('base64')+':'};
}
type Headers=Record<string,string|string[]|undefined>;
export function parsePrivateGet(target:string,headers:Headers,now=Math.floor(Date.now()/1000)){
 targetValid(target);
 const actor=canonicalMember(headers['x-ownsfera-actor']);
 const input=headers['signature-input'],header=headers.signature;
 if(typeof input!=='string'||!input.startsWith('ownsfera=')||typeof header!=='string')throw Error('Signature required');
 const params=input.slice(9),match=paramsPattern.exec(params),signature=/^ownsfera=:([A-Za-z0-9+/]{86}==):$/.exec(header);
 if(!match||!signature||!uuidPattern.test(match[3]))throw Error('Invalid signature fields');
 const created=Number(match[1]),expires=Number(match[2]);
 if(created>now+5||created<now-60||expires<=now||expires<=created||expires-created>60)throw Error('Expired signature');
 const bytes=Buffer.from(signature[1],'base64');
 if(bytes.toString('base64')!==signature[1])throw Error('Invalid signature encoding');
 return {actor,keyId:match[4],nonce:match[3],expires,bytes,base:signatureBase(target,actor,params)};
}
export function verifyPrivateGet(parsed:ReturnType<typeof parsePrivateGet>,publicKey:string,now=Math.floor(Date.now()/1000)){
 if(!storageReady()||parsed.expires<=now||createPublicKey(publicKey).asymmetricKeyType!=='ed25519'||keyFingerprint(publicKey)!==parsed.keyId||!verify(null,Buffer.from(parsed.base),publicKey,parsed.bytes))throw Error('Invalid signature');
 transaction(()=>{
  const db=database();
  db.prepare('DELETE FROM private_request_nonces WHERE expires<=?').run(now);
  if(!db.prepare('INSERT OR IGNORE INTO private_request_nonces VALUES(?,?,?)').run(parsed.actor,parsed.nonce,parsed.expires).changes)throw Error('Replayed signature');
 });
 return parsed.actor;
}
