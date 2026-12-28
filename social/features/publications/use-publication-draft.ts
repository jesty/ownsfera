import {publicVisibility,type Visibility} from '../../../src/shared/circles';
import {useCallback,useEffect,useState,type RefObject} from 'react';
import type {AgeRating} from '../../model/types';
import {defaultStoryDesign,MAX_POST_IMAGES,type FaceMask,type StoryDesign} from '../../../src/shared/publication-design';
import {prepareVideo,type PreparedVideo} from '../media/prepare-video';
import {preparePhoto} from '../media/prepare-photo';
import {t} from '../../shared/i18n';

export function usePublicationDraft(page:string,messageInput:RefObject<HTMLTextAreaElement|null>,setError:(message:string)=>void){
 const [visibility,setVisibility]=useState<Visibility>(publicVisibility);
 const restricted=visibility.kind!=='public';
 const [kind,setKind]=useState<'post'|'story'>('post');
 const [title,setTitle]=useState(''),[content,setContent]=useState(''),[link,setLink]=useState('');
 const [detailsOpen,setDetailsOpen]=useState(false);
 // A new draft or share resets the disclosure; editing a link does not close it.
 const setSharedLink=useCallback((value:string)=>{setLink(value);setDetailsOpen(!!value.trim())},[]);
 const [file,setPrimaryFile]=useState<File|null>(null);
 const [extraPhotos,setExtraPhotos]=useState<File[]>([]);
 const [postMasks,setPostMasks]=useState<Map<File,FaceMask>>(new Map());
 const setPostMask=(photo:File,mask:FaceMask|undefined)=>setPostMasks(old=>{const next=new Map(old);if(mask)next.set(photo,mask);else next.delete(photo);return next});
 const [storyDesign,setStoryDesign]=useState<StoryDesign>(defaultStoryDesign);
 const [adv,setAdv]=useState(false);
 const [aiGenerated,setAiGenerated]=useState(false);
 const [ageRating,setAgeRating]=useState<AgeRating|undefined>(undefined);
 const [adProviderId,setAdProviderId]=useState('');
 const setFile=(value:File|null)=>{setPrimaryFile(value);setExtraPhotos([]);setStoryDesign(defaultStoryDesign());setPostMasks(new Map())};
 const galleryFiles=file?.type.startsWith('image/')?[file,...extraPhotos]:[];
 const setGalleryFiles=(files:File[])=>{setPrimaryFile(files[0]||null);setExtraPhotos(files.slice(1));setPostMasks(old=>new Map([...old].filter(([photo])=>files.includes(photo))));};
 const chooseFiles=(files:File[])=>{
  if(!files.length)return;
  if(kind==='story'){if(storyDesign.faceMask&&!files[0].type.startsWith('image/')){setError(t('Remove face masks before changing media type'));return}if(!/^(image|video)\//.test(files[0].type)){setError(t('A story supports one image or video'));return}setPrimaryFile(files[0]);setExtraPhotos([]);setStoryDesign(old=>({...old,imageTransform:undefined}));return}
  if(files.every(f=>f.type.startsWith('image/'))&&(!file||file.type.startsWith('image/'))){const all=[...galleryFiles,...files];if(all.length>MAX_POST_IMAGES)setError(t('Up to 10 photos per post'));setGalleryFiles(all.slice(0,MAX_POST_IMAGES));}
  else {if(postMasks.size){setError(t('Remove face masks before changing media type'));return}if(files.length>1){setError(t('Choose photos or one attachment'));return}setPrimaryFile(files[0]);setExtraPhotos([])}
 };
 const changeKind=(next:'post'|'story')=>{if((next==='post'&&storyDesign.faceMask)||(next==='story'&&postMasks.size)){setError(t('Remove face masks before changing media type'));return}if(next==='story'&&(extraPhotos.length>0||(file&&!/^(image|video)\//.test(file.type)))){setError(t('A story supports one image or video'));return}setKind(next);};
 const [preparedVideo,setPreparedVideo]=useState<PreparedVideo|null>(null);
 const [preparedFile,setPreparedFile]=useState<File|null>(null);
 const [mediaPreview,setMediaPreview]=useState<string|null>(null);
 const [previewBusy,setPreviewBusy]=useState(false);
 useEffect(()=>{
  if(page==='/social/create'&&file?.type.startsWith('image/')){
   const frame=requestAnimationFrame(()=>messageInput.current?.focus());
   return ()=>cancelAnimationFrame(frame);
  }
 },[page,file]);
 useEffect(()=>{
  let cancelled=false;
  const controller=new AbortController();
  let objectUrl:string|null=null;
  setMediaPreview(null);
  setPreparedFile(null);
  setPreparedVideo(null);
  if(!file){setPreviewBusy(false);return}
  setPreviewBusy(true);
  // Preview exactly the photo that will be uploaded. Direct previews of some
  // full-resolution Android camera files fail even when the server can process them.
  void (async()=>{
   try{
    if(file.type.startsWith('video/')){
     const video=await prepareVideo(file,kind==='story',controller.signal,undefined,restricted);
     if(cancelled)return;
     if(!video){setFile(null);setPreviewBusy(false);return}
     setPreparedVideo(video);setPreparedFile(file);setMediaPreview(restricted?video.url+'?profile='+encodeURIComponent(window.__VW_ACCOUNT_ID__||''):video.url);setPreviewBusy(false);return;
    }
    const prepared=await preparePhoto(file);
    if(cancelled)return;
    let preview:string;
    if(prepared.type.startsWith('image/')){
     // Compact JPEG as data URL avoids Android WebView/PWA blob URL rendering issues.
     preview=await new Promise<string>((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>typeof reader.result==='string'?resolve(reader.result):reject(Error('Preview could not be read'));
      reader.onerror=()=>reject(reader.error||Error('Preview could not be read'));
      reader.readAsDataURL(prepared);
     });
    }else{
     objectUrl=URL.createObjectURL(prepared);
     preview=objectUrl;
    }
    if(cancelled)return;
    setPreparedFile(prepared);
    setMediaPreview(preview);
    setPreviewBusy(false);
   }catch(error){
    if(cancelled)return;
    setError(t(file.type.startsWith('video/')?(error instanceof Error?error.message:'Video could not be processed. Please choose another one.'):'The photo could not be processed. Please choose another one.'));
    setPreviewBusy(false);
    setFile(null);
   }
  })();
  return ()=>{cancelled=true;controller.abort();if(objectUrl)URL.revokeObjectURL(objectUrl)};
 },[file,kind,restricted]);
 return {postMasks,setPostMask,visibility,setVisibility,kind,setKind,title,setTitle,content,setContent,link,setLink,setSharedLink,detailsOpen,setDetailsOpen,file,setFile,extraPhotos,galleryFiles,setGalleryFiles,chooseFiles,changeKind,storyDesign,setStoryDesign,adv,setAdv,aiGenerated,setAiGenerated,ageRating,setAgeRating,adProviderId,setAdProviderId,preparedFile,preparedVideo,mediaPreview,previewBusy,setPrimaryFile,setPreparedFile,setMediaPreview};
}
