import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import type {IncomingMessage,ServerResponse} from 'node:http';
const dir=mkdtempSync(join(tmpdir(),'ownsfera-telegram-recovery-'));
process.env.WATCH_DATA_DIR=dir;
process.env.PUBLIC_URL='https://example.test';
process.env.SESSION_SECRET='test-session-secret-please-never-use-in-production';
const storage=await import('./sqlite-store.js');
const sessions=await import('./device-sessions.js');
const auth=await import('./auth.js');
const {handleTelegramRecoveryRoutes,telegramConfigured}=await import('./server/telegram-recovery-routes.js');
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
 const handled=await handleTelegramRecoveryRoutes(req,res,new URL('/api/telegram-recovery/'+action,origin),{...context,...extra,principal});
 assert.ok(handled);return res;
}
type authType=import('./auth.js').Identity;
await storage.openStorage(dir);sessions.initializeSessionStorage();

const families=await import('./family-store.js');
const {createAccessKeyRepository}=await import('./modules/auth/access-key-repository.js');
const {telegramRecoveryPage}=await import('./server/telegram-recovery-page.js');
const {Script}=await import('node:vm');
test('Telegram HTTP flow validates configuration, webhook, private chats, fresh proof and redemption',async()=>{
 process.env.ACCESS_KEY_AUTH='1';process.env.TELEGRAM_BOT_TOKEN='123456:placeholder-test-token-123456789';
 process.env.TELEGRAM_BOT_USERNAME='ownsfera_test_bot';process.env.TELEGRAM_WEBHOOK_SECRET='test-only-webhook-secret-123456789';
 assert.equal(telegramConfigured(),true);
 families.claimFirstAccount(uid);const keys=createAccessKeyRepository(storage.database()),original=keys.enroll(uid,'alice');assert.ok(original);
 const old=response();auth.passkeySignIn(old,{id:uid,name:'Alice',provider:'passkey',credentialId:'alice'},request('GET'));
 const cookie=old.cookies[0].split(';')[0],principal=auth.session(request('GET',cookie));assert.ok(principal?.sessionId);
 assert.equal((await call('status','GET',{},'',{enabled:false})).status,404);
 assert.equal((await call('status','GET')).status,403);
 assert.equal((await call('status','GET',{},cookie)).payload.linked,false);
 assert.equal((await call('status','PUT')).status,405);
 assert.equal((await call('start','POST',{},cookie,{},false)).status,403);
 assert.equal((await call('unknown')).status,404);
 assert.equal((await call('start','POST',{},cookie)).status,403);
 sessions.confirmSensitiveAction(uid,principal.sessionId);
 const start=await call('start','POST',{},cookie);assert.equal(start.status,201);
 const token=new URL(start.payload.url).searchParams.get('start');assert.ok(token);
 async function webhook(id:number,text:string,secret=process.env.TELEGRAM_WEBHOOK_SECRET,chatType='private',method='POST'){
  const req=request(method,'',{update_id:id,message:{chat:{type:chatType,id:123},from:{is_bot:false,id:123},text}});
  req.headers['x-telegram-bot-api-secret-token']=secret;const res=response();
  assert.ok(await handleTelegramRecoveryRoutes(req,res,new URL('/api/telegram-recovery/webhook',origin),{...context,principal:null}));return res;
 }
 assert.equal((await webhook(1,'/start '+token,'wrong')).status,403);
 assert.equal((await webhook(1,'/start '+token,undefined,'private','GET')).status,405);
 assert.deepEqual((await webhook(1,'/start '+token,undefined,'group')).payload,{});
 const pair=await webhook(1,'/start '+token);assert.equal(pair.payload.method,'sendMessage');
 const pairCode=pair.payload.text.match(/\b\d{8}\b/)[0];assert.deepEqual((await webhook(1,'/start '+token)).payload,{});
 sessions.confirmSensitiveAction(uid,principal.sessionId);
 assert.equal((await call('confirm','POST',{code:pairCode},cookie)).status,200);
 assert.equal((await call('status','GET',{},cookie)).payload.linked,true);
 assert.equal((await call('redeem','POST',{username:'alice',code:'wrong'})).status,403);
 const grant=await webhook(2,'/recover');const code=grant.payload.text.match(/\b\d{8}\b/)[0];
 const recovered=await call('redeem','POST',{username:'alice',code});
 assert.equal(recovered.status,200);assert.equal(recovered.headers['Cache-Control'],'no-store');assert.ok(keys.authenticate('alice',recovered.payload.key));assert.equal(auth.session(request('GET',cookie)),null);
 assert.equal((await call('redeem','POST',{username:'alice',code})).status,403);
 const newSession=response();auth.passkeySignIn(newSession,{id:uid,name:'Alice',provider:'passkey',credentialId:'alice'},request('GET'));
 const newCookie=newSession.cookies[0].split(';')[0],next=auth.session(request('GET',newCookie));assert.ok(next?.sessionId);
 sessions.confirmSensitiveAction(uid,next.sessionId);assert.equal((await call('unlink','POST',{},newCookie)).status,200);
 delete process.env.TELEGRAM_BOT_TOKEN;assert.equal(telegramConfigured(),false);
 for(const signedIn of [true,false]){
  const page=telegramRecoveryPage(signedIn);for(const match of page.matchAll(/<script>([\s\S]*?)<\/script>/g))new Script(match[1]);
  assert.doesNotMatch(page,/localStorage|sessionStorage/);
 }
});
test.after(()=>{storage.closeStorage();rmSync(dir,{recursive:true,force:true})});
