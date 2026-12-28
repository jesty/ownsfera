import React,{useEffect,useRef,useState} from 'react';
import {localPublicProfile,profilePath} from '../../shared/navigation';

type Profile={name:string;avatar:string};
type Api=<T=any>(path:string,method?:string,body?:unknown)=>Promise<T>;
type Props={peer:string;name:string;subtitle:string;api:Api;header?:boolean};

export function PeerIdentity({peer,name,subtitle,api,header=false}:Props){
 const [value,setValue]=useState<Profile|null>(null),[broken,setBroken]=useState('');
 const avatarRef=useRef<HTMLSpanElement>(null);
 useEffect(()=>{
  let active=true,started=false;
  const load=()=>{if(started)return;started=true;void api<Profile>('messages/peer-profile?'+new URLSearchParams({peer})).then(v=>{if(active)setValue(v)}).catch(()=>{})};
  if(header||typeof IntersectionObserver==='undefined'||!avatarRef.current)load();
  const observer:IntersectionObserver|null=!started&&avatarRef.current?new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){load();observer?.disconnect()}},{rootMargin:'100px'}):null;
  if(observer&&avatarRef.current)observer.observe(avatarRef.current);
  return()=>{active=false;observer?.disconnect()};
 },[api,peer,header]);
 const displayName=value?.name||name,avatar=value?.avatar||'';
 const local=header&&localPublicProfile(peer);
 return <>
  <span ref={avatarRef} className="sw-dm-avatar">{avatar&&avatar!==broken?<img className="sw-feed-avatar-image" src={avatar} alt="" referrerPolicy="no-referrer" onError={()=>setBroken(avatar)}/>:displayName.trim().slice(0,2).toUpperCase()}</span>
  <span className={header?'sw-dm-title':'sw-dm-row-copy'}><strong>{header?<a href={local?profilePath(peer):peer} target={local?undefined:'_blank'} rel={local?undefined:'noopener noreferrer'} style={{color:'inherit'}}>{displayName}</a>:displayName}</strong><small>{subtitle}</small></span>
 </>;
}
