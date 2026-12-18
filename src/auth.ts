import {DEMO,demoActive,demoExpiry} from './demo.js';
import {createHmac, randomBytes, timingSafeEqual, createHash} from 'node:crypto';
import type {IncomingMessage, ServerResponse} from 'node:http';
import {OAuth2Client} from 'google-auth-library';
import {newSession,activeSession,legacySession,revokeCurrentSession,newAccessSession,resolveAccessSession,ACCESS_SESSION_MS} from './device-sessions.js';

export type Identity = {id:string; name:string; provider:'google'|'facebook'|'passkey'|'access-key'|'local'|'anonymous'; credentialId?:string;sessionId?:string;profileScope?:string[]};
// Stable local account ID, intentionally independent of branding.
export const LOCAL_USER_ID='u_f4bb63e920a0a13eba3f37c5fb4c57ceef2eb6bfac';
export function guestMode(){return !publicUrl&&!secret&&!Object.values(providers).some(x=>x.clientId&&x.secret)}
export function localIdentity():Identity{return {id:LOCAL_USER_ID,name:'Local user',provider:'local'}}
const publicUrl=(process.env.PUBLIC_URL||'').replace(/\/$/,'');
const secret=process.env.SESSION_SECRET||'';
const secure=publicUrl.startsWith('https://');
const cookieName=secure?'__Host-vw_session':'vw_session';
const stateName=secure?'__Host-vw_oauth':'vw_oauth';
const providers={google:{clientId:process.env.GOOGLE_CLIENT_ID||'',secret:process.env.GOOGLE_CLIENT_SECRET||''},facebook:{clientId:process.env.FACEBOOK_APP_ID||'',secret:process.env.FACEBOOK_APP_SECRET||''}};
export function ensureAuthConfig() {
 if(guestMode()){if(DEMO)throw Error('Demo requires PUBLIC_URL and SESSION_SECRET');return;}
 if(!publicUrl || !/^https?:\/\//.test(publicUrl))throw Error('Set PUBLIC_URL, e.g. https://watch.example.com');
 if(!secure && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(publicUrl))throw Error('PUBLIC_URL must use HTTPS outside localhost');
 if(secret.length<32)throw Error('Set SESSION_SECRET to a random secret of at least 32 characters');
 // Passkey-only auth is supported when PUBLIC_URL and SESSION_SECRET are configured.
}
function sign(raw:string){return createHmac('sha256',secret).update(raw).digest('base64url')}
function encode(value:object){const raw=Buffer.from(JSON.stringify(value)).toString('base64url');return `${raw}.${sign(raw)}`}
function decode<T>(token?:string):T|null{if(!token)return null;const pos=token.lastIndexOf('.');if(pos<1)return null;const raw=token.slice(0,pos);const mac=Buffer.from(token.slice(pos+1));const expected=Buffer.from(sign(raw));if(mac.length!==expected.length||!timingSafeEqual(mac,expected))return null;try{return JSON.parse(Buffer.from(raw,'base64url').toString('utf8')) as T}catch{return null}}
function cookies(req:IncomingMessage):Record<string,string>{return Object.fromEntries((req.headers.cookie||'').split(';').map(x=>x.trim()).filter(x=>x.includes('=')).map(x=>{const i=x.indexOf('=');return [x.slice(0,i),x.slice(i+1)]}))}
function setCookie(res:ServerResponse,name:string,value:string,maxAge:number){const parts=[`${name}=${value}`,'Path=/','HttpOnly','SameSite=Lax',`Max-Age=${maxAge}`];if(secure)parts.push('Secure');res.appendHeader('Set-Cookie',parts.join('; '));}
function expire(res:ServerResponse,name:string){const parts=[`${name}=`,'Path=/','HttpOnly','SameSite=Lax','Max-Age=0'];if(secure)parts.push('Secure');res.appendHeader('Set-Cookie',parts.join('; '));}
const accessRequests=new WeakMap<IncomingMessage,Identity>();
export function session(req:IncomingMessage,res?:ServerResponse):Identity|null{
 const token=cookies(req)[cookieName];
 if(token?.startsWith('os_s_')){
  const cached=accessRequests.get(req);
  if(cached)return cached;
  const result=resolveAccessSession(token,!!res);
  if(!result||!demoActive(result.record.userId))return null;
  const record=result.record;
  const identity:Identity={id:record.userId,name:record.accountName!,provider:'access-key',sessionId:record.id};
  if(result.replacement&&res)setCookie(res,cookieName,result.replacement,Math.max(1,Math.floor((record.expiresAt-Date.now())/1000)));
  if(res)accessRequests.set(req,identity);
  return identity;
 }
 const decoded=decode<Identity&{exp:number;sid?:string}>(token);
 if(!decoded||decoded.exp<Date.now()||!['google','facebook','passkey',...(DEMO?['anonymous']:[])].includes(decoded.provider)||!/^u_[a-f0-9]{40}$/.test(decoded.id))return null;
 if(!demoActive(decoded.id))return null;
 const record=decoded.sid?activeSession(decoded.id,decoded.sid):token&&res?legacySession(decoded.id,token,decoded.provider,req,decoded.exp,decoded.credentialId):null;
 if(!record)return null; // A revoked session must never be recreated.
 if(!decoded.sid&&res)setCookie(res,cookieName,encode({...decoded,sid:record.id}),Math.max(1,Math.floor((decoded.exp-Date.now())/1000)));
 return {id:decoded.id,name:decoded.name,provider:decoded.provider,
  ...(decoded.provider==='passkey'&&typeof decoded.credentialId==='string'?{credentialId:decoded.credentialId}:{}),
  sessionId:record.id,...(Array.isArray(decoded.profileScope)?{profileScope:decoded.profileScope}: {})};
}
export function logout(res:ServerResponse,req?:IncomingMessage){
 if(req){
  const token=cookies(req)[cookieName];
  if(token?.startsWith('os_s_')){
   const identity=accessRequests.get(req)||session(req);
   if(identity)revokeCurrentSession(identity.id,identity.sessionId);
  }else{
   const decoded=decode<Identity&{sid?:string}>(token);
   if(decoded?.id&&decoded.sid)revokeCurrentSession(decoded.id,decoded.sid);
  }
 }
 expire(res,cookieName);
}
/** An already-verified WebAuthn credential signs in to its original account. */
export function passkeySignIn(res:ServerResponse,identity:Identity,req:IncomingMessage){
 if((identity.provider!=='passkey'&&!(DEMO&&identity.provider==='anonymous'))||!/^u_[a-f0-9]{40}$/.test(identity.id))throw Error('Invalid passkey identity');
 const exp=DEMO?demoExpiry(identity.id):Date.now()+30*86400_000;
 if(exp<=Date.now())throw Error('Demo account expired');
 const record=newSession(identity.id,identity.provider,req,exp,identity.credentialId);
 setCookie(res,cookieName,encode({...identity,sid:record.id,exp}),Math.max(1,Math.floor((exp-Date.now())/1000)));
}
/** An already-verified access key signs into the same unrestricted principal. */
export function accessKeySignIn(res:ServerResponse,id:string,username:string,req:IncomingMessage){
 if(DEMO||guestMode()||!/^u_[a-f0-9]{40}$/.test(id))throw Error('Access key sign-in unavailable');
 const {token}=newAccessSession(id,username,req);
 setCookie(res,cookieName,token,ACCESS_SESSION_MS/1000);
}
export function oauthStart(provider:'google'|'facebook',res:ServerResponse):string{
 const p=providers[provider];if(!p.clientId||!p.secret)throw Error(`${provider} login is not configured`);
 const state=randomBytes(24).toString('base64url');
 setCookie(res,stateName,encode({state,provider,exp:Date.now()+10*60_000}),600);
 const redirect=`${publicUrl}/auth/${provider}/callback`;
 const base=provider==='google'?'https://accounts.google.com/o/oauth2/v2/auth':'https://www.facebook.com/v22.0/dialog/oauth';
 const url=new URL(base);url.searchParams.set('client_id',p.clientId);url.searchParams.set('redirect_uri',redirect);url.searchParams.set('response_type','code');url.searchParams.set('state',state);
 url.searchParams.set('scope',provider==='google'?'openid email profile':'public_profile,email');
 if(provider==='google')url.searchParams.set('prompt','select_account');
 return url.href;
}
async function postForm(url:string,data:Record<string,string>):Promise<any>{const res=await fetch(url,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(data),signal:AbortSignal.timeout(15000)});const body=await res.json() as any;if(!res.ok)throw Error('OAuth token exchange failed');return body}
async function getJson(url:string):Promise<any>{const response=await fetch(url,{signal:AbortSignal.timeout(15000)});if(!response.ok)throw Error('Identity validation failed');return response.json()}
export async function oauthFinish(provider:'google'|'facebook',req:IncomingMessage,res:ServerResponse,url:URL,existingAccountOnly?:(id:string)=>Promise<boolean>):Promise<Identity>{
 const pending=decode<{state:string;provider:string;exp:number}>(cookies(req)[stateName]);expire(res,stateName);
 const state=url.searchParams.get('state'),code=url.searchParams.get('code');
 if(!pending||pending.provider!==provider||pending.exp<Date.now()||!state||!code||state!==pending.state)throw Error('Invalid OAuth state or authorization code');
 const p=providers[provider];const redirect=`${publicUrl}/auth/${provider}/callback`;
 let subject:string;let name:string;
 if(provider==='google'){
  const tokens=await postForm('https://oauth2.googleapis.com/token',{client_id:p.clientId,client_secret:p.secret,code,redirect_uri:redirect,grant_type:'authorization_code'});
  if(!tokens.id_token)throw Error('Google ID token missing');
  const ticket=await new OAuth2Client(p.clientId).verifyIdToken({idToken:tokens.id_token,audience:p.clientId});const payload=ticket.getPayload();
  if(!payload?.sub||!['accounts.google.com','https://accounts.google.com'].includes(payload.iss))throw Error('Invalid Google identity');
  subject=payload.sub;name=payload.name||'Google user';
 }else{
  const query=new URLSearchParams({client_id:p.clientId,client_secret:p.secret,redirect_uri:redirect,code});
  const token=await getJson(`https://graph.facebook.com/v22.0/oauth/access_token?${query}`);
  if(!token.access_token)throw Error('Facebook access token missing');
  const proof=createHmac('sha256',p.secret).update(token.access_token).digest('hex');
  const debug=await getJson(`https://graph.facebook.com/debug_token?${new URLSearchParams({input_token:token.access_token,access_token:`${p.clientId}|${p.secret}`})}`);
  if(!debug.data?.is_valid||String(debug.data.app_id)!==p.clientId)throw Error('Facebook token not valid for this application');
  const profile=await getJson(`https://graph.facebook.com/me?${new URLSearchParams({fields:'id,name',access_token:token.access_token,appsecret_proof:proof})}`);
  if(!profile.id||String(debug.data.user_id)!==String(profile.id))throw Error('Facebook identity mismatch');
  subject=String(profile.id);name=profile.name||'Facebook user';
 }
 const id='u_'+createHash('sha256').update(`${provider}:${subject}`).digest('hex').slice(0,40);
 const identity:Identity={id,name:String(name).slice(0,100),provider};
 if(existingAccountOnly&&!await existingAccountOnly(id))throw Error('Legacy account not found. Create a new account with a passkey.');
 const exp=Date.now()+30*86400_000;
 const record=newSession(identity.id,provider,req,exp);
 setCookie(res,cookieName,encode({...identity,sid:record.id,exp}),30*86400);
 return identity;
}
export function configuredProviders(){return Object.fromEntries(Object.entries(providers).map(([k,p])=>[k,!!p.clientId&&!!p.secret]))}
export function correctOrigin(req:IncomingMessage):boolean{const origin=req.headers.origin;const allowed=guestMode()?`http://${req.headers.host}`:publicUrl;if(origin&&origin!==allowed)return false;const fetchSite=req.headers['sec-fetch-site'];if(fetchSite==='cross-site')return false;return true}
