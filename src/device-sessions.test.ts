import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import type {IncomingMessage,ServerResponse} from 'node:http';

const dir=mkdtempSync(join(tmpdir(),'ownsfera-sessions-test-'));
process.env.VINTED_WATCH_DATA_DIR=dir;
process.env.PUBLIC_URL='http://localhost:3000';
process.env.SESSION_SECRET='test-session-secret-please-never-use-for-production-1234567';
const sessions=await import('./device-sessions.js');
const auth=await import('./auth.js');
const uid='u_'+ 'a'.repeat(40);
const incoming=(cookie='',ua='Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/131.0')=>({
 headers:{cookie,'user-agent':ua}
}) as unknown as IncomingMessage;
const response=()=>{
 const cookies:string[]=[];
 return {
  cookies,
  appendHeader(_header:string,value:string){cookies.push(value)}
 } as unknown as ServerResponse&{cookies:string[]};
};

test('a single synced credential can create multiple distinct revocable browser sessions',()=>{
 const first=response(),second=response();
 auth.passkeySignIn(first,{id:uid,name:'Main',provider:'passkey',credentialId:'credential-A'},incoming('','Android Chrome'));
 auth.passkeySignIn(second,{id:uid,name:'Main',provider:'passkey',credentialId:'credential-A'},incoming('','Windows Chrome'));
 const cookie1=first.cookies[0].split(';')[0],cookie2=second.cookies[0].split(';')[0];
 const signed1=auth.session(incoming(cookie1)),signed2=auth.session(incoming(cookie2));
 assert.ok(signed1?.sessionId);assert.ok(signed2?.sessionId);
 assert.notEqual(signed1.sessionId,signed2.sessionId);
 let list=sessions.listSessions(uid,signed1.sessionId);
 assert.equal(list.length,2);
 assert.equal(list.filter(x=>x.current).length,1);
 assert.ok(list.every(x=>x.usesPasskey));
 assert.equal(list.find(x=>x.id===signed2.sessionId)?.name,'Windows · Browser');
 assert.throws(()=>sessions.revokeSession(uid,signed1.sessionId!,signed1.sessionId),/cannot revoke/);
 sessions.renameSession(uid,signed2.sessionId!,'My laptop');
 assert.equal(sessions.listSessions(uid).find(x=>x.id===signed2.sessionId)?.name,'My laptop');
 sessions.revokeSession(uid,signed2.sessionId!,signed1.sessionId);
 assert.equal(auth.session(incoming(cookie2)),null);
 assert.ok(auth.session(incoming(cookie1)));
 assert.equal(sessions.listSessions(uid).length,1);
});

test('legacy cookies are upgraded at most once and cannot recreate a revoked session',()=>{
 const tokenResponse=response();
 auth.passkeySignIn(tokenResponse,{id:uid,name:'Main',provider:'passkey',credentialId:'credential-X'},incoming());
 const fullCookie=tokenResponse.cookies[0].split(';')[0];
 const [key,token]=fullCookie.split('=');
 const payload=JSON.parse(Buffer.from(token.split('.')[0],'base64url').toString('utf8'));
 assert.ok(payload.sid);
 // Test legacy upgrade directly through the ledger by its original signed token.
 const old='signed-legacy-cookie-token-123';
 const initial=sessions.legacySession(uid,old,'passkey',incoming(),Date.now()+60_000,'credential-X');
 assert.ok(initial);
 assert.equal(sessions.legacySession(uid,old,'passkey',incoming(),Date.now()+60_000)?.id,initial.id);
 sessions.revokeSession(uid,initial!.id);
 assert.equal(sessions.legacySession(uid,old,'passkey',incoming(),Date.now()+60_000),null);
 assert.equal(key,'vw_session');
});
test.after(()=>{rmSync(dir,{recursive:true,force:true})});
