import {useEffect,useRef} from 'react';
import {t} from '../shared/i18n';
import {profilePath} from '../shared/navigation';
import type {usePublicationDraft} from '../features/publications/use-publication-draft';
export function usePwaStartup(setError:(v:string)=>void){
 useEffect(()=>{
  if('serviceWorker' in navigator&&window.isSecureContext)void navigator.serviceWorker.register('/sw.js').catch(()=>{});
  const params=new URLSearchParams(location.search);const error=params.get('shareError');if(error){setError(t(error));window.history.replaceState(null,'',profilePath(location.pathname))}
  try{const pending=sessionStorage.getItem('ownsfera-pending-feed-share')||sessionStorage.getItem('ownsfera-pending-share');if(pending){sessionStorage.removeItem('ownsfera-pending-feed-share');sessionStorage.removeItem('ownsfera-pending-share');if(!params.has('add'))location.replace('/social/follow?'+new URLSearchParams({add:pending}).toString())}}catch{}
 },[]);

}
type Draft=Pick<ReturnType<typeof usePublicationDraft>,'setKind'|'setAdv'|'setAiGenerated'|'setAgeRating'|'setAdProviderId'|'setTitle'|'setContent'|'setLink'|'setFile'>;
export function useSharedComposer(page:string,draft:Draft,setError:(v:string)=>void){
 const {setKind,setAdv,setAiGenerated,setAgeRating,setAdProviderId,setTitle,setContent,setLink,setFile}=draft;
 const sharedComposerHandled=useRef<string|null>(null);
 // Handle file, plain text, or URL sent through the Android PWA share sheet.
 useEffect(()=>{
  if(!page.startsWith('/social/create'))return;
  const query=window.location.search;
  if(!query||query===sharedComposerHandled.current)return;
  const params=new URLSearchParams(query);
  if(!params.has('upload')&&!params.has('text')&&!params.has('url'))return;
  sharedComposerHandled.current=query;
  window.history.replaceState(null,'',profilePath('/social/create'));
  setKind('post');setAdv(false);setAiGenerated(false);setAgeRating(undefined);setAdProviderId('');setTitle('');setContent((params.get('text')||'').slice(0,5000));
  setLink(params.get('url')||'');setError('');setFile(null);
  const token=params.get('upload');
  if(token&&/^[a-f0-9-]{36}$/.test(token)){
   void fetch('/api/social/shared-file/'+token,{headers:{'X-Ownsfera-Profile':window.__VW_ACCOUNT_ID__||''}}).then(async response=>{
    if(!response.ok)throw Error('Shared file expired. Share it again.');
    const type=response.headers.get('content-type')||'application/octet-stream';
    const name=decodeURIComponent(response.headers.get('x-shared-filename')||'shared-file');
    const blob=await response.blob();
    setFile(new File([blob],name,{type}));
   }).catch(error=>setError((error as Error).message));
  }
 },[page]);


}
