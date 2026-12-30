import {PageStatus} from './app/page-status';
import {useOwnProfiles} from './features/profiles/use-own-profiles';
import {mutationAction} from './app/mutation-action';
import {photoApplyAction} from './features/media/photo-apply-action';
import {useTimelineScope} from './features/feed/use-timeline-scope';
import {algorithmActions} from './features/feed/algorithm-actions';
import {useMarkSeen} from './features/stories/use-mark-seen';
import {publicationCreationActions} from './features/publications/creation-actions';
import {useAvatar} from './features/profiles/use-avatar';
import {usePublicationInteractions} from './features/publications/use-publication-interactions';
import {BookmarksPage} from './pages/bookmarks';
import {usePwaStartup,useSharedComposer} from './hooks/use-pwa-sharing';
import {SharingOverlays} from './app/sharing-overlays';
import {PublicationOverlays} from './app/publication-overlays';
import {CreatePicker} from './app/create-picker';
import {PhotoEditingOverlays,type PhotoEditTarget} from './features/media/photo-editing-overlays';
import {FollowedPage} from './pages/followed';
import {AppHeader} from './app/header';
import {TimelinePage} from './pages/timeline';
import {CircleSettings} from './features/circles/settings';
import {ProfilePage} from './pages/profile';
import {ComposerPage} from './pages/composer';
import {FollowPage} from './pages/follow';
import {PreferencesPage} from './pages/preferences';
import {AlgorithmPage} from './pages/algorithm';
import {useSubmitPublication} from './features/publications/use-submit-publication';
import {useFollowLink} from './features/sources/use-follow-link';
import {useSocialSession} from './features/session/use-social-session';
import {useTimeline} from './features/feed/use-timeline';
import {useNavigation,sectionForPage,messagePeerFromSearch} from './hooks/use-navigation';
import {useOverlayDismissal} from './hooks/use-overlay-dismissal';
import {usePushPreferences} from './features/notifications/use-push-preferences';
import {useBlacklistEditable} from './features/sources/use-blacklist-editable';
import {useProfileDraft} from './features/profiles/use-profile-draft';
import {usePublicationDraft} from './features/publications/use-publication-draft';
import {PublicationDetail} from './features/publications/publication-detail';
import {PublicationEditor} from './features/publications/publication-editor';
import {AdSensePlatformSettings,AdvertisingSettings} from './features/advertising/settings';
import {FederationKeySettings} from './features/federation/key-settings';
import {PublicStories} from './features/stories/story-viewer';
import {useBookmarks} from './features/bookmarks/use-bookmarks';
import {BookmarkButton} from './features/bookmarks/bookmark-button';
import {useTheme} from './hooks/use-theme';
import {useDemoSession} from './hooks/use-demo-session';
import {useMenuViewport} from './hooks/use-menu-viewport';
import {useNetworkStatus} from './hooks/use-network-status';
import type {Entry,Feed,SocialState} from './model/types';
import {t} from './shared/i18n';
import {route,feedFromPath,publicationDetailPath} from './shared/navigation';
import {api} from './api/client';
import {profileFollowAction} from './features/profiles/profile-follow-actions';
import {Messages,MessageIcon,useMessageStatus} from './messages';
import {PushControls} from './push-settings';
import {Notifications} from './interactions';
import React,{useState,useEffect,useMemo,useRef} from 'react';
import {createRoot} from 'react-dom/client';
import {ProfileQr,QrScanner} from './qr-tools';
import Devices from './devices';
import SystemHealth from './system-health';
import FamilySettings from './family-settings';
import Blacklist from './blacklist';
import type {SharePost} from '../src/shared/post-share';
import {normalizeAlgorithm} from '../src/shared/feed-algorithm';

export function App(){
 const [state,setState]=useState<SocialState|null>(null);
 const {bookmarks,bookmarkBusy,bookmarkError,setBookmarkError,loadBookmarks,changeBookmark}=useBookmarks();
 const postBookmark=(item:Entry,feedSlug?:string)=><BookmarkButton saved={bookmarks.some(b=>b.kind==='post'&&b.url===item.link)} busy={bookmarkBusy} onClick={()=>void changeBookmark('post',item.link,{url:item.link,itemId:item.id,feedSlug})}/>;

 const [loading,setLoading]=useState(true),[error,setError]=useState(''),[offline,setOffline]=useState(false);
 const [page,setPage]=useState(route());
 const [messagePeer,setMessagePeer]=useState<string|undefined>(()=>messagePeerFromSearch(location.search));
 const messageStatus=useMessageStatus(api,window.__VW_ACCOUNT_ID__||'',!window.__VW_GUEST_MODE__&&!window.__VW_DEMO__);
 const [menu,setMenu]=useState(false);
 const globalMenuRef=useRef<HTMLElement>(null);
 useMenuViewport(menu,globalMenuRef);
 const remaining=useDemoSession();
 const [notificationUnread,setNotificationUnread]=useState<number|null>(null);
 const {pushSettings,setPushSettings,pushBusy,changePush}=usePushPreferences(setError);
 const [publicationMenuOpen,setPublicationMenuOpen]=useState(false);
 const ownProfiles=useOwnProfiles(menu);
 const [darkMode,setDarkMode]=useTheme();
 const [activeFeed,setActiveFeed]=useState<string|null>(feedFromPath(route()));
 const [viewer,setViewer]=useState<{feeds:Feed[];start:number}|null>(null);
 const {visibleCount,setVisibleCount,newPosts,setNewPosts,baseline,pageBusy,setPageBusy,pageRequest,scrollingPages,scopeVersion,timelineEnd,refreshTimeline,loadMore}=useTimelineScope(activeFeed,page);
 const [createPicker,setCreatePicker]=useState(false);
 const [sharePost,setSharePost]=useState<SharePost|null>(null);
 const [chatShare,setChatShare]=useState<SharePost|null>(null);
 const [showProfileQr,setShowProfileQr]=useState(false);
 const [showScanner,setShowScanner]=useState(false);
 const quickCameraInput=useRef<HTMLInputElement|null>(null);
 const quickVideoInput=useRef<HTMLInputElement|null>(null);
 const videoCameraInput=useRef<HTMLInputElement|null>(null);
 const [cameraPicker,setCameraPicker]=useState(false);
 const menuTrigger=useRef<HTMLButtonElement>(null),cameraTrigger=useRef<HTMLButtonElement>(null),cameraMenu=useRef<HTMLDivElement>(null),createTrigger=useRef<HTMLButtonElement>(null),createDialog=useRef<HTMLDivElement>(null);
 useOverlayDismissal({menu,cameraPicker,createPicker,globalMenuRef,menuTrigger,cameraMenu,cameraTrigger,createDialog,createTrigger,setMenu,setCameraPicker,setCreatePicker});
 const avatarInput=useRef<HTMLInputElement|null>(null);
 const messageInput=useRef<HTMLTextAreaElement|null>(null);
 const [photoToEdit,setPhotoToEdit]=useState<PhotoEditTarget|null>(null);
 const cameraInput=useRef<HTMLInputElement|null>(null);
 const libraryInput=useRef<HTMLInputElement|null>(null);
 const documentInput=useRef<HTMLInputElement|null>(null);
 const {postMasks,setPostMask,visibility,setVisibility,kind,setKind,title,setTitle,content,setContent,link,setLink,setSharedLink,detailsOpen,setDetailsOpen,file,setFile,extraPhotos,galleryFiles,setGalleryFiles,chooseFiles,changeKind,storyDesign,setStoryDesign,adv,setAdv,aiGenerated,setAiGenerated,ageRating,setAgeRating,adProviderId,setAdProviderId,preparedFile,preparedVideo,mediaPreview,previewBusy,setPrimaryFile,setPreparedFile,setMediaPreview}=usePublicationDraft(page,messageInput,setError);
 const {nick,setNick,bio,setBio,homepage,setHomepage,editingProfile,setEditingProfile,profileCommentDraft,setProfileCommentDraft,publicationTab,setPublicationTab,myPublications}=useProfileDraft(state);
 const [url,setUrl]=useState(''),[sourceName,setSourceName]=useState('');
 const [candidates,setCandidates]=useState<{url:string;name:string}[]>([]);
 const [sharedChoice,setSharedChoice]=useState<{url:string;note:string;reason:'multiple'|'uncertain'}|null>(null);
 const [alreadyFollowingNotice,setAlreadyFollowingNotice]=useState(false);
 const [working,setWorking]=useState(false);
 const blacklistEditable=useBlacklistEditable(page);
 const algorithm=useMemo(()=>normalizeAlgorithm(state?.algorithm),[state?.algorithm]);
 const nav=useNavigation({setPage,setActiveFeed,setViewer,setMenu,setCreatePicker,setCameraPicker});
 const {openShare,shareOnOwnsfera,startPost,captureMedia,createFromChoice}=publicationCreationActions({draft:{setKind,setAdv,setAiGenerated,setAgeRating,setAdProviderId,setTitle,setContent,setLink:setSharedLink,setFile},nav,setSharePost,setError,setAlreadyFollowingNotice,clearFollowChoice:()=>{setSharedChoice(null);setCandidates([])}});

 const {reload,sessionSeen,clearPrivateCache}=useSocialSession({activeFeed,baseline,scrollingPages,setNewPosts,setState,setNotificationUnread,setNick,setBio,setHomepage,setOffline,setError,setLoading,setPushSettings,page,working});
 usePwaStartup(setError);

 const followLink=useFollowLink({page,nav,reload,setCandidates,setSharedChoice,setError,setAlreadyFollowingNotice,setUrl,setWorking,setKind,setAdv,setAiGenerated,setAgeRating,setAdProviderId,setTitle,setContent,setFile,setLink:setSharedLink,setSourceName});

 useSharedComposer(page,{setKind,setAdv,setAiGenerated,setAgeRating,setAdProviderId,setTitle,setContent,setLink:setSharedLink,setFile},setError);

 useNetworkStatus(reload,setOffline);
 const {commentTarget,setCommentTarget,commentCounts,setCommentCounts,editTarget,setEditTarget,reactionButton,commentButton,ownMenu}=usePublicationInteractions({state,setState,setViewer,reload});
 const doAction=mutationAction({working,setWorking,setError,reload});
 useEffect(()=>{if(viewer?.feeds.some(feed=>feed.items.some(item=>item.restricted&&!state?.feeds.some(current=>current.slug===feed.slug&&current.items.some(i=>i.link===item.link)))))setViewer(null)},[state,viewer]);
 const {feeds,stories,timeline,hasMore,loadNext,autoMarkRead}=useTimeline({state,setState,activeFeed,algorithm,page,pageRequest,scrollingPages,scopeVersion,setPageBusy,setVisibleCount,visibleCount,pageBusy,timelineEnd,reload,setError});
 const {saveAlgorithm,updateAlgorithm,setPriority}=algorithmActions(algorithm,doAction);
 const switchFeed=(slug:string)=>{nav('/social/f/'+encodeURIComponent(slug))};
 const markSeen=useMarkSeen(sessionSeen,setState,setError);
 const {avatarSaving,saveAvatar,selectAvatar}=useAvatar({profile:state?.profile,nick,setPhotoToEdit,reload,setError});
 const submitPost=useSubmitPublication({postMasks,visibility,setVisibility,kind,extraPhotos,file,storyDesign,previewBusy,preparedFile,preparedVideo,adv,aiGenerated,ageRating,adProviderId,title,content,link,setAdv,setAiGenerated,setAgeRating,setAdProviderId,setTitle,setContent,setLink:setSharedLink,setFile,setAlreadyFollowingNotice,setPublicationTab,nav,doAction});
 const section=sectionForPage(page);
 const openMessages=(peer?:string)=>{setMessagePeer(peer);nav('/social/messages')};
 if(section==='messages')return messageStatus?.available?<Messages key={messagePeer||'inbox'} api={api} t={t} profile={new URL('/social/u/'+(window.__VW_ACCOUNT_ID__||'').slice(2)+'/',location.origin).href} revision={messageStatus.revision} initialPeer={messagePeer} close={()=>nav('/social')}/>:<main className="sw-social-main"><button className="sw-secondary" onClick={()=>nav('/social')}>{t('Back')}</button><p>{t(window.__VW_DEMO__||window.__VW_GUEST_MODE__||messageStatus&&!messageStatus.available?'Messaging unavailable':'Loading…')}</p></main>;
 return <div className={'sw-social-shell'+(section==='create'&&kind==='post'?' sw-post-editor-page':'')}>
  <AppHeader section={section} activeFeed={activeFeed} nav={nav} menu={menu} setMenu={setMenu} cameraPicker={cameraPicker} setCameraPicker={setCameraPicker} createPicker={createPicker} setCreatePicker={setCreatePicker} remaining={remaining} cameraTrigger={cameraTrigger} createTrigger={createTrigger} messageStatus={messageStatus} openMessages={openMessages} unreadNotifications={(messageStatus?.interactions??notificationUnread??state?.notificationUnread??0)+(messageStatus?.unread||0)} openNotifications={()=>{setNotificationUnread(null);nav('/social/notifications')}} quickCameraInput={quickCameraInput} quickVideoInput={quickVideoInput} captureMedia={captureMedia} cameraMenu={cameraMenu} menuTrigger={menuTrigger} globalMenuRef={globalMenuRef} ownProfiles={ownProfiles} openBookmarks={()=>{nav('/social/bookmarks');void loadBookmarks().catch(e=>setBookmarkError(e.message))}} darkMode={darkMode} setDarkMode={setDarkMode} signOut={async()=>{if(window.confirm(t('Sign out?'))){const response=await fetch('/api/logout',{method:'POST'});if(!response.ok){setError(t('Sign out failed'));return}clearPrivateCache();window.location.href='/'}}}/>
  <main className={"sw-social-main"+(section==='post'?' sw-post-detail-page':'')}>
  {section==='notifications'&&messageStatus?.available&&<button className="sw-card sw-dm-notice" onClick={()=>openMessages()}><MessageIcon/><span>{t('Messages')}</span><strong>{messageStatus.unread}</strong></button>}
  {section==='notifications'&&<Notifications api={api} t={t} onUnread={setNotificationUnread} openPost={post=>{const path=publicationDetailPath(post);if(path)nav(path)}}/>}
   <PageStatus section={section} error={error} offline={offline} loading={loading} setError={setError}/>
   {state&&section==='post'&&<PublicationDetail page={page} revision={state.posts.find(p=>p.id===page.split('/').at(-1))?.editedAt} renderBookmark={postBookmark} profile={state.publicUrl} onEdit={id=>{const post=state.posts.find(p=>p.id===id);if(post)setEditTarget(post)}} onCount={(post,count)=>setCommentCounts(old=>({...old,[post]:count}))}/>}
   {bookmarkError&&<p role="alert" className="sw-error">{bookmarkError}<button onClick={()=>setBookmarkError('')}>×</button></p>}
   {section==='bookmarks'&&<BookmarksPage bookmarks={bookmarks} bookmarkBusy={bookmarkBusy} changeBookmark={changeBookmark} feeds={state?.feeds||[]} nav={nav}/>}
   {state&&section==='timeline'&&<TimelinePage onFollowChange={profileFollowAction(doAction,nav,url=>window.location.replace(url))} state={state} activeFeed={activeFeed} feeds={feeds} stories={stories} timeline={timeline} algorithm={algorithm} working={working} pushBusy={pushBusy} pushSettings={pushSettings} setPriority={setPriority} changePush={changePush} messagingAvailable={!!messageStatus?.available} openMessages={openMessages} nav={nav} setViewer={setViewer} switchFeed={switchFeed} newPosts={newPosts} refreshTimeline={()=>refreshTimeline(reload)} visibleCount={visibleCount} hasMore={hasMore} timelineEnd={timelineEnd} pageBusy={pageBusy} loadMore={()=>loadMore(timeline.length,loadNext)} readingPaused={!!editTarget||!!viewer||!!sharePost||menu||!!commentTarget||publicationMenuOpen} autoMarkRead={autoMarkRead} ownMenu={ownMenu} setPublicationMenuOpen={setPublicationMenuOpen} openShare={openShare} postBookmark={postBookmark} reactionButton={reactionButton} commentButton={commentButton}/>}
   {section==='create'&&alreadyFollowingNotice&&<div className="sw-info-note" role="status"><span>ℹ️</span><p>{t('You already follow this feed. To avoid a duplicate, we opened a new post with the shared link instead.')}</p><button type="button" onClick={()=>setAlreadyFollowingNotice(false)} aria-label={t('Dismiss')}>✕</button></div>}
   {state&&section==='create'&&<ComposerPage editCircles={()=>nav('/social/create/circles')} circles={state.circles} visibility={visibility} setVisibility={setVisibility} draft={{postMasks,setPostMask,kind,changeKind,file,galleryFiles,ageRating,aiGenerated,adv,adProviderId,storyDesign,setStoryDesign,mediaPreview,setPrimaryFile,setGalleryFiles,previewBusy,preparedFile,setMediaPreview,setPreparedFile,setFile,content,setContent,link,setLink,detailsOpen,setDetailsOpen,title,setTitle,setAdv,setAiGenerated,setAgeRating,setAdProviderId,chooseFiles}} adProviders={state.adProviders||[]} working={working} submitPost={submitPost} messageInput={messageInput} cameraInput={cameraInput} videoCameraInput={videoCameraInput} libraryInput={libraryInput} documentInput={documentInput} setPhotoToEdit={setPhotoToEdit} setError={setError}/>}
   {state&&section==='circles'&&state.circles&&<CircleSettings circles={state.circles} working={working} action={doAction}/>}
   {state&&section==='follow'&&<FollowPage url={url} setUrl={setUrl} sourceName={sourceName} setSourceName={setSourceName} candidates={candidates} setCandidates={setCandidates} sharedChoice={sharedChoice} setSharedChoice={setSharedChoice} working={working} followLink={followLink} doAction={doAction} nav={nav} createPost={createFromChoice}/>}
   {state&&section==='me'&&<ProfilePage state={state} draft={{nick,setNick,bio,setBio,homepage,setHomepage,editingProfile,setEditingProfile,profileCommentDraft,setProfileCommentDraft,publicationTab,setPublicationTab,myPublications}} avatarInput={avatarInput} setShowProfileQr={setShowProfileQr} reload={reload} doAction={doAction} working={working} setCreatePicker={setCreatePicker} nav={nav} onEdit={setEditTarget} commentCounts={commentCounts} setCommentTarget={setCommentTarget} openShare={openShare}/>}
   {section==='preferences'&&<PreferencesPage nav={nav}/>}
   {section==='health'&&((window as Window & {__VW_INSTANCE_ADMIN__?:boolean}).__VW_INSTANCE_ADMIN__?<><SystemHealth t={t}/><FederationKeySettings admin/></>:<p role="alert">{t('Instance administrator required')}</p>)}
   {section==='federation'&&!window.__VW_DEMO__&&!window.__VW_GUEST_MODE__&&<FederationKeySettings key={window.__VW_ACCOUNT_ID__}/>}
   {section==='devices'&&!window.__VW_RESTRICTED__&&<Devices t={t}/>}
   {section==='family'&&<FamilySettings t={t}/>}
   {section==='push-settings'&&!window.__VW_GUEST_MODE__&&<PushControls api={api} t={t} settings={pushSettings} onChange={setPushSettings}/>}
   {section==='blacklist'&&<Blacklist t={t}/>}
   {state&&section==='advertising'&&<>{state.canManageAds&&<AdSensePlatformSettings refresh={reload}/>}<AdvertisingSettings providers={state.adProviders||[]} profileProvider={state.profileAdProviderId} enabled={!!state.adsEnabled} refresh={reload}/></>}
   {state&&section==='algorithm'&&<AlgorithmPage algorithm={algorithm} working={working} nav={nav} updateAlgorithm={updateAlgorithm} saveAlgorithm={saveAlgorithm}/>}
   {state&&section==='settings'&&<FollowedPage state={state} algorithm={algorithm} pushSettings={pushSettings} working={working} pushBusy={pushBusy} blacklistEditable={blacklistEditable} changePush={changePush} setPriority={setPriority} doAction={doAction}/>}
  </main>
  {editTarget&&<PublicationEditor key={editTarget.id} post={editTarget} circles={state?.circles} onClose={()=>setEditTarget(null)} onSaved={reload}/>}
  <PhotoEditingOverlays avatarInput={avatarInput} selectAvatar={selectAvatar} photoToEdit={photoToEdit} avatarSaving={avatarSaving} cancel={()=>setPhotoToEdit(null)} apply={photoApplyAction({photoToEdit,saveAvatar,galleryFiles,setGalleryFiles,setPhotoToEdit,setPrimaryFile,messageInput})}/>
  {showProfileQr&&state&&<ProfileQr url={state.publicUrl} onClose={()=>setShowProfileQr(false)} t={t}/>}
  {showScanner&&<QrScanner onClose={()=>setShowScanner(false)} onFollow={link=>{setShowScanner(false);nav('/social/follow?add='+encodeURIComponent(link))}} t={t}/>}
  {createPicker&&<CreatePicker dialogRef={createDialog} close={()=>setCreatePicker(false)} startPost={startPost} follow={()=>nav('/social/follow')} scan={()=>{setCreatePicker(false);setShowScanner(true)}}/>}
  <SharingOverlays sharePost={sharePost} chatShare={chatShare} messagingAvailable={!!messageStatus?.available} familyOnly={!!messageStatus?.familyOnly} closeShare={()=>setSharePost(null)} closeChat={()=>setChatShare(null)} create={shareOnOwnsfera} shareToChat={post=>{setChatShare(post);setSharePost(null)}} onSent={peer=>{setChatShare(null);openMessages(peer)}}/>
  <PublicationOverlays openShare={openShare} sharingOpen={!!sharePost||!!chatShare} renderBookmark={postBookmark} viewer={viewer} commentTarget={commentTarget} publicUrl={state?.publicUrl} closeViewer={()=>setViewer(null)} markSeen={markSeen} switchFeed={switchFeed} nav={nav} reactionButton={reactionButton} commentButton={commentButton} ownMenu={ownMenu} closeComments={()=>setCommentTarget(null)} onCount={(key,count)=>setCommentCounts(old=>({...old,[key]:count}))}/>
  <footer className="sw-footer">{t('ownsfera is an independent service. Social content belongs to its authors. Not affiliated with third-party brands or websites')}</footer>
 </div>;
}
const root=document.getElementById('social-root');
if(root)createRoot(root).render(<App/>);

const publicStoriesRoot=document.getElementById('public-stories-root');
if(publicStoriesRoot){try{const data=document.getElementById('public-stories-data');if(data?.textContent){const feed=JSON.parse(data.textContent) as Feed;if(feed.items.length)createRoot(publicStoriesRoot).render(<PublicStories feed={feed}/>)}}catch(error){console.warn('Public stories unavailable',error)}}
