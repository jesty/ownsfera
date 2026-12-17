import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import type {IncomingMessage,ServerResponse} from 'node:http';
const dir=mkdtempSync(join(tmpdir(),'ownsfera-access-routes-'));
process.env.WATCH_DATA_DIR=dir;
process.env.PUBLIC_URL='https://example.test';
process.env.SESSION_SECRET='test-session-secret-please-never-use-in-production';
const storage=await import('./sqlite-store.js');
const sessions=await import('./device-sessions.js');
const auth=await import('./auth.js');
const families=await import('./family-store.js');
process.env.SETUP_TOKEN='test-setup-token-for-first-owner-please-not-production';
const {createAccessKeyRepository}=await import('./modules/auth/access-key-repository.js');
const {handleAccessKeyRoutes}=await import('./server/access-key-routes.js');
const uid='u_'+'a'.repeat(40),other='u_'+'b'.repeat(40);
const context={guest:false,demo:false,enabled:true,bootstrapAvailable:()=>true};
const origin='https://example.test';
function request(method:string,cookie='',data:unknown={},allowed=true){
 return Object.assign(Readable.from([JSON.stringify(data)]),{method,headers:{cookie,...(allowed?{origin}:{origin:'https://other.test'})},socket:{remoteAddress:'127.0.0.1'}}) as unknown as IncomingMessage;
}
function response(){
 const cookies:string[]=[];
 const out={cookies,status:0,payload:{} as any,headers:{} as Record<string,string>,appendHeader(_name:string,value:string){cookies.push(value)},writeHead(status:number,headers:Record<string,string>){out.status=status;out.headers=headers},end(value:string){out.payload=JSON.parse(value)}};
 return out as unknown as ServerResponse&{cookies:string[];status:number;payload:any;headers:Record<string,string>};
}
async function call(action:string,method='POST',data:unknown={},cookie='',extra:Partial<typeof context>={},allowed=true,principalOverride?:authType){
 const req=request(method,cookie,data,allowed),res=response();
 const principal=principalOverride??auth.session(req,res);
 const handled=await handleAccessKeyRoutes(req,res,new URL('/api/access-key/'+action,origin),{...context,...extra,principal});
 assert.ok(handled);return res;
}
type authType=import('./auth.js').Identity;
await storage.openStorage(dir);sessions.initializeSessionStorage();
test('standalone bootstrap requires setup token and saved server-generated key, and is one-time',async()=>{
 const setupToken=process.env.SETUP_TOKEN;
 assert.equal((await call('signup/prepare','POST',{username:'owner',setupToken:'wrong'})).status,403);
 assert.equal((await call('signup/prepare','POST',{username:'owner',setupToken},'',{bootstrapAvailable:()=>false})).status,403);
 const prepared=await call('signup/prepare','POST',{username:'owner',setupToken});assert.equal(prepared.status,201);
 const {username,key,token}=prepared.payload;
 assert.equal((await call('login','POST',{username,key})).status,401);
 assert.equal((await call('signup/finish','POST',{username,key:'wrong',token,setupToken})).status,400);
 const verified=await call('signup/finish','POST',{username,key,token,setupToken});assert.equal(verified.status,201);
 const owner=auth.session(request('GET',verified.cookies[0].split(';')[0]));assert.ok(owner);
 assert.ok(families.familyView(owner.id).instanceAdmin);
 assert.equal((await call('signup/finish','POST',{username,key,token,setupToken})).status,403);
 families.initializeFamilies([uid,other]);
});
test('access key endpoints require unrestricted sessions, fresh proof and origin, reject post-signup enrollment; reset is atomic',async()=>{
 const original=response();
 auth.passkeySignIn(original,{id:uid,name:'Alice',provider:'passkey',credentialId:'credential'},request('GET'));
 const passCookie=original.cookies[0].split(';')[0];
 const principal=auth.session(request('GET',passCookie));assert.ok(principal?.sessionId);
 assert.equal((await call('login','POST',{},'',{enabled:false})).status,404);
 assert.equal((await call('login','POST',{},'',{demo:true})).status,404);
 assert.equal((await call('status','GET')).status,403);
 assert.equal((await call('status','GET',{},passCookie,{},true,{...principal,profileScope:[uid]})).status,403);
 assert.equal((await call('status','GET',{},passCookie)).payload.username,null);
 assert.equal((await call('status','PUT')).status,405);
 assert.equal((await call('login','POST',{},'',{},false)).status,403);
 assert.equal((await call('unknown')).status,404);
 assert.equal((await call('enroll','POST',{username:'Alice'},passCookie)).status,403);
 sessions.confirmSensitiveAction(uid,principal.sessionId);
 assert.equal((await call('enroll','POST',{username:'Alice'},passCookie)).status,403);
 assert.equal((await call('status','GET',{},passCookie)).payload.username,null);
 // Existing dual-credential accounts remain usable after the policy change.
 const enrolled=createAccessKeyRepository(storage.database()).enroll(uid,'alice');assert.ok(enrolled);
 const key=enrolled.key;
 assert.deepEqual((await call('status','GET',{},passCookie)).payload,{username:'alice',method:'passkey'});
 sessions.confirmSensitiveAction(uid,principal.sessionId);
 assert.equal((await call('enroll','POST',{username:'alice'},passCookie)).status,403);
 assert.equal((await call('rotate','POST',{},passCookie)).status,403);
 assert.equal((await call('login','POST',{username:'alice',key:'wrong'})).status,401);
 const log=await call('login','POST',{username:'ALICE',key});assert.equal(log.status,200);
 const cookie=log.cookies[0].split(';')[0];const signed=auth.session(request('GET',cookie));assert.equal(signed?.id,uid);
 const outsider=response();auth.passkeySignIn(outsider,{id:other,name:'Bob',provider:'passkey',credentialId:'bob'},request('GET'));
 const otherCookie=outsider.cookies[0].split(';')[0];
 assert.equal((await call('confirm','POST',{username:'alice',key},otherCookie)).status,401);
 assert.equal((await call('rotate','POST',{},cookie)).status,403);
 assert.equal((await call('confirm','POST',{username:'alice',key},cookie)).status,200);
 const changed=await call('rotate','POST',{},cookie);assert.equal(changed.status,200);assert.notEqual(changed.payload.key,key);
 assert.equal(auth.session(request('GET',passCookie)),null);
 assert.equal(auth.session(request('GET',cookie)),null);
 assert.ok(auth.session(request('GET',otherCookie)));
 assert.equal((await call('login','POST',{username:'alice',key})).status,401);
 const next=await call('login','POST',{username:'alice',key:changed.payload.key});assert.equal(next.status,200);
 const current=next.cookies[0].split(';')[0];assert.equal((await call('confirm','POST',{username:'alice',key:changed.payload.key},current)).status,200);
 assert.equal((await call('logout-all','POST',{},current)).status,200);
 assert.equal(auth.session(request('GET',current)),null);
});
test.after(()=>{storage.closeStorage();rmSync(dir,{recursive:true,force:true})});
