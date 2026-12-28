type Publication={type?:'post'|'story';id:string;createdAt?:string;publishedAt?:string;expiresAt?:string};
export const STORY_LIFETIME=48*3600_000;
export function storyExpiry(item:Omit<Publication,'id'>){
 if(item.type!=='story')return Infinity;
 const date=Date.parse(item.createdAt||item.publishedAt||''),explicit=Date.parse(item.expiresAt||'');
 return Math.min(Number.isFinite(date)?date+STORY_LIFETIME:Infinity,Number.isFinite(explicit)?explicit:Infinity);
}
export function storyExpired(item:Omit<Publication,'id'>,now=Date.now()){return storyExpiry(item)<=now}
export function storyExpiresAt(item:Omit<Publication,'id'>){const t=storyExpiry(item);return Number.isFinite(t)?new Date(t).toISOString():undefined}

type FeedKind='user'|'rss'|'bluesky'|'auction';
/** Personal publications have exclusive placement. External feed previews retain their existing behavior. */
export function storyItems<I extends Publication>(kind:FeedKind,items:I[]):I[]{return kind==='user'?items.filter(item=>item.type==='story'&&!storyExpired(item)):items.slice(0,3)}
export function timelineItems<I extends Publication>(kind:FeedKind,items:I[]):I[]{return kind==='user'?items.filter(item=>item.type!=='story'):items}
export function profilePublications<I extends Publication>(items:I[],tab:'post'|'story'):I[]{return items.filter(item=>tab==='story'?item.type==='story':item.type!=='story')}

/** Never display age-labeled or moving/file media as a static story thumbnail. */
export function storyPreviewImage(item?:{image?:string|null;mediaKind?:string;ageRating?:number}){
 return item&&!item.ageRating&&item.mediaKind!=='file'&&item.mediaKind!=='video'&&!/\.(?:mp4|webm)(?:\?|$)/i.test(item.image||'')?item.image||null:null;
}
