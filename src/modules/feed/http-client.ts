import {safeHttp} from '../../safe-http.js';
import {boundedInt,rssGate} from '../../performance.js';
// Bound the configurable feed response size; explicit caller limits still take precedence.
export function rssMaxResponseBytes():number{return boundedInt('RSS_MAX_RESPONSE_BYTES',10_485_760,1_500_000,20_971_520)}
export async function readHttp(url:string,maxBytes=rssMaxResponseBytes()):Promise<string>{return rssGate.run(async()=> (await safeHttp(url,{maxBytes,headers:{Accept:'application/rss+xml,application/atom+xml,application/xml,text/xml;q=0.9,*/*;q=0.2','User-Agent':'ownsfera/1.0 RSS reader'}})).body.toString('utf8'))}
