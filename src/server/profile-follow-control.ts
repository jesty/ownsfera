import {nativeProfileUrl} from '../shared/profile-links.js';
import {escapeHtml} from '../modules/publications/render.js';
import type {Source} from '../modules/feed/types.js';

export const followActionMarker=/<!-- profile-follow-action -->[\s\S]*?<!-- \/profile-follow-action -->/;

/** Personalize only the browser action, never the static feed or publication snapshot. */
export function profileFollowControl(html:string,owner:string,ownerUrl:string,viewer:string|null,sources:Pick<Source,'url'|'slug'>[]){
 if(viewer===null||viewer===owner)return html.replace(followActionMarker,'');
 const source=sources.find(s=>nativeProfileUrl(s.url)===nativeProfileUrl(ownerUrl));
 const action='<button class="sw-profile-follow-action" type="button" data-profile="'+escapeHtml(viewer)+'" data-target="'+escapeHtml(owner)+'"'+(source?' data-source="'+escapeHtml(source.slug)+'"':'')+'>'+(source?'Unfollow':'Follow')+'</button>';
 return html.replace(followActionMarker,()=>action);
}
