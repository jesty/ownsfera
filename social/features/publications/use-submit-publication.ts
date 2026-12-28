import {publicVisibility,type Visibility} from '../../../src/shared/circles';
import type {FormEvent} from 'react';
import type {usePublicationDraft} from './use-publication-draft';
import {api} from '../../api/client';
import {t} from '../../shared/i18n';
import {preparePhoto} from '../media/prepare-photo';
import {uploadError} from '../media/upload-error';
import {defaultImageTransform,type FaceMask} from '../../../src/shared/publication-design';
type Args=Pick<ReturnType<typeof usePublicationDraft>,'kind'|'extraPhotos'|'file'|'storyDesign'|'previewBusy'|'preparedFile'|'preparedVideo'|'adv'|'aiGenerated'|'ageRating'|'adProviderId'|'title'|'content'|'link'|'setAdv'|'setAiGenerated'|'setAgeRating'|'setAdProviderId'|'setTitle'|'setContent'|'setLink'|'setFile'>&{postMasks?:Map<File,FaceMask>;visibility?:Visibility;setVisibility?:(v:Visibility)=>void;setAlreadyFollowingNotice:(v:boolean)=>void;setPublicationTab:(v:'post'|'story')=>void;nav:(path:string,mode?:'push'|'replace')=>void;doAction:(fn:()=>Promise<unknown>)=>Promise<void>};
export function useSubmitPublication({postMasks=new Map(),visibility=publicVisibility,setVisibility,kind,extraPhotos,file,storyDesign,previewBusy,preparedFile,preparedVideo,adv,aiGenerated,ageRating,adProviderId,title,content,link,setAdv,setAiGenerated,setAgeRating,setAdProviderId,setTitle,setContent,setLink,setFile,setAlreadyFollowingNotice,setPublicationTab,nav,doAction}:Args){
 const submitPost=async(e:FormEvent)=>{e.preventDefault();await doAction(async()=>{
  const restricted=visibility.kind!=='public';
  if(visibility.kind==='circles'&&!visibility.circleIds.length)throw Error(t('Choose at least one circle'));
  if(restricted&&adProviderId)throw Error(t('Private publications cannot use ad providers'));
  const masked=!!storyDesign.faceMask;
  if(masked&&(kind!=='story'||restricted||!file?.type.startsWith('image/')||!storyDesign.faceMask?.circleId))throw Error(t('Choose a circle for the face mask on a public photo story.'));
  const photos=file?[file,...extraPhotos]:[];
  const photoMasks=photos.flatMap((f,index)=>{const mask=postMasks.get(f);return mask?[{index,mask}]:[]});
  if(postMasks.size&&(kind!=='post'||restricted||photoMasks.length!==postMasks.size||photos.some(f=>!f.type.startsWith('image/'))||photoMasks.some(v=>!v.mask.circleId)))throw Error(t('Choose a circle for each face mask on a public photo.'));
  const uploadPath=restricted||masked?'/api/social/private-media':'/api/social/media';
  let media:string|null=null;let mediaKind:'image'|'video'|'file'='image';const images:string[]=[];let design=storyDesign;
  if(kind==='story')design={...design,linkTransform:link.trim()?(design.linkTransform||defaultImageTransform()):undefined};
  if(kind==='story'){if(extraPhotos.length||file&&!/^(image|video)\//.test(file.type))throw Error(t('A story supports one image or video'));if(file?.type.startsWith('video/'))design={...design,duration:preparedVideo?.duration};else design={...design,duration:undefined};}
  if(file){
   // Reuse the already-decoded and previewed media; never upload the raw camera file.
   if(previewBusy||!preparedFile)throw Error(t('Photo is being prepared. Please try again.'));
   if(file.type.startsWith('video/')){if(!preparedVideo)throw Error(t('Video is being prepared. Please try again.'));media=preparedVideo.url;mediaKind='video';}
   else {
   const prepared=preparedFile;
   if(prepared.size>15_000_000)throw Error(t('Photo or video exceeds 15 MB. Choose a smaller file.'));
   let res:Response;
   try{res=await fetch(postMasks.has(file)?'/api/social/private-media':uploadPath,{method:'POST',headers:{'Content-Type':prepared.type,'X-Ownsfera-Profile':window.__VW_ACCOUNT_ID__||''},body:prepared})}
   catch{throw Error(t('Upload failed. Check your connection and try again.'))}
   const data=await res.json().catch(()=>({error:t('Upload failed. Check your connection and try again.')}));
   if(!res.ok)throw Error(uploadError(data.error||t('Upload failed. Check your connection and try again.')));
   media=data.url;mediaKind=data.kind;
   if(mediaKind==='image'&&media)images.push(media);
   }
  }
  for(const photo of extraPhotos){const prepared=await preparePhoto(photo);if(prepared.size>15_000_000)throw Error(t('Photo or video exceeds 15 MB. Choose a smaller file.'));const res=await fetch(postMasks.has(photo)?'/api/social/private-media':uploadPath,{method:'POST',headers:{'Content-Type':prepared.type,'X-Ownsfera-Profile':window.__VW_ACCOUNT_ID__||''},body:prepared});const data=await res.json();if(!res.ok||data.kind!=='image')throw Error(uploadError(data.error||'Upload failed'));images.push(data.url)}
  await api('posts','POST',{...(restricted?{visibility}:{}),adv:adv||!!adProviderId,aiGenerated,ageRating:ageRating??null,adProviderId:adProviderId||null,type:kind,title,text:content,image:media,mediaKind,link:link||null,...(images.length>1?{images}:{}),...(photoMasks.length?{photoMasks}:{}),...(kind==='story'?{storyDesign:design}:{})});
  setVisibility?.(publicVisibility);setAdv(false);setAiGenerated(false);setAgeRating(undefined);setAdProviderId('');setTitle('');setContent('');setLink('');setFile(null);setAlreadyFollowingNotice(false);setPublicationTab(kind);nav('/social/me','replace');
 })};
 return submitPost;
}
