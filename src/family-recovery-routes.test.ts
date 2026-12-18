import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import type {IncomingMessage,ServerResponse} from 'node:http';
const dir=mkdtempSync(join(tmpdir(),'ownsfera-family-recovery-'));
process.env.WATCH_DATA_DIR=dir;
process.env.PUBLIC_URL='https://example.test';
process.env.SESSION_SECRET='test-session-secret-please-never-use-in-production';
const storage=await import('./sqlite-store.js');
const sessions=await import('./device-sessions.js');
const auth=await import('./auth.js');
const {handleFamilyRecoveryRoutes}=await import('./server/family-recovery-routes.js');
const uid='u_'+'a'.repeat(40),other='u_'+'b'.repeat(40);
const context={guest:false,demo:false,enabled:true};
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
 const handled=await handleFamilyRecoveryRoutes(req,res,new URL('/api/family-recovery/'+action,origin),{...context,...extra,principal});
 assert.ok(handled);return res;
}
type authType=import('./auth.js').Identity;
await storage.openStorage(dir);sessions.initializeSessionStorage();

const families=await import('./family-store.js');
const {createAccessKeyRepository}=await import('./modules/auth/access-key-repository.js');
const {familyRecoveryPage}=await import('./server/family-recovery-page.js');
const {Script}=await import('node:vm');
test('family recovery HTTP authorization and one-use browser delivery',async(t)=>{
 families.claimFirstAccount(uid);families.makeFamily(uid,'Example');
 const member=families.inviteMember(uid,'Alice','adult','1990-01-01');families.finishFamilyPairing(member);
 const keys=createAccessKeyRepository(storage.database()),original=keys.enroll(member,'alice');assert.ok(original);
 const managerRes=response(),memberRes=response();
 auth.passkeySignIn(managerRes,{id:uid,name:'Manager',provider:'passkey',credentialId:'manager'},request('GET'));
 auth.passkeySignIn(memberRes,{id:member,name:'Alice',provider:'passkey',credentialId:'member'},request('GET'));
 const managerCookie=managerRes.cookies[0].split(';')[0],memberCookie=memberRes.cookies[0].split(';')[0];
 const manager=auth.session(request('GET',managerCookie)),user=auth.session(request('GET',memberCookie));assert.ok(manager?.sessionId);assert.ok(user?.sessionId);
 assert.equal((await call('request','POST',{},'',{enabled:false})).status,404);
 assert.equal((await call('request','POST',{},'',{demo:true})).status,404);
 assert.equal((await call('settings','GET')).status,403);
 assert.equal((await call('settings','GET',{},memberCookie,{},true,{...user,profileScope:[member]})).status,403);
 assert.deepEqual((await call('settings','GET',{},memberCookie)).payload,{enabled:false,canEnable:true,canApprove:false});
 assert.deepEqual((await call('settings','GET',{},managerCookie)).payload,{enabled:false,canEnable:false,canApprove:true});
 sessions.confirmSensitiveAction(uid,manager.sessionId);
 assert.equal((await call('settings','POST',{enabled:true},managerCookie)).status,403);
 assert.equal((await call('settings','POST',{enabled:true},memberCookie)).status,403);
 sessions.confirmSensitiveAction(member,user.sessionId);
 assert.equal((await call('settings','POST',{enabled:'true'},memberCookie)).status,400);
 sessions.confirmSensitiveAction(member,user.sessionId);
 assert.equal((await call('settings','POST',{enabled:true},memberCookie)).status,200);
 assert.equal((await call('request','POST',{},'',{},false)).status,403);
 assert.equal((await call('request','PUT')).status,405);
 assert.equal((await call('unknown')).status,404);
 const pending=await call('request','POST',{username:'alice'});
 assert.equal(pending.status,201);assert.match(pending.payload.code,/^\d{8}$/);assert.equal(pending.payload.token,undefined);
 assert.ok(pending.cookies.every(c=>c.includes('HttpOnly')&&c.includes('SameSite=Strict')&&c.includes('Secure')));
 const browser=pending.cookies.map(h=>h.split(';')[0]).join('; ');
 assert.equal((await call('status','GET',{},browser)).payload.status,'waiting');
 assert.equal((await call('approve','POST',{username:'alice',code:pending.payload.code},managerCookie)).status,403);
 sessions.confirmSensitiveAction(member,user.sessionId);
 assert.equal((await call('approve','POST',{username:'alice',code:pending.payload.code},memberCookie)).status,403);
 const warnings=t.mock.method(console,'warn',()=>{});
 sessions.confirmSensitiveAction(uid,manager.sessionId);
 const bad=String((Number(pending.payload.code)+1)%100_000_000).padStart(8,'0');
 const rejected=await call('approve','POST',{username:'alice',code:bad},managerCookie);
 assert.equal(rejected.status,403);
 assert.deepEqual(rejected.payload,{error:'Invalid or expired recovery code'});
 assert.deepEqual(warnings.mock.calls.map(c=>c.arguments),[['[family-recovery] approval rejected:','no_matching_request']]);
 warnings.mock.restore();
 sessions.confirmSensitiveAction(uid,manager.sessionId);
 assert.equal((await call('approve','POST',{username:'alice',code:pending.payload.code},managerCookie)).status,200);
 assert.equal((await call('redeem','POST')).status,403);
 assert.equal((await call('status','GET',{},browser)).payload.status,'approved');
 const result=await call('redeem','POST',{},browser);
 assert.equal(result.status,200);assert.equal(result.headers['Cache-Control'],'no-store');
 assert.equal(keys.authenticate('alice',original.key),null);assert.ok(keys.authenticate('alice',result.payload.key));
 assert.equal(auth.session(request('GET',memberCookie)),null);
 assert.ok(auth.session(request('GET',managerCookie)));
 assert.equal((await call('redeem','POST',{},browser)).status,403);
 assert.equal((await call('cancel','POST',{},browser)).status,200);
});
test('recovery page scripts parse and key is not stored by the page',()=>{
 const page=familyRecoveryPage();assert.ok(page.includes('No notification will be sent'));
 for(const match of page.matchAll(/<script>([\s\S]*?)<\/script>/g))new Script(match[1]);
 assert.doesNotMatch(page.replace(/<script id="auth-theme">[\s\S]*?<\/script>/,''),/localStorage|sessionStorage/);
 assert.doesNotMatch(page,/manager-panel|approve-form|id="optin"/);
});
test.after(()=>{storage.closeStorage();rmSync(dir,{recursive:true,force:true})});
