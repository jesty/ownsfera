import {useState} from 'react';
import {preparePhoto} from '../media/prepare-photo';
import {uploadError} from '../media/upload-error';
import {api} from '../../api/client';
import {t} from '../../shared/i18n';
import type {Profile} from '../../model/types';
import type {PhotoEditTarget} from '../media/photo-editing-overlays';
type Props={profile:Profile|undefined;nick:string;setPhotoToEdit:(v:PhotoEditTarget|null)=>void;reload:()=>Promise<void>;setError:(v:string)=>void};
export function useAvatar({profile,nick,setPhotoToEdit,reload,setError}:Props){
 const [avatarSaving,setAvatarSaving]=useState(false);
 const saveAvatar=async(photo:File)=>{
  if(avatarSaving)return;
  setAvatarSaving(true);setError('');
  try{
   const prepared=await preparePhoto(photo);
   const response=await fetch('/api/social/media',{method:'POST',headers:{'Content-Type':prepared.type,'X-Ownsfera-Profile':window.__VW_ACCOUNT_ID__||''},body:prepared});
   const data=await response.json();
   if(!response.ok||data.kind!=='image')throw Error(uploadError(data.error||'Profile photo upload failed'));
   await api('profile','PUT',{nick:profile?.nick||nick,bio:profile?.bio||'',link:profile?.link||'',displayName:profile?.displayName||nick,avatar:data.url});
   setPhotoToEdit(null);
   await reload();
  }catch(e){setError((e as Error).message)}
  finally{setAvatarSaving(false)}
 };
 const selectAvatar=(photo:File|null)=>{
  if(!photo)return;
  if(!photo.type.startsWith('image/')){setError(t('Choose an image'));return}
  setPhotoToEdit({file:photo,target:'avatar'});
 };

 return {avatarSaving,saveAvatar,selectAvatar};
}
