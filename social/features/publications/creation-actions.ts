import {shareUrl,type SharePost} from '../../../src/shared/post-share';
import {t} from '../../shared/i18n';
import type {usePublicationDraft} from './use-publication-draft';
type Draft=Pick<ReturnType<typeof usePublicationDraft>,'setKind'|'setAdv'|'setAiGenerated'|'setAgeRating'|'setAdProviderId'|'setTitle'|'setContent'|'setLink'|'setFile'>;
type Props={draft:Draft;nav:(path:string)=>void;setSharePost:(v:SharePost|null)=>void;setError:(v:string)=>void;setAlreadyFollowingNotice:(v:boolean)=>void;clearFollowChoice:()=>void};
export function publicationCreationActions({draft,nav,setSharePost,setError,setAlreadyFollowingNotice,clearFollowChoice}:Props){
 const {setKind,setAdv,setAiGenerated,setAgeRating,setAdProviderId,setTitle,setContent,setLink,setFile}=draft;
 const openShare=async(entry:{title:string;link:string;image?:string|null})=>{
  const url=shareUrl(entry.link,location.origin);if(!url){setError(t('No shareable link'));return}
  const post:SharePost={title:entry.title.trim()||t('Post'),url,image:entry.image&&!entry.image.startsWith('/api/images/')?shareUrl(entry.image,location.origin):null};
  setSharePost(post);
 };
 const shareOnSecondWatch=(post:SharePost,kind:'post'|'story')=>{setSharePost(null);setKind(kind);setAdv(false);setAiGenerated(false);setAgeRating(undefined);setAdProviderId('');setTitle((/^\/social\/u\/[a-f0-9]{40}\/post\/[a-f0-9-]{36}$/.test(new URL(post.url).pathname)?'':post.title.slice(0,120)));setContent('');setFile(null);setLink(post.url);setAlreadyFollowingNotice(false);setError('');nav('/social/create')};
 const startPost=(type:'post'|'story')=>{setFile(null);setAdv(false);setAiGenerated(false);setAgeRating(undefined);setAdProviderId('');setTitle('');setContent('');setLink('');setKind(type);nav('/social/create')};


 const captureMedia=(type:'post'|'story',media:File)=>{setKind(type);setAdv(false);setAiGenerated(false);setAgeRating(undefined);setAdProviderId('');setTitle('');setContent('');setLink('');setFile(media);nav('/social/create')};
 const createFromChoice=(choice:{note:string;url:string},kind:'post'|'story'='post')=>{setKind(kind);setAdv(false);setAiGenerated(false);setAgeRating(undefined);setAdProviderId('');setTitle('');setContent(choice.note);setFile(null);setLink(choice.url);clearFollowChoice();nav('/social/create')};
 return {openShare,shareOnSecondWatch,startPost,captureMedia,createFromChoice};
}
