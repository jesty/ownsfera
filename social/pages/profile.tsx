import {FlatIcon} from '../components/flat-icon';
import React,{useEffect,useState,type RefObject} from 'react';
import {t,date} from '../shared/i18n';
import {profilePath,publicationDetailPath} from '../shared/navigation';
import {api} from '../api/client';
import {commentPolicy} from '../../src/shared/comment-policy';
import {ProfileLinksMenu} from '../features/profiles/profile-links-menu';
import {profileFeedLinks} from '../../src/shared/profile-links';
import {SocialCounters} from '../features/profiles/social-counters';
import type {useProfileDraft} from '../features/profiles/use-profile-draft';
import {storyExpired} from '../../src/shared/publication-placement';
import type {Post} from '../model/types';
import type {SocialState} from '../model/types';
import {AdvMedia} from '../components/disclosure-badges';
import {Img} from '../components/image';
import {StoryArt,Gallery} from '../publication-editor';
import LinkPreview from '../link-preview';
import {ReactionButton} from '../interactions';
import {CommentButton,type CommentTarget} from '../comments';
import {PublicationVisibilityControl} from '../features/publications/visibility-control';
import {ShareButton} from '../features/sharing/share-dialog';

type Props={
 state:SocialState;
 draft:ReturnType<typeof useProfileDraft>;
 avatarInput:RefObject<HTMLInputElement|null>;
 setShowProfileQr:(v:boolean)=>void;
 reload:()=>Promise<void>;
 doAction:(fn:()=>Promise<unknown>)=>Promise<void>;
 working:boolean;
 setCreatePicker:(v:boolean)=>void;
 onEdit:(post:Post)=>void;
 nav:(path:string)=>void;
 commentCounts:Record<string,number>;
 setCommentTarget:(v:CommentTarget)=>void;
 openShare:(entry:{title:string;link:string;image?:string|null})=>Promise<void>;
};
export function ProfilePage({state,draft,avatarInput,setShowProfileQr,reload,doAction,working,setCreatePicker,nav,onEdit,commentCounts,setCommentTarget,openShare}:Props){
 const {nick,setNick,bio,setBio,homepage,setHomepage,editingProfile,setEditingProfile,profileCommentDraft,setProfileCommentDraft,publicationTab,setPublicationTab,myPublications:active}=draft;
 const [archive,setArchive]=useState<{owner:string;posts:Post[];next:string|null;loading:boolean}>({owner:'',posts:[],next:null,loading:true});
 const [archiveError,setArchiveError]=useState(false);
 const owner=state.publicUrl;
 useEffect(()=>{
  if(publicationTab!=='story')return;
  let cancelled=false;setArchive({owner,posts:[],next:null,loading:true});setArchiveError(false);
  api('stories/archive').then((page:{posts:Post[];next:string|null})=>{if(!cancelled)setArchive({owner,...page,loading:false})}).catch(()=>{if(!cancelled){setArchiveError(true);setArchive({owner,posts:[],next:null,loading:false})}});
  return ()=>{cancelled=true};
 },[owner,publicationTab,active.length]);
 const ownArchive=archive.owner===owner&&publicationTab==='story'?archive.posts:[];
 const myPublications=[...new Map([...active,...ownArchive].map(p=>[p.id,p])).values()];
 const archived=(p:Post)=>!!p.archivedAt||storyExpired(p);
 const loadMore=async()=>{if(!archive.next||archive.loading)return;const cursor=archive.next;setArchive(a=>({...a,loading:true}));try{const page=await api('stories/archive?cursor='+encodeURIComponent(cursor)) as {posts:Post[];next:string|null};setArchive(a=>a.owner===owner&&a.next===cursor?{owner,posts:[...a.posts,...page.posts],next:page.next,loading:false}:a)}catch{setArchiveError(true);setArchive(a=>a.owner===owner?{...a,loading:false}:a)}};

 return <>
    <section className="sw-card sw-feed-profile-header">
     <div className="sw-feed-profile-top">
      <button type="button" className="sw-feed-profile-avatar sw-avatar-button" aria-label={t('Change profile photo')} title={t('Change profile photo')} onClick={()=>avatarInput.current?.click()}>{state.profile.avatar?<img src={state.profile.avatar} alt={t('Profile photo')}/>:state.profile.nick.slice(0,2).toUpperCase()}</button>
      <div className="sw-feed-profile-identity"><h1>{state.profile.nick}</h1></div>
      <ProfileLinksMenu>
       <a href={profilePath(state.publicUrl)}>{t('Public profile')}</a>
       <button type="button" aria-expanded={editingProfile} onClick={()=>{if(!editingProfile)setProfileCommentDraft(commentPolicy(state.commentPolicy));setEditingProfile(v=>!v)}}>{t('Edit')}</button>
       <button type="button" onClick={()=>setShowProfileQr(true)}>{t('QRcode')}</button>
       {profileFeedLinks(state.publicUrl).map(link=><a key={link.label} href={link.href} target="_blank" rel="noopener noreferrer">{t(link.label)}</a>)}
      </ProfileLinksMenu>
     </div>
     {state.profile.bio&&<p className="sw-feed-profile-bio">{state.profile.bio}</p>}
    </section>
    <SocialCounters key={state.publicUrl} initial={state.stats} refresh={reload}/>
    {editingProfile&&<form className="sw-form sw-card sw-profile-editor" onSubmit={e=>{e.preventDefault();void doAction(async()=>{await api('profile','PUT',{nick,bio,link:homepage,displayName:nick});const current=commentPolicy(state.commentPolicy);if(current.disabled!==profileCommentDraft.disabled||current.anonymousBlocked!==profileCommentDraft.anonymousBlocked||!!current.reactionsDisabled!==!!profileCommentDraft.reactionsDisabled)await api('comment-policy','PUT',profileCommentDraft);setEditingProfile(false)})}}>
      <h2>{t('Edit profile')}</h2><button className="sw-secondary" type="button" onClick={()=>avatarInput.current?.click()}>{t('Choose profile photo')}</button><label>{t('Nickname')}<input value={nick} maxLength={60} onChange={e=>setNick(e.target.value)} required/></label><label>{t('Biography')}<textarea rows={3} value={bio} maxLength={500} onChange={e=>setBio(e.target.value)}/></label><label>{t('Website')}<input type="url" value={homepage} onChange={e=>setHomepage(e.target.value)}/></label><fieldset className="sw-comment-settings sw-profile-comment-settings"><legend>{t('Interactions')}</legend><label><input type="checkbox" checked={!!profileCommentDraft.disabled} disabled={working} onChange={e=>setProfileCommentDraft(d=>({...d,disabled:e.target.checked}))}/>{t('Disable comments')}</label><label><input type="checkbox" checked={!!profileCommentDraft.anonymousBlocked} disabled={working} onChange={e=>setProfileCommentDraft(d=>({...d,anonymousBlocked:e.target.checked}))}/>{t('Block anonymous comments')}</label><label><input type="checkbox" checked={!!profileCommentDraft.reactionsDisabled} disabled={working} onChange={e=>setProfileCommentDraft(d=>({...d,reactionsDisabled:e.target.checked}))}/>{t('Disable reactions')}</label><p>{t('Applies to all your posts and stories')}</p></fieldset><div className="sw-profile-editor-actions"><button type="button" className="sw-secondary" onClick={()=>{setNick(state.profile.nick);setBio(state.profile.bio);setHomepage(state.profile.link);setEditingProfile(false)}}>{t('Cancel')}</button><button className="sw-primary" disabled={working}>{t('Save profile')}</button></div>
    </form>}
    {!myPublications.length&&(publicationTab!=='story'||!archive.loading)&&<div className="sw-row-between"><h2>{t('Your publications')}</h2><button type="button" className="sw-primary" onClick={()=>setCreatePicker(true)}><svg className="sw-ui-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg> {t('Create')}</button></div>}
    {<div className="sw-profile-publication-tabs" role="group" aria-label={t('Your publications')}><button type="button" className={publicationTab==='post'?'selected':''} aria-pressed={publicationTab==='post'} onClick={()=>setPublicationTab('post')}>{t('Posts')}</button><button type="button" className={publicationTab==='story'?'selected':''} aria-pressed={publicationTab==='story'} onClick={()=>setPublicationTab('story')}>{t('Stories')}</button></div>}
    {!myPublications.length&&(publicationTab!=='story'||!archive.loading)&&<p className="sw-empty">{t(publicationTab==='story'?'No stories yet':'No posts yet')}</p>}
    {myPublications.map(p=><article className="sw-my-post sw-card sw-click-post" key={p.id} onClick={e=>{if(archived(p)||(e.target as HTMLElement).closest("button,a,video,input,textarea"))return;const path=publicationDetailPath(new URL("post/"+p.id,state.publicUrl).href);if(path)nav(path)}}>{p.title.trim()&&<h3>{archived(p)?p.title:<a className="sw-post-detail-link" href={publicationDetailPath(new URL('post/'+p.id,state.publicUrl).href)||new URL('post/'+p.id,state.publicUrl).href} onClick={e=>{const path=publicationDetailPath(new URL('post/'+p.id,state.publicUrl).href);if(path&&!e.metaKey&&!e.ctrlKey){e.preventDefault();nav(path)}}}>{p.title}</a>}</h3>}<AdvMedia age={p.ageRating} ai={p.aiGenerated} adv={p.adv} visual={Boolean(p.storyDesign||p.images?.length||p.image&&p.mediaKind!=='file')}>{p.storyDesign?<StoryArt design={p.storyDesign} link={p.link} src={p.image} video={p.mediaKind==='video'}/>:p.images?.length?<Gallery images={p.images} t={t}/>:p.image&&(p.mediaKind==='file'?<a className="sw-attachment-link" href={p.image} target="_blank" rel="noopener noreferrer"><svg className="sw-ui-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m21 11-9 9a6 6 0 0 1-8-8L14 2a4 4 0 0 1 6 6L10 18a2 2 0 0 1-3-3l9-9"/></svg> {t('Download attachment')}</a>:p.mediaKind==='video'?<video className="sw-video" src={p.image} controls preload="metadata"/>:<Img src={p.image} alt={p.title||'Photo'} wide/>)}</AdvMedia><p>{p.text}</p>{p.link&&!p.storyDesign?.linkTransform&&<LinkPreview url={p.link} t={t}/>}<div className="sw-read-action" style={{flexWrap:'wrap',alignItems:'center',justifyContent:'flex-start',gap:6}}>{!archived(p)&&(!p.visibility||p.visibility.kind==='public')&&<>{!window.__VW_GUEST_MODE__&&<ReactionButton post={new URL('post/'+p.id,state.publicUrl).href} api={api} t={t}/>}<CommentButton t={t} count={commentCounts[new URL('post/'+p.id,state.publicUrl).href]} onClick={()=>setCommentTarget({post:new URL('post/'+p.id,state.publicUrl).href,readOnly:false,title:p.title})}/><ShareButton onClick={()=>void openShare({title:p.title||p.text.slice(0,90)||t(p.type==='story'?'Story':'Post'),link:new URL('post/'+encodeURIComponent(p.id),state.publicUrl).href,image:p.image})}/></>}{!archived(p)&&state.circles&&<PublicationVisibilityControl post={p} circles={state.circles} reload={reload} disabled={working}/>}{!archived(p)&&<button type="button" className="sw-share-button" aria-label={t('Edit publication')} title={t('Edit publication')} onClick={e=>{e.stopPropagation();onEdit(p)}}><FlatIcon name="pencil" size={19}/></button>}<button type="button" className="sw-share-button" aria-label={t('Delete')} title={t('Delete')} onClick={()=>{if(window.confirm(t('Delete this publication?')))void doAction(async()=>{await api('posts/'+p.id,'DELETE');setArchive(a=>({...a,posts:a.posts.filter(item=>item.id!==p.id)}))})}}><FlatIcon name="delete" size={19}/></button><div style={{flexBasis:'100%',textAlign:'right'}}><span className="sw-tag">{p.type==='story'&&<>{t('Story')} · </>}{date(p.createdAt)}{p.editedAt&&' (edited)'}</span></div></div></article>)}
    {publicationTab==='story'&&archiveError&&<p role="alert">{t('Unable to load stories')}</p>}
    {publicationTab==='story'&&archive.owner===owner&&archive.next&&<button type="button" className="sw-secondary" disabled={archive.loading} onClick={()=>void loadMore()}>{t('Load more')}</button>}
   </>;
}
