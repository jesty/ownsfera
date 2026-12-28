import {FlatIcon} from '../components/flat-icon';
import {PublicationOptions} from '../features/publications/publication-options';
import type {Circle,Visibility} from '../../src/shared/circles';
import React,{useEffect,useId,type RefObject,type FormEvent} from 'react';
import {AdvMedia,DisclosureBadges} from '../components/disclosure-badges';
import {StoryComposer,GalleryDraft} from '../publication-editor';
import type {FaceMask} from '../../src/shared/publication-design';
import {preparePhoto} from '../features/media/prepare-photo';
import LinkPreview from '../link-preview';
import {t} from '../shared/i18n';
import type {AdProvider} from '../model/types';
import type {usePublicationDraft} from '../features/publications/use-publication-draft';
type Props={editCircles:()=>void;circles?:Circle[];visibility?:Visibility;setVisibility?:(v:Visibility)=>void;draft:{postMasks?:Map<File,FaceMask>;setPostMask?:(photo:File,mask:FaceMask|undefined)=>void}&Pick<ReturnType<typeof usePublicationDraft>,'kind'|'changeKind'|'file'|'galleryFiles'|'ageRating'|'aiGenerated'|'adv'|'adProviderId'|'storyDesign'|'setStoryDesign'|'mediaPreview'|'setPrimaryFile'|'setGalleryFiles'|'previewBusy'|'preparedFile'|'setMediaPreview'|'setPreparedFile'|'setFile'|'content'|'setContent'|'link'|'setLink'|'detailsOpen'|'setDetailsOpen'|'title'|'setTitle'|'setAdv'|'setAiGenerated'|'setAgeRating'|'setAdProviderId'|'chooseFiles'>;adProviders:AdProvider[];working:boolean;submitPost:(e:FormEvent)=>Promise<void>;messageInput:RefObject<HTMLTextAreaElement|null>;cameraInput:RefObject<HTMLInputElement|null>;videoCameraInput:RefObject<HTMLInputElement|null>;libraryInput:RefObject<HTMLInputElement|null>;documentInput:RefObject<HTMLInputElement|null>;setPhotoToEdit:(v:{file:File;target:'post'|'gallery';index?:number})=>void;setError:(v:string)=>void};
export function ComposerPage({editCircles,circles,visibility,setVisibility,draft,adProviders,working,submitPost,messageInput,cameraInput,videoCameraInput,libraryInput,documentInput,setPhotoToEdit,setError}:Props){
 const {postMasks,setPostMask,kind,changeKind,file,galleryFiles,ageRating,aiGenerated,adv,adProviderId,storyDesign,setStoryDesign,mediaPreview,setPrimaryFile,setGalleryFiles,previewBusy,preparedFile,setMediaPreview,setPreparedFile,setFile,content,setContent,link,setLink,detailsOpen,setDetailsOpen,title,setTitle,setAdv,setAiGenerated,setAgeRating,setAdProviderId,chooseFiles}=draft;
 const detailsId=useId();
 const hasVideo=Boolean(file?.type.startsWith('video/'));
 const invalidPostMask=!!postMasks?.size&&(kind!=='post'||visibility?.kind!==undefined&&visibility.kind!=='public'||[...postMasks].some(([photo,mask])=>!galleryFiles.includes(photo)||!circles?.some(c=>c.id===mask.circleId)));
 const invalidMask=invalidPostMask||!!storyDesign.faceMask&&(kind!=='story'||!file?.type.startsWith('image/')||visibility?.kind!=='public'&&visibility!==undefined||!circles?.some(c=>c.id===storyDesign.faceMask?.circleId));
 const invalidAudience=visibility?.kind==='circles'&&(!visibility.circleIds.length||!circles||visibility.circleIds.some(id=>!circles.some(c=>c.id===id)));
 useEffect(()=>{
  if(visibility?.kind!=='circles'||!circles||!setVisibility)return;
  const circleIds=visibility.circleIds.filter(id=>circles.some(c=>c.id===id));
  if(circleIds.length!==visibility.circleIds.length)setVisibility({kind:'circles',circleIds});
 },[circles,visibility,setVisibility]);
 return <form className={'sw-form sw-card sw-publication-form'+(kind==='post'?' sw-post-composer':'')} onSubmit={e=>{if(invalidAudience||invalidMask){e.preventDefault();return}void submitPost(e)}}>
    <div className="sw-choice"><button type="button" className={kind==='post'?'selected':''} onClick={()=>changeKind('post')}>{t('Post')}</button><button type="button" className={kind==='story'?'selected':''} onClick={()=>changeKind('story')}>{t('Story')}</button></div>
    {kind==='story'?<StoryComposer circles={circles} publicAudience={!visibility||visibility.kind==='public'} badges={<DisclosureBadges age={ageRating} ai={aiGenerated} adv={adv||!!adProviderId}/>} link={link} design={storyDesign} onChange={setStoryDesign} file={file} preview={mediaPreview} onRemove={()=>{setPrimaryFile(null);setStoryDesign(old=>({...old,imageTransform:undefined}))}} t={t}/>:<AdvMedia age={file||galleryFiles.length?ageRating:undefined} ai={aiGenerated&&Boolean(file||galleryFiles.length)} adv={(adv||!!adProviderId)&&Boolean(file||galleryFiles.length)} visual={true}>{galleryFiles.length>0?<GalleryDraft masks={postMasks} onMask={setPostMask} circles={circles} publicAudience={!visibility||visibility.kind==='public'} files={galleryFiles} onChange={setGalleryFiles} onEdit={index=>setPhotoToEdit({file:galleryFiles[index],target:'gallery',index})} prepare={preparePhoto} t={t}/>:file&&<div className="sw-editor-preview">
     {previewBusy?<div className="sw-preview-loading" role="status">{t('Preparing attachment…')}</div>:preparedFile&&!preparedFile.type.startsWith('image/')&&!preparedFile.type.startsWith('video/')?<div className="sw-shared-document"><strong><svg className="sw-ui-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m21 11-9 9a6 6 0 0 1-8-8L14 2a4 4 0 0 1 6 6L10 18a2 2 0 0 1-3-3l9-9"/></svg> {preparedFile.name}</strong><span>{(preparedFile.size/1048576).toFixed(1)} MB</span></div>:mediaPreview&&(preparedFile?.type.startsWith('video/')?<video src={mediaPreview} controls playsInline preload="metadata"/>:<img src={mediaPreview} alt={t('Selected photo preview')} onError={()=>{setError(t('Unable to display this photo. Please select another image.'));setMediaPreview(null);setPreparedFile(null)}}/>)}
     <button type="button" className="sw-preview-remove" onClick={()=>setFile(null)} aria-label={t('Remove photo')} title={t('Remove photo')}><FlatIcon name="delete" size={19}/></button>
     {!previewBusy&&preparedFile?.type.startsWith('image/')&&<button type="button" className="sw-preview-edit" onClick={()=>setPhotoToEdit({file:preparedFile,target:'post'})} aria-label={t('Edit photo')} title={t('Edit photo')}><FlatIcon name="edit"/></button>}
    </div>}</AdvMedia>}

    <div className={"sw-camera-controls"+(kind==='post'?' sw-camera-controls-files':'')}>
     <input ref={cameraInput} className="sw-file-hidden" type="file" accept="image/*" capture="environment" aria-label={t('Take a photo')} onChange={e=>{chooseFiles(Array.from(e.target.files||[]));e.target.value=''}}/>
     <input ref={videoCameraInput} className="sw-file-hidden" type="file" accept="video/mp4,video/webm" capture="environment" onChange={e=>{chooseFiles(Array.from(e.target.files||[]));e.target.value=''}}/>
     <input ref={libraryInput} className="sw-file-hidden" type="file" multiple={kind==='post'} accept="image/*,video/*" aria-label={t('Gallery')} onChange={e=>{chooseFiles(Array.from(e.target.files||[]));e.target.value=''}}/>
     {kind==='post'&&<input ref={documentInput} className="sw-file-hidden" type="file" accept="application/pdf,text/plain,application/zip,.docx,.xlsx" aria-label={t('Files')} onChange={e=>{chooseFiles(Array.from(e.target.files||[]));e.target.value=''}}/>}
     <button type="button" className="sw-primary" onClick={()=>cameraInput.current?.click()} aria-label={t('Take a photo')} title={t('Take a photo')}><svg className="sw-ui-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 7h3l2-2h6l2 2h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z"/><circle cx="12" cy="13" r="3.5"/></svg> {t('Photo')}</button>
     <button type="button" className="sw-secondary" onClick={()=>videoCameraInput.current?.click()} aria-label={t('Record video')} title={t('Record video')}><svg className="sw-ui-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="2" y="5" width="14" height="14" rx="2"/><path d="m16 10 6-4v12l-6-4"/></svg> {t('Video')}</button>
     <button type="button" className="sw-secondary" onClick={()=>libraryInput.current?.click()}><svg aria-hidden="true" focusable="false" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m3 17 5.2-5.2a2 2 0 0 1 2.8 0L13 13.8l1.5-1.5a2 2 0 0 1 2.8 0L21 16"/></svg>{t('Gallery')}</button>
     {kind==='post'&&<button type="button" className="sw-secondary" onClick={()=>documentInput.current?.click()} aria-label={t('Files')} title={t('Files')}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m21 11-9 9a6 6 0 0 1-8-8L14 2a4 4 0 0 1 6 6L10 18a2 2 0 0 1-3-3l9-9"/></svg>{t('Files')}</button>}
    </div>
    <label className="sw-publication-message">{t('Your message')}<textarea ref={messageInput} value={content} maxLength={5000} rows={6} onChange={e=>setContent(e.target.value)} placeholder={t('What would you like to share?')}/></label>
    <button type="button" className="sw-publication-more-link" aria-expanded={detailsOpen} aria-controls={detailsId} onClick={()=>setDetailsOpen(!detailsOpen)}>{t(detailsOpen?'Less...':'More...')}</button>
    <div id={detailsId} className="sw-publication-details" hidden={!detailsOpen}>
    <label>{t('Link URL')}<input type="url" value={link} onChange={e=>setLink(e.target.value)} onInvalid={e=>{const input=e.currentTarget;setDetailsOpen(true);requestAnimationFrame(()=>input.focus())}} placeholder="https://…"/></label>
        {kind==='post'&&link&&<LinkPreview url={link} t={t}/>}
        <label>{t('Title')}<input maxLength={200} value={title} onChange={e=>setTitle(e.target.value)} placeholder={t('Optional title')}/></label>
        <PublicationOptions circles={circles} visibility={visibility} setVisibility={setVisibility} editCircles={editCircles} working={working} adv={adv} aiGenerated={aiGenerated} ageRating={ageRating} adProviderId={adProviderId} adProviders={adProviders} setAdv={setAdv} setAiGenerated={setAiGenerated} setAgeRating={setAgeRating} setAdProviderId={setAdProviderId}/>
    </div>
    <div className="sw-publication-actions">
     {kind==='story'&&previewBusy&&hasVideo&&<p role="status">{t('Preparing video…')}</p>}
     {invalidMask&&<p className="sw-hint">{t(invalidPostMask?'Choose a circle for each face mask on a public photo.':'Choose a circle for the face mask on a public photo story.')}</p>}
     {hasVideo&&<p className="sw-hint">{t('Videos up to 60 MB are automatically compressed to a maximum of 15 MB. Other files: up to 15 MB.')}</p>}
     {visibility&&visibility.kind!=='public'&&<p className="sw-hint">{t('Only your selected audience can read this publication.')}</p>}
     <button className="sw-primary sw-publication-publish" disabled={working||invalidAudience||invalidMask||previewBusy||(!!file&&!preparedFile)||(!title.trim()&&!content.trim()&&!file&&!link.trim()&&!(kind==='story'&&storyDesign.layers.some(l=>l.text.trim())))}>{working?t('Publishing…'):t('Publish')}</button>
    </div>
   </form>;
}
