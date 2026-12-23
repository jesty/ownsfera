import React from 'react';
import {FollowedList} from '../features/sources/followed-list';
import {sourceRows,searchRows} from '../features/sources/followed-rows';
import {api,watchApi} from '../api/client';
import {blacklistRequest} from '../blacklist';
import type {SocialState,FollowedWatch} from '../model/types';
import type {PushSettings} from '../push-settings';
import type {FeedAlgorithm,Priority} from '../../src/shared/feed-algorithm';
type Props={state:Pick<SocialState,'sources'|'feeds'>;followedWatches:FollowedWatch[];algorithm:FeedAlgorithm;pushSettings:PushSettings|null;working:boolean;pushBusy:boolean;blacklistEditable:boolean;changePush:(key:string,enabled:boolean)=>void;setPriority:(slug:string,value:Priority)=>void;doAction:(fn:()=>Promise<unknown>)=>Promise<void>;reloadWatches:()=>Promise<void>};
export function FollowedPage({state,followedWatches,algorithm,pushSettings,working,pushBusy,blacklistEditable,changePush,setPriority,doAction,reloadWatches}:Props){
 const {ownRows,otherRows}=sourceRows(state.sources,state.feeds,algorithm.priorities,pushSettings?.sources);
 const watchRows=searchRows(followedWatches,state.feeds,algorithm.priorities);
 const onBlacklist=blacklistEditable?(url:string)=>void doAction(()=>blacklistRequest('/api/blacklist','POST',{rule:url})):undefined;
 const onSourceNotify=pushSettings?(id:string,enabled:boolean)=>changePush('source:'+id,enabled):undefined;
 const editSource=(id:string,name:string)=>void doAction(()=>api('sources/'+id,'PATCH',{name}));
 const removeSource=(id:string)=>void doAction(()=>api('sources/'+id,'DELETE'));
 return <>
    <FollowedList heading="Ownsfera users" searchLabel="Search ownsfera users" empty="No followed ownsfera users yet" working={working||pushBusy} onBlacklist={onBlacklist} rows={ownRows} onNotify={onSourceNotify} onPriority={setPriority} onEdit={editSource} onRemove={removeSource}/>
    <FollowedList heading="Other sources" searchLabel="Search followed sources" empty="You are not following any feeds yet. Use + to add one." working={working||pushBusy} onBlacklist={onBlacklist} rows={otherRows} onNotify={onSourceNotify} onPriority={setPriority} onEdit={editSource} onRemove={removeSource}/>
    {watchRows.length>0&&<FollowedList heading="Saved searches" searchLabel="Search followed searches" empty="No followed searches yet" working={working||pushBusy} onBlacklist={onBlacklist} rows={watchRows} onPriority={(id,value)=>{const slug=state.feeds.find(f=>f.watchId===id)?.slug;if(slug)setPriority(slug,value)}} onEdit={(id,name)=>void doAction(async()=>{await watchApi('watches/'+id,'PATCH',{name});await reloadWatches()})} onRemove={id=>void doAction(async()=>{await watchApi('watches/'+id,'DELETE');await reloadWatches()})}/>}
   </>;
}
