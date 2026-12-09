import React from 'react';
import {api} from '../api/client';
import {t} from '../shared/i18n';
type Candidate={url:string;name:string};
type Choice={url:string;note:string;reason:'multiple'|'uncertain'};
type Props={url:string;setUrl:(v:string)=>void;sourceName:string;setSourceName:(v:string)=>void;candidates:Candidate[];setCandidates:(v:Candidate[])=>void;sharedChoice:Choice|null;setSharedChoice:(v:Choice|null)=>void;working:boolean;followLink:(url:string,note?:string,name?:string)=>Promise<void>;doAction:(fn:()=>Promise<unknown>)=>Promise<void>;nav:(path:string)=>void;createPost:(choice:Choice,kind?:'post'|'story')=>void};
export function FollowPage({url,setUrl,sourceName,setSourceName,candidates,setCandidates,sharedChoice,setSharedChoice,working,followLink,doAction,nav,createPost}:Props){
 return <form className="sw-form sw-card" onSubmit={e=>{e.preventDefault();if(!working){if(candidates.length===1){void doAction(async()=>{await api('sources','POST',{url:candidates[0].url,name:sourceName||candidates[0].name});setUrl('');setSourceName('');setCandidates([]);setSharedChoice(null);nav('/social')})}else if(!candidates.length)void followLink(url,sharedChoice?.url===url?sharedChoice.note:'',sourceName)}}}>
     <p className="sw-supported-intro">{t('Paste a feed, website, profile or Vinted search URL. ownsfera will choose the right action.')}</p>
     <label>{t('Feed or search URL')}<input type="text" inputMode="url" required value={url} onChange={e=>{setUrl(e.target.value);setCandidates([]);setSharedChoice(null)}} placeholder="https://example.com"/></label>
     <p className="sw-hint">{t('Examples: Substack, Bluesky, Mastodon, YouTube, PeerTube, Spotify or Apple Podcasts show links, podcast RSS, or a website. Amazon Music podcasts need their original public RSS.')}</p>
     <label>{t('Display name (optional)')}<input value={sourceName} onChange={e=>setSourceName(e.target.value)} maxLength={100}/></label>
     <button className="sw-primary" disabled={working||candidates.length>1}>{working?t('Following…'):t('Follow')}</button>
     {sharedChoice&&<div className="sw-share-decision" role="status">
      <p>{sharedChoice.reason==='uncertain'?t('I could not confirm whether this website has a feed. Would you like to try following it or create a post?'):t('This link may be both a source to follow and a post to share. What would you like to do?')}</p>
      <button type="button" className="sw-secondary" onClick={()=>{createPost(sharedChoice)}}>{t('Create post with this link')}</button>
      <button type="button" className="sw-secondary" onClick={()=>createPost(sharedChoice,'story')}>{t('New story')}</button>
      {sharedChoice.reason==='uncertain'&&<p className="sw-hint">{t('You can also try the Follow button above to search again.')}</p>}
     </div>}
     {candidates.length>0&&<div className="sw-candidates"><p>{t('Feed found. Choose one to follow:')}</p>{candidates.map(c=><button type="button" key={c.url} disabled={working} onClick={()=>void doAction(async()=>{
      await api('sources','POST',{url:c.url,name:sourceName||c.name});setUrl('');setSourceName('');setCandidates([]);setSharedChoice(null);nav('/social');
     })}><span><strong>{c.name}</strong><small>{c.url}</small></span><span>{t('Follow')}</span></button>)}</div>}
   </form>;
}
