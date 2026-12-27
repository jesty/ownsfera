import {authFeatures} from './server/auth-features.js';
import {familyRecoveryPage} from './server/family-recovery-page.js';
import {handleFamilyRecoveryRoutes} from './server/family-recovery-routes.js';
import {accessKeyPage} from './server/access-key-page.js';
import {handleFamilyAccessKeyEnrollment} from './server/family-access-key-enrollment.js';
import {handleAccessKeyRoutes} from './server/access-key-routes.js';
import {handleFamilyRoutes} from './server/family-routes.js';
import {handlePushRoutes} from './server/push-routes.js';
import {handleDeviceRoutes} from './server/device-routes.js';
import {handlePublicRoutes} from './server/public-routes.js';
import {json,body,html,socialHtml,redirect,applySecurityHeaders} from './server/http.js';
import {healthReport} from './server/health.js';
import {initMessaging} from './messaging-store.js';
import {handleMessaging} from './messaging.js';
import {normalizeListenHost,listenOrigin} from './listen-host.js';
import {refreshDemoSystemFeeds} from './social.js';
import {DEMO_MAX_SEARCHES,allowDemoRegistration,requireDemoActive} from './demo.js';
import {purgeDemoSocial} from './social.js';
import {purgeDemoMedia} from './social-media.js';
import {purgeDemoShares} from './share-upload.js';
import {purgeDemoBlacklist} from './family-store.js';
import {purgeDemoTimeline} from './timeline-pages.js';
import {isIP as demoIsIP} from 'node:net';
import {DEMO_SEARCHES,demoSystemSearchUrls} from './demo-presets.js';
import {seedDemoSocial} from './social.js';
import {DEMO,DEMO_TTL,demoActive,demoExpiry,demoRetryAfterSeconds,registerDemo,expiredDemoIds,deleteDemoRecords,finishDemoCleanup} from './demo.js';
import {deleteDemoPasskeys} from './passkeys.js';
import {deleteDemoSessions} from './device-sessions.js';
import {rm as removeDemoFolder} from 'node:fs/promises';
import {enableNewPushSource,pollPush} from './web-push.js';
import {pushSourceFeeds} from './social.js';
import {imageQuality,saveImageQuality} from './image-quality.js';
import {scanTiming,saveScanTiming,scanDomain} from './scan-settings.js';
import {RateLimiter,setupTokenValid,authRequestAllowed} from './security.js';
import {openStorage,hasSocial,socialIds} from './sqlite-store.js';
import {migrateJson} from './migrate-json.js';
import {startPerformanceMonitor} from './performance.js';
import http,{type ServerResponse} from 'node:http';
import {readFile,mkdir,rm,readdir} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import QRCode from 'qrcode';
import open from 'open';
import {loadStaticAssets,handleStaticRoute} from './server/static-routes.js';
import {session,logout,passkeySignIn,ensureAuthConfig,correctOrigin,guestMode,localIdentity,LOCAL_USER_ID,type Identity} from './auth.js';
import {confirmSensitiveAction,consumeSensitiveAction,initializeSessionStorage} from './device-sessions.js';
import {listPasskeyPrincipals,registrationOptions,verifyRegistration,standaloneRegistrationOptions,finishStandaloneRegistration,authenticationOptions,verifyAuthentication} from './passkeys.js';
import {startDeviceLink,deviceLinkStatus,approveDeviceLink,linkRegistrationOwner,linkExistingCredentialOwner,finishDeviceLink,resetDeviceLink,familyDeviceGrant,lockFamilyCompletion} from './device-link.js';
import type {RegistrationResponseJSON,AuthenticationResponseJSON} from '@simplewebauthn/server';
import {loadShared,saveShared,loadUser,saveUser,listUserIds,userFolder,userWatches,entriesFor,SHARED_DIR,ROOT,type Shared,type UserData} from './multi-store.js';
import {enqueueScan,ensureWatch,status as scannerStatus,lastEvent,eventsAfter,readScanCooldown} from './scan-queue.js';
import {needsPriorityScan} from './modules/searches/scan-scheduling.js';
import {auctionFeeds} from './auction-feed.js';
import {normalizeSearchUrl,canonicalSearchUrl,queryLabel} from './urls.js';
import {getSharedVintedSearch,getSharedWebLink,classifyFollowLink,sharedPostText} from './share.js';
import {handleShareTarget} from './server/share-target.js';
import {takeSharedFile} from './share-upload.js';
import {MIN_POLL_MS,MAX_POLL_MS,MIN_BETWEEN_MS,MAX_BETWEEN_MS,type Watch, type Database} from './model.js';
import {IMAGE_DIR,imageCacheStats,cacheImage,cacheScreenshotImage,readCachedImage,cachedImageMime,enforceImageCacheLimit} from './images.js';
import {rssCacheStats,handleSocial,initializeSocialStats} from './social.js';
import {initializeFamilies,signupAllowed,claimFirstAccount,profileAllowed,profileName,familyView,pairingPrincipal,finishFamilyPairing,isPendingPrincipal,allowedProfileScope,defaultProfile,isPrimaryAccount,profileAge,urlBlocked} from './family-store.js';
import {pollRemotePrivate} from './modules/circles/remote-sync.js';
import {circlesEnabled} from './modules/circles/routes.js';
import {uploadMedia,pruneOrphanMedia} from './social-media.js';

const actionLimits=new RateLimiter();
const WEB_DIR=join(dirname(fileURLToPath(import.meta.url)),'..','web');
const ON_RAILWAY=Boolean(process.env.RAILWAY_ENVIRONMENT||process.env.RAILWAY_SERVICE_ID);
const PORT=Number(process.env.PORT||3000);
const HOST=normalizeListenHost(process.env.HOST||(ON_RAILWAY?'0.0.0.0':'127.0.0.1'));
const GUEST=guestMode();
const AUTH_FEATURES=authFeatures(process.env,{guest:GUEST,demo:DEMO});
let signupInProgress=false;
function rejectFullDemo(res:ServerResponse):boolean{
 const seconds=demoRetryAfterSeconds();if(!seconds)return false;
 res.setHeader('Retry-After',String(seconds));
 const minutes=Math.ceil(seconds/60);
 json(res,429,{code:'DEMO_CAPACITY',error:'Demo is full. Try again in about '+minutes+' min.',retryAfterSeconds:seconds,retryAfterMinutes:minutes});return true;
}
const SCAN_PAUSED=process.env.SCAN_PAUSED==='true';
const ENV_POLL_MS=Number(process.env.SCAN_INTERVAL_SECONDS??180)*1000;
const ENV_BETWEEN_MS=Number(process.env.SCAN_DELAY_SECONDS??5)*1000;
const notices=new Map<string,any[]>();
const users=new Map<string,UserData>();
let shared:Shared;let scanning=false,clearing=false,stopped=false,pending=false,nextCheck:string|null=null,message='Ready';
let timer:NodeJS.Timeout|undefined;let persistQueue=Promise.resolve();let pendingUserSave=Promise.resolve();
// Priority is temporary: newly added searches jump ahead exactly once, then return to normal order.
const priorityScans=new Set<string>();
// Live scan progress and measured duration provide a rough ETA for each saved search.
let scanCurrentUrl:string|null=null;
let scanCurrentStartedAt=0;
let scanRegularUrls:string[]=[];
let scanProcessed=new Set<string>();
let averageFetchMs=30_000;
const knownUsers=async()=>{for(const id of await listUserIds())if(demoActive(id)&&!users.has(id))users.set(id,await loadUser(id))};
function saveSharedOrdered(){const snap=structuredClone(shared);persistQueue=persistQueue.catch(()=>{}).then(()=>saveShared(snap));return persistQueue}
async function saveUserOrdered(id:string){const snap=structuredClone(users.get(id)!);pendingUserSave=pendingUserSave.catch(()=>{}).then(()=>{requireDemoActive(id);return saveUser(id,snap)});await pendingUserSave}
async function seedDemoAccount(identity:Identity){
 await seedDemoSocial(identity);
 const user=await loadUser(identity.id);
 if(!user.subscriptions.length){
  user.subscriptions=DEMO_SEARCHES.map(s=>({id:randomUUID(),name:s.name,url:normalizeSearchUrl(s.url)}));
  users.set(identity.id,user);await saveUserOrdered(identity.id);
  for(const s of user.subscriptions){const key=canonicalSearchUrl(s.url);if(!shared.watches.some(w=>w.url===key)){ensureWatch({id:randomUUID(),url:key,name:queryLabel(key),initialized:false,latest:[],seenIds:[]});priorityScans.add(key)}}
  shared=await loadShared();queueNewSearch()
 }
}
function watchedUrls(){const set=new Set<string>();for(const user of users.values())for(const sub of user.subscriptions)set.add(canonicalSearchUrl(sub.url));return set}
function schedule(){/* worker owns scheduling */}
function estimatedFetchMinutes(url:string,retryAt:number):number|null{
 if(SCAN_PAUSED||!nextCheck&&!scanning)return null;
 const key=canonicalSearchUrl(url);
 if(retryAt>Date.now())return Math.ceil((Math.max(retryAt,nextCheck?Date.parse(nextCheck):0)-Date.now())/60000);
 if(scanCurrentUrl===key)return 0;
 return nextCheck?Math.max(0,Math.ceil((Date.parse(nextCheck)-Date.now())/60000)):null;
}
function queueNewSearch(){if(SCAN_PAUSED||stopped)return;for(const url of priorityScans)enqueueScan(url);priorityScans.clear()}
let eventCursor=0;
async function refreshWorker(){
 shared=await loadShared();const state=scannerStatus();const alive=!!state&&Date.now()-state.heartbeat<30000;
 scanning=alive&&state!.scanning;message=alive?state!.message:SCAN_PAUSED?'Scanning paused':'Scraper unavailable; cached results remain available';
 nextCheck=alive?state!.nextCheck:null;scanCurrentUrl=alive?state!.currentUrl:null;
 for(const event of eventsAfter(eventCursor)){for(const [uid,user] of users)for(const sub of user.subscriptions.filter(s=>canonicalSearchUrl(s.url)===event.url)){
 const entries=notices.get(uid)||[];for(const item of event.items)entries.unshift({id:randomUUID(),at:new Date(event.created).toISOString(),watchId:sub.id,watchName:sub.name,item});notices.set(uid,entries.slice(0,50))
 }eventCursor=event.seq}
}
function snapshot(id:string,user:UserData,identity:Identity){const watches=userWatches(user,shared).filter(w=>!urlBlocked(id,w.url));const cooldowns=new Map<string,number>();return {watches:watches.map(({latest,seenIds,...watch})=>{const domain=scanDomain(canonicalSearchUrl(watch.url));if(!cooldowns.has(domain))cooldowns.set(domain,readScanCooldown(domain)?.retryAt||0);const retryAt=cooldowns.get(domain)!;return {...watch,cachedCount:latest.length,retryAt,estimatedNextFetchMinutes:estimatedFetchMinutes(watch.url,retryAt)}}),scanning,status:message,nextCheck,betweenSearchMs:scanTiming().sameDomainSeconds*1000,notices:notices.get(id)||[],dataFile:join(ROOT,'ownsfera.db'),build:'pwa-share-target-v1',user:identity}}
function helpPage(template:string,identity:Identity|null):string{
 const signedIn=Boolean(identity)||GUEST;
 const signin=[
  DEMO?'<p class="muted">Demo account expires after '+Math.round(DEMO_TTL/60000)+' minutes.</p><button class="button" type="button" data-demo-anonymous>Continue anonymously</button>':'',
  (GUEST||signupAllowed())?'<button class="button" type="button" data-passkey-signup>Create account with a passkey</button>':'',
  '<button class="button secondary" type="button" data-passkey-login>Sign in with a passkey</button>',
  (AUTH_FEATURES.accessKey)?'<a class="button secondary" href="/access-key">Sign in with access key</a>':'',
  (AUTH_FEATURES.accessKey&&signupAllowed())?'<a class="button secondary" href="/access-key?mode=signup">Create account with access key</a>':'',
  DEMO?'':'<a class="button secondary" href="/devices/add">Add this device</a>'
 ].filter(Boolean).join('');
 const feedButton='<a class="button" href="/">Open my feed</a>';
 const action=signedIn?feedButton:(signin||'<p class="muted">Sign-in is not configured.</p>');
 const nav=signedIn?'<a href="/" class="button small">My feed</a>':`<a href="#get-started" class="button small">Sign in</a>`;
 return (DEMO?template.replace('</head>','<script>window.__VW_DEMO__=true;</script></head>'):template).replace('<!--NAV_ACTION-->',nav)
  .replace('<!--HERO_ACTIONS-->',action)
  .replace('<!--FOOTER_ACTIONS-->',action);
}
async function importLegacyGuest(){
 if(!GUEST)return;
 const guest=users.get(LOCAL_USER_ID)!;
 if(guest.subscriptions.length)return;
 let legacy:Database;
 try{legacy=JSON.parse(await readFile(join(ROOT,'state.json'),'utf8')) as Database}
 catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return;throw e}
 if(!Array.isArray(legacy.watches)||!legacy.watches.length)return;
 for(const old of legacy.watches){
  try{
   const url=normalizeSearchUrl(old.url),key=canonicalSearchUrl(url);
   if(!guest.subscriptions.some(s=>canonicalSearchUrl(s.url)===key))
    guest.subscriptions.push({id:randomUUID(),url,name:old.name||queryLabel(url)});
   if(!shared.watches.some(w=>w.url===key))
    shared.watches.push({...old,id:randomUUID(),url:key,name:queryLabel(key)});
  }catch(e){console.warn('Skipping invalid legacy search:',old.url,e)}
 }
 await saveUserOrdered(LOCAL_USER_ID);await saveSharedOrdered();
 console.log(`Imported ${guest.subscriptions.length} legacy searches into local guest account`);
}
async function main(){ensureAuthConfig();
 if(process.env.RAILWAY_ENVIRONMENT&&!process.env.RAILWAY_VOLUME_MOUNT_PATH&&!process.env.WATCH_DATA_DIR){console.warn('WARNING: No Railway volume detected. Searches, users and photos stored in the container may disappear after redeploy. Attach a volume at /data.');}
 if(GUEST&&HOST!=='127.0.0.1'&&HOST!=='localhost'&&HOST!=='::1'&&process.env.OWNSFERA_ALLOW_GUEST_REMOTE!=='1')throw Error('Guest mode only listens on localhost by default. Configure OAuth for public access.');if(!Number.isInteger(PORT)||PORT<1||PORT>65535)throw Error('Invalid PORT');if(!Number.isInteger(ENV_POLL_MS)||ENV_POLL_MS<MIN_POLL_MS||ENV_POLL_MS>MAX_POLL_MS||!Number.isInteger(ENV_BETWEEN_MS)||ENV_BETWEEN_MS<MIN_BETWEEN_MS||ENV_BETWEEN_MS>MAX_BETWEEN_MS)throw Error('Invalid SCAN_INTERVAL_SECONDS or SCAN_DELAY_SECONDS');await openStorage(ROOT);initializeSessionStorage();await migrateJson(ROOT);initMessaging();shared=await loadShared();shared.settings={pollMs:ENV_POLL_MS,betweenSearchMs:ENV_BETWEEN_MS};await saveSharedOrdered();await knownUsers();if(!GUEST&&!DEMO){initializeFamilies([...await listUserIds(),...await listPasskeyPrincipals(),...socialIds()])}if(!GUEST&&!DEMO&&signupAllowed()&&!setupTokenValid(process.env.SETUP_TOKEN))console.warn('First registration disabled: configure a random SETUP_TOKEN of at least 32 characters');if(GUEST){users.set(LOCAL_USER_ID,await loadUser(LOCAL_USER_ID));await importLegacyGuest()}await mkdir(IMAGE_DIR,{recursive:true,mode:0o700});startPerformanceMonitor(()=>({rss:rssCacheStats(),imageCache:imageCacheStats(),scanning,users:users.size,watches:shared.watches.length}));
 await initializeSocialStats();
 const assets=await loadStaticAssets(WEB_DIR);const {socialTemplate,homeTemplate}=assets;
 const server=http.createServer(async(req,res)=>{
 applySecurityHeaders(res);
 try{
  const url=new URL(req.url||'/',process.env.PUBLIC_URL||`http://${req.headers.host||`127.0.0.1:${PORT}`}`);
  if(!GUEST&&req.method!=='GET'&&/^\/api\/(passkeys|devices)(?:\/|$)/.test(url.pathname)&&!authRequestAllowed(req,url.pathname)){res.setHeader('Retry-After','60');json(res,429,{error:'Too many authentication requests. Try again shortly.'});return}
  if(DEMO){
   if(req.method==='POST'&&(url.pathname==='/api/demo/anonymous'||url.pathname==='/api/passkeys/signup/verify')){const forwarded=String(req.headers['x-forwarded-for']||'').split(',').at(-1)?.trim()||'';const ip=process.env.TRUST_SINGLE_PROXY==='1'&&demoIsIP(forwarded)?forwarded:req.socket.remoteAddress||'unknown';if(!correctOrigin(req)){json(res,403,{error:'Request origin not allowed. Check PUBLIC_URL matches this HTTPS domain.'});return}if(rejectFullDemo(res))return;if(!allowDemoRegistration(ip)){json(res,429,{error:'Demo registration limit per IP reached. Try again after one hour.'});return}}
   if(req.method!=='GET'&&/^\/social\/u\//.test(url.pathname)&&!(req.method==='POST'&&/^\/social\/u\/[a-f0-9]{40}\/post\/[a-f0-9-]{36}\/(comments|reactions)$/.test(url.pathname))){json(res,403,{error:'Public interaction unavailable in demo mode'});return}
   if(/^\/(api\/(family|devices|admin)(?:\/|$)|devices\/add|social\/(family|devices|settings\/(advertising|system|health)))(?:\/|$)/.test(url.pathname)||url.pathname==='/api/social/adsense-settings'||/^\/api\/passkeys\/(register|confirm)(?:\/|$)/.test(url.pathname)){json(res,403,{error:'Unavailable in demo mode'});return}
   if(req.method==='POST'&&url.pathname==='/api/demo/anonymous'){
    if(!correctOrigin(req)||!authRequestAllowed(req,url.pathname)){json(res,403,{error:'Demo registration not allowed'});return}
    if(rejectFullDemo(res))return;
    if(signupInProgress){res.setHeader('Retry-After','5');json(res,429,{error:'Another registration is in progress. Try again shortly.'});return}
    const id=registerDemo();const demoIdentity:Identity={id,name:'Demo user',provider:'anonymous'};await seedDemoAccount(demoIdentity);passkeySignIn(res,demoIdentity,req);json(res,201,{ok:true});return
   }
   if(/^\/social\/(u|media)\//.test(url.pathname)){const owner='u_'+url.pathname.split('/')[3];if(!demoActive(owner)){json(res,404,{error:'Demo account expired'});return}}
  }
  // Android PWA sharing routes searches and public links to the unified Feed.
  // The GET endpoint only routes a URL; following always requires an authenticated POST.
  if(await handleStaticRoute(req,res,url,assets))return;
  if(req.method==='GET'&&url.pathname==='/share-target'){
   const target=classifyFollowLink(url.searchParams);
   const note=sharedPostText(url.searchParams);
   if(target)redirect(res,'/social/follow?'+new URLSearchParams({add:target.url,...(note?{note}:{})}).toString());
   else if(note)redirect(res,'/social/create?'+new URLSearchParams({text:note}).toString());
   else redirect(res,'/?shareError='+encodeURIComponent('No supported link or file was shared'));
   return;
  }
  if(await handleShareTarget(req,res,url,GUEST))return;
  // Retired sign-in URLs no longer expose legacy recovery.
  if(req.method==='GET'&&/^\/auth\/(recover|google|facebook)(?:\/callback)?$/.test(url.pathname)){redirect(res,'/');return}
  // New device starts an expiring pairing request. Only its public ID goes into
  // the QR; its random proof stays on the initiating device.
  if(!GUEST&&req.method==='POST'&&url.pathname==='/api/devices/start'){
   if(!correctOrigin(req)){json(res,403,{error:'Request origin not allowed'});return}
   const previous=session(req,res)?.id;
   const pending=startDeviceLink(previous);
   const qrUrl=new URL('/social/devices?approve='+encodeURIComponent(pending.id),process.env.PUBLIC_URL||'http://localhost:3000').href;
   const image=await QRCode.toDataURL(qrUrl,{width:320,margin:3,errorCorrectionLevel:'M'});
   json(res,201,{...pending,qr:image,existingSession:!!previous});return;
  }
  if(!GUEST&&req.method==='POST'&&url.pathname==='/api/devices/status'){
   if(!correctOrigin(req)){json(res,403,{error:'Request origin not allowed'});return}
   const input=await body(req);
   try{
    const status=deviceLinkStatus(String(input.id||''),String(input.secret||''));
    json(res,200,status);
   }catch(error){json(res,410,{error:(error as Error).message})}
   return;
  }
  if(await handleFamilyAccessKeyEnrollment(req,res,url,!GUEST&&!DEMO&&AUTH_FEATURES.accessKey))return;
  if(!GUEST&&req.method==='POST'&&url.pathname==='/api/devices/link/options'){
   if(!correctOrigin(req)){json(res,403,{error:'Request origin not allowed'});return}
   const input=await body(req);
   const pairId=String(input.id||''),secret=String(input.secret||'');
   const grant=familyDeviceGrant(pairId,secret);
   if(grant)pairingPrincipal(grant.managerId,grant.principalId);
   const owner=linkRegistrationOwner(pairId,secret,true);
   try{json(res,200,await registrationOptions(owner,res))}
   catch(error){resetDeviceLink(pairId,secret);throw error}
   return;
  }
  if(!GUEST&&req.method==='POST'&&url.pathname==='/api/devices/link/verify'){
   if(!correctOrigin(req)){json(res,403,{error:'Request origin not allowed'});return}
   const input=await body(req,256*1024);
   const pairId=String(input.id||''),secret=String(input.secret||'');
   const owner=linkRegistrationOwner(pairId,secret,false);
   const grant=familyDeviceGrant(pairId,secret);
   if(grant)pairingPrincipal(grant.managerId,grant.principalId);
   const release=grant?lockFamilyCompletion(owner.id):()=>{};
   // Pending independent members may only enroll their first credential once.
   try{
    const credentialId=await verifyRegistration(owner,req,res,input.credential as RegistrationResponseJSON,typeof input.name==='string'?input.name:undefined);
    finishDeviceLink(pairId,secret);
    finishFamilyPairing(owner.id);
    passkeySignIn(res,{...owner,credentialId},req);
    json(res,201,{ok:true});return;
   }catch(error){resetDeviceLink(pairId,secret);throw error}finally{release()}
  }
  // If the new device already has a synced credential for the approved account,
  // authenticate that existing credential instead of cloning/registering it.
  // Never accept credentials from another account or reassign their owner.
  if(!GUEST&&req.method==='POST'&&url.pathname==='/api/devices/link/existing/options'){
   if(!correctOrigin(req)){json(res,403,{error:'Request origin not allowed'});return}
   const input=await body(req);
   const pairId=String(input.id||''),secret=String(input.secret||'');
   const grant=familyDeviceGrant(pairId,secret);
   if(grant)pairingPrincipal(grant.managerId,grant.principalId);
   const owner=linkExistingCredentialOwner(pairId,secret);
   json(res,200,await authenticationOptions(res,owner.id));return;
  }
  if(!GUEST&&req.method==='POST'&&url.pathname==='/api/devices/link/existing/verify'){
   if(!correctOrigin(req)){json(res,403,{error:'Request origin not allowed'});return}
   const input=await body(req,256*1024);
   const pairId=String(input.id||''),secret=String(input.secret||'');
   const owner=linkRegistrationOwner(pairId,secret,false);
   const grant=familyDeviceGrant(pairId,secret);
   if(grant)pairingPrincipal(grant.managerId,grant.principalId);
   const release=grant?lockFamilyCompletion(owner.id):()=>{};
   try{
   const verified=await verifyAuthentication(req,res,input.credential as AuthenticationResponseJSON,owner.id);
   if(owner.profileScope&&(!verified.profileScope||verified.profileScope.some(p=>!owner.profileScope!.includes(p))))throw Error('Existing passkey has broader access than approved');
   if(verified.id!==owner.id)throw Error('The passkey belongs to another account. No accounts or data were changed.');
   finishDeviceLink(pairId,secret);
   finishFamilyPairing(owner.id);
   passkeySignIn(res,verified,req);
   json(res,200,{ok:true,alreadyRegistered:true});return;
   }finally{release()}
  }
  // Standalone FIDO2 registration creates an account without Google, Facebook or email.
  if(!GUEST&&req.method==='POST'&&url.pathname==='/api/passkeys/signup/options'){
   if(!correctOrigin(req)){json(res,403,{error:'Request origin not allowed'});return}
   if(DEMO&&rejectFullDemo(res))return;
   if(!signupAllowed()){json(res,403,{error:'Registration requires administrator approval'});return}
   const input=await body(req);
   if(!DEMO&&!setupTokenValid(input.setupToken)){json(res,403,{error:'Valid setup token required'});return}
   json(res,200,await standaloneRegistrationOptions(res));return;
  }
  if(!GUEST&&req.method==='POST'&&url.pathname==='/api/passkeys/signup/verify'){
   if(!correctOrigin(req)){json(res,403,{error:'Request origin not allowed'});return}
   const input=await body(req,256*1024);
   if(!DEMO&&!setupTokenValid(input.setupToken)){json(res,403,{error:'Valid setup token required'});return}
   const credential=input.credential as RegistrationResponseJSON;
   if(DEMO&&rejectFullDemo(res))return;
   if(DEMO&&signupInProgress){res.setHeader('Retry-After','5');json(res,429,{error:'Another registration is in progress. Try again shortly.'});return}
   if(!signupAllowed()||signupInProgress){json(res,403,{error:'Registration requires administrator approval'});return}
   signupInProgress=true;
   let verified:Identity;try{verified=await finishStandaloneRegistration(req,res,credential);if(DEMO){registerDemo(verified.id,'passkey');await seedDemoAccount(verified)}else claimFirstAccount(verified.id)}finally{signupInProgress=false}
   passkeySignIn(res,verified,req);
   json(res,201,{ok:true});return;
  }
  // Passkey login is available before authentication, without replacing OAuth.
  if(!GUEST&&req.method==='POST'&&url.pathname==='/api/passkeys/login/options'){
   if(!correctOrigin(req)){json(res,403,{error:'Request origin not allowed'});return}
   json(res,200,await authenticationOptions(res));return;
  }
  if(!GUEST&&req.method==='POST'&&url.pathname==='/api/passkeys/login/verify'){
   if(!correctOrigin(req)){json(res,403,{error:'Request origin not allowed'});return}
   const credential=await body(req,256*1024) as AuthenticationResponseJSON;
   const verified=await verifyAuthentication(req,res,credential);
   if(!DEMO&&isPendingPrincipal(verified.id)){json(res,403,{error:'Complete approved family enrollment first'});return}
   if(!demoActive(verified.id)){json(res,401,{error:'Demo account expired'});return}
   passkeySignIn(res,verified,req);
   json(res,200,{ok:true});return;
  }
  if(await handlePublicRoutes(req,res,url,GUEST,DEMO))return;
  const principal=GUEST?localIdentity():session(req,res);
  if(await handleFamilyRecoveryRoutes(req,res,url,{principal,guest:GUEST,demo:DEMO,enabled:AUTH_FEATURES.familyRecovery}))return;
  if(await handleAccessKeyRoutes(req,res,url,{principal,guest:GUEST,demo:DEMO,enabled:AUTH_FEATURES.accessKey,bootstrapAvailable:()=>!signupInProgress}))return;
  if(req.method==='GET'&&url.pathname==='/family-recovery'){
   if(!AUTH_FEATURES.familyRecovery||principal?.profileScope){redirect(res,'/');return}
   if(principal){redirect(res,'/social/family');return}
   html(res,familyRecoveryPage());return;
  }
  if(req.method==='GET'&&url.pathname==='/access-key'){
   if(!AUTH_FEATURES.accessKey){redirect(res,'/');return}
   const mode=principal?'manage':url.searchParams.get('mode')==='signup'&&signupAllowed()?'signup':'login';
   if(principal?.profileScope){redirect(res,'/social');return}
   if(principal&&principal.provider!=='access-key'){redirect(res,'/social/devices');return}
   html(res,accessKeyPage(mode,AUTH_FEATURES.familyRecovery));return;
  }
  if(!GUEST&&req.method==='POST'&&['/api/passkeys/confirm/options','/api/passkeys/confirm/verify'].includes(url.pathname)){
   if(!principal||principal.profileScope||!principal.sessionId||!correctOrigin(req)){json(res,403,{error:'Unrestricted authenticated session required'});return}
   if(url.pathname.endsWith('/options')){json(res,200,await authenticationOptions(res,principal.id,principal.sessionId));return}
   await verifyAuthentication(req,res,await body(req,256*1024) as AuthenticationResponseJSON,principal.id,principal.sessionId);
   confirmSensitiveAction(principal.id,principal.sessionId);json(res,200,{ok:true});return;
  }
  const sensitive=(req.method==='POST'&&(url.pathname.startsWith('/api/family/')||url.pathname==='/api/devices/approve'||url.pathname==='/api/passkeys/register/options'))||(req.method==='DELETE'&&(url.pathname.startsWith('/api/passkeys/')||url.pathname.startsWith('/api/devices/sessions')))||(req.method==='PUT'&&url.pathname==='/api/social/adsense-settings');
  if(!GUEST&&sensitive&&(!principal||principal.profileScope||!correctOrigin(req)||!consumeSensitiveAction(principal.id,principal.sessionId))){json(res,403,{error:'Confirm this operation with your passkey first'});return}
  const instanceAdmin=!DEMO&&!GUEST&&!!principal&&!principal.profileScope&&familyView(principal.id).instanceAdmin;
  if(url.pathname==='/api/admin/image-quality'){
   if(!instanceAdmin){json(res,principal?403:401,{error:'Instance administrator required'});return}
   if(req.method==='GET'){json(res,200,imageQuality());return}
   if(req.method==='PUT'){if(!correctOrigin(req)||!consumeSensitiveAction(principal!.id,principal!.sessionId)){json(res,403,{error:'Confirm this operation with your passkey first'});return}try{json(res,200,saveImageQuality(await body(req)))}catch(e){json(res,400,{error:(e as Error).message})}return}
   json(res,405,{error:'Method not allowed'});return;
  }
  if(url.pathname==='/api/admin/scraping'){
   if(!instanceAdmin){json(res,principal?403:401,{error:'Instance administrator required'});return}
   if(req.method==='GET'){json(res,200,scanTiming());return}
   if(req.method==='PUT'){if(!correctOrigin(req)||!consumeSensitiveAction(principal!.id,principal!.sessionId)){json(res,403,{error:'Confirm this operation with your passkey first'});return}try{json(res,200,saveScanTiming(await body(req)))}catch(e){json(res,400,{error:(e as Error).message})}return}
   json(res,405,{error:'Method not allowed'});return;
  }
  if(url.pathname==='/api/admin/health'||url.pathname==='/admin/health'){
   if(!instanceAdmin){json(res,principal?403:401,{error:'Instance administrator required'});return}
   if(req.method!=='GET'){json(res,405,{error:'Read only'});return}
   if(url.pathname==='/admin/health'){redirect(res,'/social/settings/system');return}
   if(!actionLimits.allow('health:'+principal!.id,12,60000)){json(res,429,{error:'Too many requests'});return}
   json(res,200,await healthReport(watchedUrls().size,SCAN_PAUSED));return;
  }
  if(principal&&req.method!=='GET'&&url.pathname.startsWith('/api/')&&!actionLimits.allow('write:'+principal.id,120,60000)){res.setHeader('Retry-After','60');json(res,429,{error:'Too many requests'});return}

  // A profile is a request-scoped data identity, never an authentication identity.
  // Old clients must refresh rather than silently selecting the wrong profile.
  if(req.headers['x-secondwatch-profile']!==undefined){json(res,409,{error:'Refresh the application to use the current profile header'});return}
  const selected=req.headers['x-ownsfera-profile']||((url.pathname.startsWith('/api/images/')||url.pathname==='/api/social/messages/events')?url.searchParams.get('profile'):null);
  let identity=principal;
  if(!GUEST&&principal&&url.pathname.startsWith('/api/')&&!url.pathname.startsWith('/api/family')&&!url.pathname.startsWith('/api/devices')&&!url.pathname.startsWith('/api/passkeys')&&url.pathname!=='/api/logout'){
   const active=typeof selected==='string'&&selected?selected:defaultProfile(principal.id,principal.profileScope);
   if(!profileAllowed(principal.id,active,principal.profileScope)){json(res,403,{error:'Profile access denied'});return}
   identity={...principal,id:active,name:profileName(principal.id,active,principal.name)};
  }
  if(await handleFamilyRoutes(req,res,url,{principal,identity,instanceAdmin,GUEST,DEMO,accessKeyEnabled:AUTH_FEATURES.accessKey,users,saveUserOrdered}))return;
  if(!GUEST&&req.method==='POST'&&url.pathname==='/api/devices/approve'){
   if(!correctOrigin(req)){json(res,403,{error:'Request origin not allowed'});return}
   if(!identity){json(res,401,{error:'Sign in on your original device before approving the QR'});return}
   const input=await body(req);
   if(identity.profileScope||profileAge(identity.id)<18){json(res,403,{error:'Adult unrestricted account required to approve devices'});return}
   const target=pairingPrincipal(identity.id,input.target);
   const scope=allowedProfileScope(target.id,input.profiles);
   if(target.id!==identity.id&&scope)throw Error('New family members require an unrestricted personal credential');
   const method=target.enrollmentMethod??'passkey';
   if(method==='access-key'&&!AUTH_FEATURES.accessKey)throw Error('Access key registration unavailable');
   json(res,200,{ok:true,...approveDeviceLink(String(input.id||''),{...identity,...target,profileScope:scope},target.id!==identity.id?{managerId:identity.id,method}:undefined)});return;
  }
  if(['/social/settings/health','/social/settings/system'].includes(url.pathname)&&!instanceAdmin){json(res,principal?403:401,{error:'Instance administrator required'});return}
  if(req.method==='GET'&&(url.pathname==='/social'||url.pathname==='/social/'||url.pathname==='/social/create/circles'||/^\/social\/(me|create|follow|settings(?:\/(?:algorithm|advertising|health|system|blacklist|notifications|federation))?|devices|family|bookmarks|preferences|notifications|messages)$/.test(url.pathname)||/^\/social\/f\/[a-z0-9-]{1,100}$/.test(url.pathname)||/^\/social\/post\/u_[a-f0-9]{40}\/[a-f0-9-]{36}$/.test(url.pathname))){
   if(!identity){
    const shared=url.pathname==='/social/follow'?getSharedWebLink(new URLSearchParams({url:url.searchParams.get('add')||''})):null;
    redirect(res,shared?'/?feedShare='+encodeURIComponent(shared):'/');return;
   }
   const requested=url.searchParams.get('profile');
   const active=!GUEST&&requested&&profileAllowed(identity.id,requested,identity.profileScope)?requested:defaultProfile(identity.id,identity.profileScope);
   const boot=JSON.stringify(active).replaceAll('<','\\u003c');
   socialHtml(res,socialTemplate.replace('</head>',`<script>window.__VW_IMAGE_QUALITY__=${JSON.stringify(imageQuality())};window.__VW_ACCOUNT_ID__=${boot};window.__VW_PRINCIPAL_ID__=${JSON.stringify(identity.id)};window.__VW_GUEST_MODE__=${GUEST};window.__VW_ACCESS_KEY_AUTH__=${AUTH_FEATURES.accessKey};window.__VW_RESTRICTED__=${Boolean(identity.profileScope)};window.__VW_INSTANCE_ADMIN__=${Boolean(instanceAdmin)};window.__VW_DEMO__=${DEMO};window.__VW_DEMO_EXPIRES__=${DEMO?demoExpiry(identity.id):0};</script></head>`));
   return;
  }
  if(req.method==='GET'&&url.pathname.startsWith('/api/social/shared-file/')){
   if(!identity){json(res,401,{error:'Sign in required'});return}
   const pending=takeSharedFile(identity.id,url.pathname.slice('/api/social/shared-file/'.length));
   if(!pending){json(res,404,{error:'Shared file expired. Share it again.'});return}
   res.writeHead(200,{'Content-Type':pending.type,'Content-Length':pending.bytes.length,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Shared-Filename':encodeURIComponent(pending.name),'Content-Disposition':'attachment'});
   res.end(pending.bytes);return;
  }
  if(url.pathname.startsWith('/api/social/')){
   if(!identity){json(res,401,{error:'Sign in required'});return}
   if(req.method!=='GET'&&!correctOrigin(req)){json(res,403,{error:'Request origin not allowed'});return}
   if(url.pathname.startsWith('/api/social/messages')){if(GUEST||!principal){json(res,403,{error:'Messaging unavailable'});return}if(await handleMessaging(req,res,url,identity,principal))return}
   if(await handlePushRoutes(req,res,url,identity,principal,GUEST))return;
   if(['/api/social/media','/api/social/private-media'].includes(url.pathname)&&req.method==='POST'){const restricted=url.pathname.endsWith('/private-media');if(restricted&&(!circlesEnabled()||GUEST||identity.provider==='anonymous')){json(res,404,{error:'Feature unavailable'});return}await uploadMedia(req,res,identity.id,restricted);return}
   let auctions:ReturnType<typeof auctionFeeds>=[];
   if(req.method==='GET'&&url.pathname==='/api/social/state'||req.method==='POST'&&url.pathname==='/api/social/bookmarks'){
    let account=users.get(identity.id);if(!account){account=await loadUser(identity.id);users.set(identity.id,account)}
    auctions=auctionFeeds(userWatches(account,shared).filter(w=>!urlBlocked(identity!.id,w.url)));
   }
   if(await handleSocial(req,res,url,identity,auctions,instanceAdmin))return;
  }
  if(req.method==='GET'&&url.pathname==='/help'){
   const site=process.env.PUBLIC_SITE_URL||'https://ownsfera.com/';
   const target=new URL('help.html',site.endsWith('/')?site:site+'/');
   if(process.env.PUBLIC_URL)target.searchParams.set('instance',process.env.PUBLIC_URL.replace(/\/$/,''));
   redirect(res,target.href);return
  }
  if(req.method==='GET'&&['/','/auction','/auctions','/index.html'].includes(url.pathname)){if(!identity){
    // Preserve a validated share across a Google/Facebook OAuth redirect in the same window.
    const pending=url.searchParams.get('add');
    const search=pending?getSharedVintedSearch(new URLSearchParams({url:pending})):null;
    const socialShare=getSharedWebLink(new URLSearchParams({url:url.searchParams.get('feedShare')||''}));
    const landing=helpPage(homeTemplate,null);
    const pendingScripts=[
     search?`sessionStorage.setItem('ownsfera-pending-share',${JSON.stringify(search).replaceAll('<','\\u003c')});`:'',
     socialShare?`sessionStorage.setItem('ownsfera-pending-feed-share',${JSON.stringify(socialShare).replaceAll('<','\\u003c')});`:''
    ].join('');
    const login=pendingScripts?landing.replace('</body>',`<script>try{${pendingScripts}}catch(e){}</script></body>`):landing;
    html(res,login);return
   }
   const target=classifyFollowLink(new URLSearchParams({url:url.searchParams.get('feedShare')||url.searchParams.get('add')||''}));
   if(target){redirect(res,'/social/follow?'+new URLSearchParams({add:target.url,...(url.searchParams.get('note')?{note:url.searchParams.get('note')!}:{})}).toString());return}
   const error=url.searchParams.get('shareError');redirect(res,error?'/social?'+new URLSearchParams({shareError:error}).toString():'/social');return}
  if(!identity){json(res,401,{error:'Sign in required'});return}
  let user=users.get(identity.id);if(!user){user=await loadUser(identity.id);users.set(identity.id,user)}
  const id=identity.id;
  if(await handleDeviceRoutes(req,res,url,identity,GUEST))return;
  if(req.method==='GET'&&url.pathname==='/api/me'){json(res,200,identity);return}
  if(req.method==='GET'&&url.pathname.startsWith('/api/images/')){const key=url.pathname.slice('/api/images/'.length);const relevant=entriesFor(user,shared,null).some(({item})=>item.imagePath===`/api/images/${key}`);if(!relevant){json(res,404,{error:'Not found'});return}const data=await readCachedImage(key);if(!data){json(res,404,{error:'Image not found'});return}res.writeHead(200,{'Content-Type':cachedImageMime(data),'Cache-Control':'private, max-age=3600','X-Content-Type-Options':'nosniff'});res.end(data);return}
  if(req.method==='GET'&&url.pathname==='/api/state'){json(res,200,snapshot(id,user,identity));return}
  if(req.method==='GET'&&url.pathname==='/api/feed'){const limit=Math.max(1,Math.min(80,Number(url.searchParams.get('limit')||40)||40));const offset=Math.max(0,Math.min(100000,Number(url.searchParams.get('offset')||0)||0));const filter=url.searchParams.get('ids');const all=entriesFor(user,shared,filter===null?null:new Set(filter.split(',').filter(Boolean)));json(res,200,{items:all.slice(offset,offset+limit),total:all.length,offset,hasMore:offset+limit<all.length});return}
  if(req.method!=='GET'&&!correctOrigin(req)){json(res,403,{error:'Request origin not allowed'});return}
  if(!GUEST&&req.method==='POST'&&url.pathname==='/api/logout'){logout(res,req);json(res,200,{ok:true});return}
  if(req.method==='POST'&&url.pathname==='/api/watches'){
   if(user.subscriptions.length>=(DEMO?DEMO_MAX_SEARCHES:100)||!actionLimits.allow('new-search:'+id,10,3600000)){json(res,429,{error:'Search limit reached'});return}
   const input=await body(req);if(typeof input.url!=='string')throw Error('Enter a Vinted search URL');const normalized=normalizeSearchUrl(input.url);const key=canonicalSearchUrl(normalized);
   if(urlBlocked(id,input.url,normalized,key)){json(res,403,{error:'URL blocked by blacklist'});return}
   if(user.subscriptions.some(s=>canonicalSearchUrl(s.url)===key)){json(res,409,{error:'Search already saved'});return}
   const subscription={id:randomUUID(),url:normalized,name:queryLabel(normalized)};user.subscriptions.push(subscription);await saveUserOrdered(id);if(!GUEST)enableNewPushSource(id,'watch:'+subscription.id);
   const needsScan=needsPriorityScan(shared.watches.find(w=>w.url===key),scanTiming().intervalSeconds*1000);
   ensureWatch({id:randomUUID(),url:key,name:queryLabel(key),initialized:false,latest:[],seenIds:[]});shared=await loadShared();
   json(res,201,{watch:subscription});if(needsScan){priorityScans.add(key);queueNewSearch()}return;
  }
  if(req.method==='PATCH'&&/^\/api\/watches\/[^/]+$/.test(url.pathname)){
   const input=await body(req);if(typeof input.name!=='string'||!input.name.trim()||input.name.trim().length>80){json(res,400,{error:'Name must be 1–80 characters'});return}
   const sub=user.subscriptions.find(s=>s.id===url.pathname.slice('/api/watches/'.length));if(!sub){json(res,404,{error:'Search not found'});return}sub.name=input.name.trim();await saveUserOrdered(id);json(res,200,{watch:sub});return
  }
  if(req.method==='DELETE'&&url.pathname.startsWith('/api/watches/')){const before=user.subscriptions.length;user.subscriptions=user.subscriptions.filter(s=>s.id!==url.pathname.slice('/api/watches/'.length));if(before===user.subscriptions.length){json(res,404,{error:'Search not found'});return}await saveUserOrdered(id);json(res,200,{ok:true});schedule();return}
  // Scraping is scheduled exclusively by the worker. Legacy manual triggers
  // are intentionally unavailable, including cache clearing as a scan trigger.
  if(req.method==='POST'&&['/api/scan','/api/cache/clear'].includes(url.pathname)){json(res,410,{error:'Manual scraping refresh is no longer available'});return}
  json(res,404,{error:'Not found'});
 }catch(error){const detail=error instanceof Error?error.message:String(error);console.error(detail);json(res,/url|invalid|vinted|search|oauth|name/i.test(detail)?400:500,{error:detail})}
 });
 server.requestTimeout=30000;server.headersTimeout=10000;
 let demoCleaning=false;
 const cleanupDemo=async()=>{if(!DEMO||demoCleaning)return;demoCleaning=true;try{for(const id of expiredDemoIds()){await pendingUserSave.catch(()=>{});users.delete(id);notices.delete(id);purgeDemoShares(id);await purgeDemoSocial(id);await purgeDemoMedia(id);purgeDemoTimeline(id);purgeDemoBlacklist(id);deleteDemoRecords(id);await deleteDemoPasskeys(id);deleteDemoSessions(id);await removeDemoFolder(userFolder(id),{recursive:true,force:true});finishDemoCleanup(id)}}finally{demoCleaning=false}};
 if(DEMO){await cleanupDemo();for(const key of demoSystemSearchUrls()){ensureWatch({id:randomUUID(),url:key,name:queryLabel(key),initialized:false,latest:[],seenIds:[]})}shared=await loadShared();void refreshDemoSystemFeeds().catch(console.error);setInterval(()=>void refreshDemoSystemFeeds().catch(console.error),60000).unref();setInterval(()=>void cleanupDemo().catch(console.error),15000).unref()}
 server.listen(PORT,HOST,()=>{const address=process.env.PUBLIC_URL||listenOrigin(HOST,PORT);console.log(`ownsfera ${GUEST?'local (no login)':'multiuser'}: ${address} (listening on ${HOST}:${PORT})`);console.log(`Data: ${ROOT}`);if(process.env.OPEN_BROWSER==='1'||(!ON_RAILWAY&&GUEST&&process.env.OPEN_BROWSER!=='0'))void open(address).catch(()=>{});eventCursor=lastEvent();if(!GUEST&&circlesEnabled()){void pollRemotePrivate().catch(console.error);setInterval(()=>void pollRemotePrivate().catch(console.error),45000).unref();}void refreshWorker().catch(console.error);const interval=setInterval(()=>void refreshWorker().catch(console.error),2000);interval.unref();setInterval(()=>void pruneOrphanMedia().catch(console.error),3600000).unref();if(!GUEST)setInterval(()=>void pollPush(async(owner,enabled)=>{const account=await loadUser(owner);const watches=userWatches(account,shared).filter(w=>enabled.has('watch:'+w.id)&&!urlBlocked(owner,w.url));return [...await pushSourceFeeds(owner,enabled),...watches.map(w=>({key:'watch:'+w.id,name:w.name,ids:w.latest.filter(i=>!urlBlocked(owner,i.url,i.imageUrl)).map(i=>i.id),error:!w.initialized?'Pending first scan':undefined}))]}).catch(console.error),60000).unref()});
 async function close(){if(stopped)return;stopped=true;if(timer)clearTimeout(timer);server.close();await persistQueue.catch(()=>{});await pendingUserSave.catch(()=>{})}process.once('SIGINT',()=>void close().finally(()=>process.exit(0)));process.once('SIGTERM',()=>void close().finally(()=>process.exit(0)));
}
main().catch(e=>{console.error('Cannot start:',e);process.exitCode=1});
