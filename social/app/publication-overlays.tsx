import React,{type ReactNode} from 'react';
import {ShareButton} from '../features/sharing/share-dialog';
import {StoryScreen} from '../features/stories/story-viewer';
import {CommentsPanel,type CommentTarget} from '../comments';
import {api} from '../api/client';
import {t} from '../shared/i18n';
import type {Feed,Entry} from '../model/types';
type Props={viewer:{feeds:Feed[];start:number}|null;commentTarget:CommentTarget|null;publicUrl:string|undefined;closeViewer:()=>void;markSeen:(ids:string[])=>void;switchFeed:(slug:string)=>void;nav:(path:string)=>void;reactionButton:(feed:Feed,item:Entry,onOpen?:(v:boolean)=>void)=>ReactNode;commentButton:(feed:Feed,item:Entry)=>ReactNode;renderBookmark?:(item:Entry,feedSlug:string)=>ReactNode;openShare?:(item:Entry)=>Promise<void>;sharingOpen?:boolean;ownMenu:(id:string,onOpen?:(v:boolean)=>void)=>ReactNode;closeComments:()=>void;onCount:(key:string,count:number)=>void};
export function PublicationOverlays({viewer,commentTarget,publicUrl,closeViewer,markSeen,switchFeed,nav,reactionButton,commentButton,renderBookmark,openShare,sharingOpen=false,ownMenu,closeComments,onCount}:Props){
 return <>{viewer!==null&&<StoryScreen feeds={viewer.feeds} feedStart={viewer.start} close={closeViewer} markSeen={markSeen} openFeed={switchFeed} openPublication={nav} commentsOpen={!!commentTarget} sharingOpen={sharingOpen} renderComments={(feed,item,onOpen)=>item.restricted?null:<>{reactionButton(feed,item,onOpen)}{commentButton(feed,item)}{renderBookmark?.(item,feed.slug)}{openShare&&item.link&&<ShareButton onClick={()=>void openShare(item)}/>}</>} renderMenu={ownMenu}/>}
  {commentTarget&&publicUrl&&<CommentsPanel key={commentTarget.post||commentTarget.feed+':'+commentTarget.item} target={commentTarget} api={api} profile={publicUrl} close={closeComments} t={t} onCount={count=>onCount(commentTarget.post||commentTarget.feed+':'+commentTarget.item,count)}/>}</>;
}
