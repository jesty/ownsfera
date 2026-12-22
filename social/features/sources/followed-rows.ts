import type {Source,Feed,FollowedWatch} from '../../model/types';
import type {Priority} from '../../../src/shared/feed-algorithm';
import type {FollowedRow} from './filter';
import {MARKETPLACE_VERIFICATION_NOTICE} from '../../../src/shared/marketplace-access';
import {t,date} from '../../shared/i18n';
export function sourceRows(sources:Source[],feeds:Feed[],priorities:Record<string,Priority>,notifications?:string[],now=Date.now()){
 const ownRows:FollowedRow[]=[],otherRows:FollowedRow[]=[];
 for(const s of sources){
  const feed=feeds.find(f=>f.slug===s.slug);
  const own=s.type==='user'||s.ownsfera;
  const row:FollowedRow={id:s.slug,notify:notifications?.includes('source:'+s.slug),name:s.name,url:s.url,extra:[s.handle,s.bio].join(' '),last:feed?.checkedAt,next:feed?.expires?date(new Date(Math.max(now,feed.expires)).toISOString())+(feed.expires<=now?' · '+t('On next refresh'):''):feed?.checkedAt?t('On next refresh'):undefined,error:feed?.error,priority:priorities[s.slug]||'normal'};
  if(own){row.local=s.type==='user';ownRows.push(row)}else otherRows.push(row);
 }
 return {ownRows,otherRows};
}
export function searchRows(watches:FollowedWatch[],feeds:Feed[],priorities:Record<string,Priority>,notifications?:string[],now=Date.now()):FollowedRow[]{
 return watches.map(w=>({id:w.id,notify:notifications?.includes('watch:'+w.id),name:w.name,url:w.url,last:w.lastChecked,next:typeof w.estimatedNextFetchMinutes==='number'?date(new Date(now+w.estimatedNextFetchMinutes*60000).toISOString()):undefined,status:w.retryAt&&w.retryAt>now?t('Marketplace cooldown'):w.initialized===false?t('Waiting for first scan'):undefined,error:w.error===MARKETPLACE_VERIFICATION_NOTICE?t(MARKETPLACE_VERIFICATION_NOTICE):w.error,priority:priorities[feeds.find(f=>f.watchId===w.id)?.slug||'']||'normal'}));
}
