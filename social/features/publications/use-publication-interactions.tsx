import React,{useState,type Dispatch,type SetStateAction} from 'react';
import {PublicationVisibilityControl} from './visibility-control';
import {ReactionButton} from '../../interactions';
import {CommentButton,PublicationMenu,type CommentTarget} from '../../comments';
import {publicationDetailPath} from '../../shared/navigation';
import {api} from '../../api/client';
import {t} from '../../shared/i18n';
import type {Feed,Entry,SocialState,Post} from '../../model/types';
import type {CommentPolicy} from '../../../src/shared/comment-policy';
type Props={state:SocialState|null;setState:Dispatch<SetStateAction<SocialState|null>>;setViewer:(v:null)=>void;reload:()=>Promise<void>};
export function usePublicationInteractions({state,setState,setViewer,reload}:Props){
 const [commentTarget,setCommentTarget]=useState<CommentTarget|null>(null);
 const [editTarget,setEditTarget]=useState<Post|null>(null);
 const [commentCounts,setCommentCounts]=useState<Record<string,number>>({});
 const openComments=(feed:Feed,item:Entry)=>{setCommentTarget({post:item.commentsUrl||feed.type==='user'?item.link:undefined,feed:feed.slug,item:item.id,count:item.commentCount,readOnly:!(item.commentsUrl||feed.type==='user'),title:item.title})};
 const reactionButton=(feed:Feed,item:Entry,onOpen?:(v:boolean)=>void)=>!window.__VW_GUEST_MODE__&&(item.reactionsUrl||publicationDetailPath(item.link))?<ReactionButton key={item.link} post={item.link} api={api} t={t} onOpen={onOpen}/>:null;
 const commentButton=(feed:Feed,item:Entry)=>{const writable=!!item.commentsUrl||feed.type==='user';if(!writable&&!item.commentFeed&&item.commentCount===undefined)return null;return <CommentButton t={t} count={commentCounts[item.link||feed.slug+':'+item.id]??item.commentCount} onClick={()=>openComments(feed,item)}/>};
 const updatePublicationPolicy=async(id:string,policy:CommentPolicy)=>{await api('posts/'+id+'/comment-policy','PUT',policy);setState(old=>old?{...old,posts:old.posts.map(p=>p.id===id?{...p,commentPolicy:policy}:p)}:old)};
 const deletePublication=async(id:string)=>{await api('posts/'+id,'DELETE');setViewer(null);await reload()};
 const ownMenu=(id:string,onOpen?:(v:boolean)=>void)=>{
  const post=state?.posts.find(p=>p.id===id);
  const menu=<PublicationMenu key={id} policy={post?.commentPolicy} onPolicy={p=>updatePublicationPolicy(id,p)} onEdit={post?()=>{setViewer(null);setEditTarget(post)}:undefined} onDelete={()=>deletePublication(id)} onOpen={onOpen} t={t}/>;
  if(!post||!state?.circles)return menu;
  return <React.Fragment key={id}><PublicationVisibilityControl post={post} circles={state.circles} onOpen={onOpen} reload={async()=>{setViewer(null);await reload()}}/>{menu}</React.Fragment>;
 };

 return {commentTarget,setCommentTarget,commentCounts,setCommentCounts,editTarget,setEditTarget,reactionButton,commentButton,ownMenu};
}
