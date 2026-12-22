import {createHash} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {classifyMarketplaceAccess,type MarketplaceAccessDecision} from './marketplace-access-policy.js';

const headerNames=['cf-ray','cf-mitigated','x-datadome','x-datadome-cid','x-sucuri-id','x-akamai-request-id','x-amz-cf-id','x-request-id','x-correlation-id'] as const;
const requestIdHeaders=['cf-ray','x-request-id','x-correlation-id','x-akamai-request-id','x-amz-cf-id'] as const;
const servers=['cloudflare','akamai','nginx','envoy','varnish','apache','sucuri'] as const;
const patterns=[
 ['captcha',/\bcaptcha\b|verify (?:that )?you are human|verifica di essere umano|vérifiez que vous êtes humain/i],
 ['challenge',/just a moment|checking your browser|security check|controllo di sicurezza|vérification de sécurité/i],
 ['access_denied',/access denied|forbidden|accesso negato|accès refusé|zugriff verweigert/i],
 ['request_blocked',/request (?:was )?blocked|you (?:have been|are) blocked|richiesta bloccata|requête bloquée/i],
 ['rate_limited',/too many requests|rate limit|trop de requêtes|troppe richieste/i],
 ['ip_restriction',/\bip (?:address )?(?:is |has been )?(?:blocked|banned|denied|blacklisted)|\bip (?:bloccato|bannato)|adresse ip bloquée/i],
 ['blacklist',/\b(?:blacklist|blocklist)(?:ed|ing)?\b/i],
 ['cloudflare',/\bcloudflare\b/i],
 ['datadome',/\bdatadome\b/i],
 ['akamai',/\bakamai\b/i],
 ['sucuri',/\bsucuri\b/i],
] as const;
type Signal=typeof patterns[number][0];
type HeaderName=typeof headerNames[number];
type RequestIdHeader=typeof requestIdHeaders[number];
export type MarketplaceDiagnostic={
 server:typeof servers[number]|'other'|'absent';
 headers:HeaderName[];
 challengeHeader:boolean;
 retryAfterPresent:boolean;
 requestIdFingerprints:Partial<Record<RequestIdHeader,string>>;
 pageSample:'read'|'unavailable';
 titleSignals:Signal[];
 bodySignals:Signal[];
};

export class MarketplaceHttpError extends Error {
 readonly access:MarketplaceAccessDecision;
 constructor(readonly status:number,readonly retryAfter?:string,readonly diagnostic?:MarketplaceDiagnostic){
  super(`HTTP ${status} from Vinted`);
  this.access=classifyMarketplaceAccess(status,diagnostic?.challengeHeader===true);
 }
}

// Sample only the already-loaded document. Do not fetch a body, screenshot,
// inspect storage, read scripts or walk an unbounded DOM. Keep raw JS for Playwright.
const PAGE_SAMPLE=String.raw`(() => {
 const title=(document.title||'').slice(0,256);
 let text='';
 if(document.body){
  const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_ALL);
  for(let i=0;i<256&&text.length<4096;i++){
   const node=walker.nextNode();
   if(!node)break;
   if(node.nodeType!==3||/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/i.test(node.parentElement?.tagName||''))continue;
   text+=(node.nodeValue||'').slice(0,4096-text.length)+' ';
  }
 }
 return {title,text:text.slice(0,4096)};
})()`;

type HeaderValues=Record<string,string>;
type ResponseMetadata={status():number;headers():HeaderValues};
type PageSampleReader={evaluate(script:string):Promise<unknown>};

function signals(value:unknown,limit:number):Signal[]{
 const sample=typeof value==='string'?value.slice(0,limit):'';
 return patterns.filter(([,pattern])=>pattern.test(sample)).map(([signal])=>signal);
}
function headerDiagnostic(headers:HeaderValues):Pick<MarketplaceDiagnostic,'server'|'headers'|'challengeHeader'|'retryAfterPresent'|'requestIdFingerprints'>{
 const serverValue=(headers.server||'').slice(0,128).toLowerCase();
 const server=servers.find(name=>new RegExp('(?:^|[^a-z])'+name+'(?:$|[^a-z])').test(serverValue))??(serverValue?'other':'absent');
 const requestIdFingerprints:MarketplaceDiagnostic['requestIdFingerprints']={};
 for(const name of requestIdHeaders){
  const value=headers[name];
  // Never emit an upstream-supplied identifier verbatim. Bound work before hashing.
  if(value&&value.length<=128&&/^[a-zA-Z0-9_-]{8,128}$/.test(value)){
   requestIdFingerprints[name]=createHash('sha256').update(value).digest('hex').slice(0,20);
  }
 }
 return {server,headers:headerNames.filter(name=>Object.hasOwn(headers,name)),
  challengeHeader:headers['cf-mitigated']==='challenge',retryAfterPresent:Object.hasOwn(headers,'retry-after'),requestIdFingerprints};
}
async function readPageSample(page:PageSampleReader):Promise<unknown>{
 const controller=new AbortController();
 try{
  return await Promise.race([page.evaluate(PAGE_SAMPLE),
   delay(500,undefined,{signal:controller.signal})]);
 }catch{return undefined}
 finally{controller.abort()}
}

/** Best-effort, log-only diagnostics for refused navigations. Fixed codes only:
 * raw title, page text, server values, URLs, credentials and identifiers are not logged. */
export async function inspectMarketplaceResponse(response:ResponseMetadata,page:PageSampleReader):Promise<MarketplaceHttpError|undefined>{
 const status=response.status(),headers=response.headers(),retryAfter=headers['retry-after'];
 const access=classifyMarketplaceAccess(status,headers['cf-mitigated']==='challenge');
 if(access.reason==='available')return undefined;
 if(!access.cooldownStatus)return new MarketplaceHttpError(status,retryAfter);
 const sample=await readPageSample(page);
 const usable=sample!==null&&typeof sample==='object'&&'title' in sample&&'text' in sample&&typeof sample.title==='string'&&typeof sample.text==='string';
 const diagnostic:MarketplaceDiagnostic={...headerDiagnostic(headers),pageSample:usable?'read':'unavailable',
  titleSignals:signals(usable?sample.title:undefined,256),bodySignals:signals(usable?sample.text:undefined,4096)};
 return new MarketplaceHttpError(status,retryAfter,diagnostic);
}
