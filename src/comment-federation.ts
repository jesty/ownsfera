import {DEMO,requireDemoActive} from './demo.js';
import {WorkGate,ByteLru} from './performance.js';
import {RateLimiter} from './security.js';
const federationGate=new WorkGate(4,24);
const issuerLimits=new RateLimiter(2000);
const remoteKeys=new ByteLru<{publicKey:string;profileKeys:boolean}>(256000,256,300000);
import {ensureProfileKey,readProfileKey,certifyProfileKey,profileId,verifyProfileCertificate,signValue,verifyValue} from './profile-federation.js';
import {safeHttp} from './safe-http.js';
import {storageReady,readLedger,writeLedger,transaction,commentPage} from './sqlite-store.js';
import {mkdir,readFile,writeFile,rename} from 'node:fs/promises';
import {createHash,generateKeyPairSync,randomBytes,randomUUID,sign,verify,createPublicKey} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync,renameSync,linkSync,unlinkSync} from 'node:fs';
import {join} from 'node:path';
import {notify,removeNotice} from './interactions.js';
import {ROOT} from './multi-store.js';
export type Author={profile:string;name:string;avatar?:string};
export type Intent={issuer:string;audience:string;post:string;operation:'add'|'delete';author:Author;text:string;comment:string;issued:number;nonce:string;profileKeyId?:string};
export type Envelope={intent:Intent;signature:string;profileSignature?:string};
export const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
export const INSTANCE_DISCOVERY_PATH='/.well-known/ownsfera.json';
export const origin=()=>new URL(process.env.PUBLIC_URL||'http://localhost:3000').origin;
const dir=()=>join(ROOT,'shared');
const path=()=>join(dir(),'comment-federation-key.json');
let cached:{privateKey:string;publicKey:string}|undefined;
export function instanceKeys(){
 if(cached)return cached;
 mkdirSync(dir(),{recursive:true,mode:0o700});
 try{cached=JSON.parse(readFileSync(path(),'utf8'));return cached!}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e}
 const kp=generateKeyPairSync('ed25519');
 const keys={privateKey:kp.privateKey.export({format:'pem',type:'pkcs8'}).toString(),publicKey:kp.publicKey.export({format:'pem',type:'spki'}).toString()};
 const temp=path()+'.'+randomUUID()+'.tmp';try{writeFileSync(temp,JSON.stringify(keys),{mode:0o600,flag:'wx'});try{linkSync(temp,path());cached=keys}catch(e){if((e as NodeJS.ErrnoException).code!=='EEXIST')throw e;cached=JSON.parse(readFileSync(path(),'utf8'))}}finally{try{unlinkSync(temp)}catch{}}
 return cached!;
}
export function blocked(issuer:string){return (process.env.SECONDWATCH_BLOCKED_INSTANCES||'').split(',').some(s=>s.trim().toLowerCase()===issuer.toLowerCase()||s.trim().toLowerCase()===new URL(issuer).hostname.toLowerCase())}
export function canonicalPost(value:string){const u=new URL(value);if(!['http:','https:'].includes(u.protocol)||u.username||u.password||u.search||u.hash||!/^\/social\/u\/[a-f0-9]{40}\/post\/[a-f0-9-]{36}$/.test(u.pathname))throw Error('Invalid publication URL');return u.href}
export function commentEndpoint(post:string){return canonicalPost(post)+'/comments'}
export function authorValid(a:Author,issuer:string){if(!a||typeof a.profile!=='string'||typeof a.name!=='string'||!a.name.trim()||a.name.length>100)return false;try{const u=new URL(a.profile);return u.origin===issuer&&!u.username&&!u.password&&!u.search&&!u.hash&&/^\/social\/u\/[a-f0-9]{40}\/$/.test(u.pathname)}catch{return false}}
export function intentValid(i:Intent,post:string,now=Date.now()){try{return !!i&&i.audience===new URL(post).origin&&i.post===post&&canonicalPost(i.post)===post&&new URL(i.issuer).origin===i.issuer&&authorValid(i.author,i.issuer)&&Number.isSafeInteger(i.issued)&&Math.abs(now-i.issued)<=120000&&/^[a-f0-9-]{36}$/.test(i.nonce)&&(i.operation==='add'?typeof i.text==='string'&&i.text.trim().length>0&&i.text.length<=2000&&i.comment==='':i.operation==='delete'&&i.text===''&&/^[a-f0-9-]{36}$/.test(i.comment))}catch{return false}}
export function signedIntent(intent:Intent,key?:string):Envelope{
 if(key!==undefined)return {intent,signature:signValue(intent,key)};
 if(intent.issuer!==origin())throw Error('Cannot sign for a remote instance');
 if(DEMO)requireDemoActive(profileId(intent.author.profile,intent.issuer));
 const profile=ensureProfileKey(profileId(intent.author.profile,intent.issuer));
 const bound={...intent,profileKeyId:profile.keyId};
 return {intent:bound,signature:signValue(bound,instanceKeys().privateKey),profileSignature:signValue(bound,profile.privateKey)};
}
export function checkSignature(env:Envelope,key:string){try{return typeof env.signature==='string'&&env.signature.length<=128&&createPublicKey(key).asymmetricKeyType==='ed25519'&&verify(null,Buffer.from(JSON.stringify(env.intent)),key,Buffer.from(env.signature,'base64url'))}catch{return false}}
export async function remoteJson(url:string,body?:unknown):Promise<any>{
 const u=new URL(url);if(u.protocol!=='https:'||u.port&&u.port!=='443'||u.username||u.password||u.hash||blocked(u.origin))throw Error('Federation requires public HTTPS');
 const result=await federationGate.run(()=>safeHttp(url,{maxBytes:512000,timeoutMs:10000,redirects:0,body:body===undefined?undefined:JSON.stringify(body),headers:{Accept:'application/json',...(body===undefined?{}:{'Content-Type':'application/json'})}}));
 return JSON.parse(result.body.toString('utf8'));
}
async function issuerIdentity(issuer:string){
 if(issuer===origin())return {publicKey:instanceKeys().publicKey,profileKeys:true};
 const cached=remoteKeys.get(issuer);if(cached)return cached;
 const d=await remoteJson(issuer+INSTANCE_DISCOVERY_PATH);
 if(d?.origin!==issuer||d?.version!==1||typeof d.publicKey!=='string'||d.publicKey.length>512||createPublicKey(d.publicKey).asymmetricKeyType!=='ed25519')throw Error('Invalid instance identity');
 const value={publicKey:d.publicKey,profileKeys:d.profileKeys===true};remoteKeys.set(issuer,value);return value;
}
async function authenticateSignatures(env:Envelope){
 const {issuer,author,profileKeyId}=env.intent;
 if(!issuerLimits.allow(issuer,60,60000))throw Error('Federation rate limit exceeded');
 const identity=await issuerIdentity(issuer);
 if(!checkSignature(env,identity.publicKey))throw Error('Invalid instance signature');
 if(profileKeyId===undefined&&env.profileSignature===undefined&&!identity.profileKeys)return;
 if(typeof profileKeyId!=='string'||!/^[a-f0-9]{64}$/.test(profileKeyId)||typeof env.profileSignature!=='string')throw Error('Profile signature required');
 const certificate=issuer===origin()?(()=>{const key=readProfileKey(profileId(author.profile,issuer));if(!key)throw Error('Profile key not found');return certifyProfileKey(author.profile,issuer,key,instanceKeys().privateKey)})():await remoteJson(author.profile+'federation-key.json');
 const publicKey=verifyProfileCertificate(certificate,issuer,author.profile,profileKeyId,identity.publicKey);
 if(!verifyValue(env.intent,env.profileSignature,publicKey))throw Error('Invalid profile signature');
}
export async function authenticateEnvelope(env:Envelope,post:string){if(!env||!intentValid(env.intent,post)||env.intent.text.startsWith('ownsfera-reaction:')||blocked(env.intent.issuer))throw Error('Invalid signed comment');await authenticateSignatures(env);return env.intent}
export async function authenticateReactionEnvelope(env:Envelope,post:string){if(!env||!intentValid(env.intent,post)||env.intent.operation!=='add'||!env.intent.text.startsWith('ownsfera-reaction:')||blocked(env.intent.issuer))throw Error('Invalid signed reaction');await authenticateSignatures(env);return env.intent}
export function makeIntent(post:string,author:Author,operation:'add'|'delete',text='',comment=''):Intent{return {issuer:origin(),audience:new URL(post).origin,post,author,operation,text,comment,issued:Date.now(),nonce:randomUUID()}}
export type StoredComment={id:string;text:string;createdAt:string;author:Author|null;tokenHash?:string};
type Ledger={comments:StoredComment[];nonces:Record<string,number>};
export function canDelete(c:StoredComment,actor:string|undefined,owner:string,token?:string){return !!(actor&&(actor===owner||actor===c.author?.profile)||token&&c.tokenHash===digest(token))}
const ledgerPath=(post:string)=>join(dir(),'comments',digest(post)+'.json');
async function load(post:string):Promise<Ledger>{if(storageReady())return readLedger<Ledger>(digest(post));try{return JSON.parse(await readFile(ledgerPath(post),'utf8'))}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return {comments:[],nonces:{}};throw e}}
async function save(post:string,data:Ledger){if(storageReady()){transaction(()=>writeLedger(digest(post),data));return}await mkdir(join(dir(),'comments'),{recursive:true,mode:0o700});const p=ledgerPath(post),tmp=p+'.'+randomUUID()+'.tmp';await writeFile(tmp,JSON.stringify(data),{mode:0o600});await rename(tmp,p)}
export async function listComments(post:string){return (await load(post)).comments.map(({tokenHash,...c})=>c)}
const limits=new Map<string,{count:number;until:number}>();
export function rateLimit(key:string,max=12){const now=Date.now();for(const [k,v] of limits)if(v.until<=now)limits.delete(k);const v=limits.get(key)||{count:0,until:now+60000};if(v.count>=max||limits.size>=10000&&!limits.has(key))throw Error('Too many comment requests');v.count++;limits.set(key,v)}
async function changeCommentsInternal(post:string,owner:string,operation:'add'|'delete',text:string,comment:string,author:Author|null,token?:string,intent?:Intent){
 if(DEMO){requireDemoActive('u_'+new URL(owner).pathname.split('/')[3]);if(!author)throw Error('Anonymous public comments unavailable in demo mode');if(new URL(author.profile).origin===origin())requireDemoActive('u_'+new URL(author.profile).pathname.split('/')[3]);else if(!intent||intent.author.profile!==author.profile)throw Error('Signed remote interaction required')}
 const data=await load(post);const now=Date.now();
 for(const [k,v] of Object.entries(data.nonces))if(v<now-240000)delete data.nonces[k];
 if(intent){const k=digest(intent.issuer+':'+intent.nonce);if(data.nonces[k])throw Error('Repeated comment request');data.nonces[k]=now}
 if(operation==='add'){if(typeof text!=='string'||!text.trim()||text.length>2000)throw Error('Invalid comment');if(data.comments.length>=500)throw Error('Comment limit reached');const secret=author?undefined:randomBytes(32).toString('base64url');const c:StoredComment={id:randomUUID(),text:text.trim(),createdAt:new Date().toISOString(),author,...(secret?{tokenHash:digest(secret)}:{})};data.comments.push(c);await save(post,data);notify(post,'comment','comment:'+c.id,author,c.text);return {comments:data.comments.map(({tokenHash,...c})=>c),id:c.id,token:secret}}
 const c=data.comments.find(c=>c.id===comment);if(!c||!canDelete(c,author?.profile,owner,token))throw Error('Comment deletion not authorized');data.comments=data.comments.filter(c=>c.id!==comment);await save(post,data);removeNotice(post,'comment:'+comment);return {comments:data.comments.map(({tokenHash,...c})=>c)}
}

const commentQueues=new Map<string,Promise<unknown>>();
export async function changeComments(...args:Parameters<typeof changeCommentsInternal>){
 const post=args[0],prior=commentQueues.get(post)||Promise.resolve();
 const work=prior.catch(()=>{}).then(()=>changeCommentsInternal(...args));commentQueues.set(post,work);
 try{return await work}finally{if(commentQueues.get(post)===work)commentQueues.delete(post)}
}
