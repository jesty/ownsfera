import {api} from '../../api/client';
import {localPublicProfile,profilePath} from '../../shared/navigation';
import {nativeProfileUrl} from '../../../src/shared/profile-links';

type Mutation=(fn:()=>Promise<unknown>)=>Promise<void>;
/** A removed subscription no longer has an app feed. Keep the person's canonical static profile instead. */
export function profileFollowAction(doAction:Mutation,nav:(path:string)=>void,replace:(url:string)=>void){
 return (url:string,slug?:string)=>doAction(async()=>{
  if(!slug){await api('sources','POST',{url});return}
  await api('sources/'+encodeURIComponent(slug),'DELETE');
  const profile=nativeProfileUrl(url);
  if(profile)replace(localPublicProfile(profile)?profilePath(profile):profile);
  else nav('/social');
 });
}
