import {createHash} from 'node:crypto';
import {integrate,mergeSearchItems} from './merge.js';
import {compareByPublication} from '../publications/publication.js';
import {throttledStatus,MarketplaceHttpError,type MarketplaceBackoff,type Cooldown} from './marketplace-backoff.js';
import {MARKETPLACE_VERIFICATION_NOTICE} from '../../shared/marketplace-access.js';
import type {MarketplaceAccessReason} from './marketplace-access-policy.js';
import type {MarketplaceDiagnostic} from './marketplace-http-error.js';
import {MAX_LATEST,type Item,type Watch} from './model.js';

export function scanIdentity(url:string){return createHash('sha256').update(url).digest('hex').slice(0,20)}
type Phase='catalog'|'enrichment';
export type ScanOutcome={ok:boolean;phase:Phase;status?:number;blocked?:number;retryAfter?:string;listings:number};
export type ScanLog={event:'catalog_saved'|'scan_finished'|'scan_failed';search:string;phase:Phase;elapsedMs:number;listings:number;status?:number;accessReason?:MarketplaceAccessReason;diagnostic?:MarketplaceDiagnostic;verification?:{state:'required'|'required_again'|'catalog_available_after_refusal';resolution:'not_attempted'}};
type Dependencies<R>={
 fetch:(url:string,seenIds:string[])=>Promise<{items:Item[];request:R}>;
 enrich:(items:Item[],fresh:Set<string>,request:R)=>Promise<void>;
 release:(request:R)=>Promise<void>;
 commit:(watch:Watch,items:Item[])=>void;
 log:(event:ScanLog)=>void;
 now:()=>number;
};

/** Commit a catalog as soon as it is available. Enrichment uses the same browser
 * session, serial pacing and bounded cache; it never creates another scan event. */
export async function executeSearch<R>(watch:Watch,deps:Dependencies<R>):Promise<ScanOutcome>{
 const started=deps.now(),search=scanIdentity(watch.url);
 const date=()=>new Date(deps.now()).toISOString();
 let listings=0;
 const previouslyRefused=watch.error===MARKETPLACE_VERIFICATION_NOTICE;
 const verification=(event:ScanLog['event'],error?:MarketplaceHttpError):ScanLog['verification']=>{
  if(error?.access.reason==='verification_required')return {state:previouslyRefused?'required_again':'required',resolution:'not_attempted'};
  if(event==='catalog_saved'&&previouslyRefused)return {state:'catalog_available_after_refusal',resolution:'not_attempted'};
 };
 const log=(event:ScanLog['event'],phase:Phase,error?:MarketplaceHttpError)=>{const state=verification(event,error);deps.log({event,search,phase,elapsedMs:deps.now()-started,listings,status:error?.status,...(error?{accessReason:error.access.reason}:{}),...(error?.diagnostic?{diagnostic:error.diagnostic}:{}),...(state?{verification:state}:{})})};
 const fail=(saved:Watch,phase:Phase,error:unknown):ScanOutcome=>{
  const httpError=error instanceof MarketplaceHttpError?error:undefined;
  const message=httpError?.access.reason==='verification_required'?MARKETPLACE_VERIFICATION_NOTICE:error instanceof Error?error.message:'Search unavailable';
  deps.commit({...saved,error:message,lastChecked:phase==='catalog'?date():saved.lastChecked},[]);
  log('scan_failed',phase,httpError);
  return {ok:false,phase,status:httpError?.status,blocked:throttledStatus(error),retryAfter:httpError?.retryAfter,listings};
 };
 let fetched:{items:Item[];request:R};
 try{fetched=await deps.fetch(watch.url,watch.seenIds)}
 catch(error){return fail(watch,'catalog',error)}
 try{
  listings=fetched.items.length;
  const first=integrate(watch,fetched.items,date());
  deps.commit(first.watch,first.newItems);
  log('catalog_saved','catalog');
  const items=mergeSearchItems(watch,fetched.items,first.watch.lastChecked!).map(item=>({...item}));
  let enrichmentError:unknown;
  try{await deps.enrich(items,new Set(fetched.items.map(item=>item.id)),fetched.request)}
  catch(error){enrichmentError=error??new Error('Enrichment failed')}
  // Include pre-truncation candidates so that newly discovered publication
  // dates cannot incorrectly drop older cached entries during early publication.
  const enriched={...first.watch,latest:items.sort(compareByPublication).slice(0,MAX_LATEST)};
  if(enrichmentError!==undefined)return fail(enriched,'enrichment',enrichmentError);
  if(JSON.stringify(enriched.latest)!==JSON.stringify(first.watch.latest))deps.commit(enriched,[]);
  log('scan_finished','enrichment');
  return {ok:true,phase:'enrichment',listings};
 }finally{await deps.release(fetched.request)}
}

/** Persist the domain policy after each attempted catalog/enrichment operation. */
export async function executeScheduledSearch<R>(watch:Watch,domain:string,deps:Dependencies<R>,backoff:MarketplaceBackoff,onCooldown:(domain:string,status:number,state:Cooldown)=>void){
 const outcome=await executeSearch(watch,deps);
 if(outcome.blocked)onCooldown(domain,outcome.blocked,backoff.blocked(domain,outcome.retryAfter));
 else if(outcome.ok)backoff.succeeded(domain);
 return outcome;
}
