import {useCallback,useEffect} from 'react';
import {api,watchApi} from '../../api/client';
import {t} from '../../shared/i18n';
import {profilePath} from '../../shared/navigation';
import {bandcampArtistUrl} from '../../../src/shared/bandcamp';
import {classifyFollowLink,isExplicitFeedLink} from '../../../src/shared/share';
import type {SocialState} from '../../model/types';
import type {usePublicationDraft} from '../publications/use-publication-draft';
type Args=Pick<ReturnType<typeof usePublicationDraft>,'setKind'|'setAdv'|'setAiGenerated'|'setAgeRating'|'setAdProviderId'|'setTitle'|'setContent'|'setFile'|'setLink'>&{page:string;nav:(v:string)=>void;reload:()=>Promise<unknown>;setCandidates:(v:{url:string;name:string}[])=>void;setSharedChoice:(v:{url:string;note:string;reason:'multiple'|'uncertain'}|null)=>void;setError:(v:string)=>void;setAlreadyFollowingNotice:(v:boolean)=>void;setUrl:(v:string)=>void;setWorking:(v:boolean)=>void;setSourceName:(v:string)=>void};
export function useFollowLink({page,nav,reload,setCandidates,setSharedChoice,setError,setAlreadyFollowingNotice,setUrl,setWorking,setKind,setAdv,setAiGenerated,setAgeRating,setAdProviderId,setTitle,setContent,setFile,setLink,setSourceName}:Args){
 // The form, QR scanner and PWA share all enter this same decision flow.
 const followLink=useCallback(async(raw:string,note='',displayName='',preview=false)=>{
  const classified=classifyFollowLink(new URLSearchParams({url:raw}));
  setCandidates([]);setSharedChoice(null);setError('');setAlreadyFollowingNotice(false);
  if(!classified){setError(t('Enter a valid URL'));return}
  const link=classified.url;
  setUrl(link);setWorking(true);
  const draft=(duplicate=false)=>{setAlreadyFollowingNotice(duplicate);setKind('post');setAdv(false);setAiGenerated(false);setAgeRating(undefined);setAdProviderId('');setTitle('');setContent(note);setFile(null);setLink(link);nav('/social/create')};
  const done=async()=>{setUrl('');setSourceName('');setCandidates([]);await reload();nav('/social')};
  try{
   if(classified.kind==='unsupported-vinted'){setError(t('Share a Vinted catalog or brand search, not an item page'));return}
   if(classified.kind==='search'){
    if(preview){setSharedChoice({url:link,note,reason:'multiple'});return}
    try{await watchApi('watches','POST',{url:link});await done()}catch(e){setError((e as Error).message)}
    return;
   }
   const homepage=['','/','/index.html'].includes(new URL(link).pathname);
   try{
    const found=await api<{candidates:{url:string;name:string}[]}>('discover','POST',{url:link});
    const current=await api<SocialState>('state');
    if(found.candidates.some(candidate=>current.sources.some(source=>source.url===candidate.url))){draft(true);return}
    if(!preview&&found.candidates.length===1&&(homepage||isExplicitFeedLink(link))){
     await api('sources','POST',{url:found.candidates[0].url,name:displayName||found.candidates[0].name});await done();
    }else if(found.candidates.length){setCandidates(found.candidates);if(found.candidates.length===1)setSourceName(displayName||found.candidates[0].name);setSharedChoice({url:link,note,reason:'multiple'})}
    else throw Error('No followable feed found at this URL');
   }catch(e){
    if(/Already following this feed|Already following this user/i.test((e as Error).message)){draft(true);return}
    if(bandcampArtistUrl(link)){setSharedChoice({url:link,note,reason:'uncertain'});setError((e as Error).message)}
    else if(homepage&&!isExplicitFeedLink(link)){setSharedChoice({url:link,note,reason:'uncertain'})}
    else if(!isExplicitFeedLink(link))draft();
    else setError((e as Error).message);
   }
  }finally{setWorking(false)}
 },[nav,reload]);
 // Consume the URL before starting work, so rerenders cannot repeat a follow.
 useEffect(()=>{
  if(!page.startsWith('/social/follow'))return;
  const params=new URLSearchParams(window.location.search);
  const shared=params.get('add');
  if(!shared)return;
  window.history.replaceState(null,'',profilePath('/social/follow'));
  setSourceName('');
  void followLink(shared,(params.get('note')||'').slice(0,5000),'',true);
 },[page,followLink]);

 return followLink;
}
