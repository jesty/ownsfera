import React,{useEffect,useRef,useState} from 'react';
import {PeerIdentity} from './features/messaging/peer-identity';
import type {SharePost} from '../src/shared/post-share';
type Api=<T=any>(path:string,method?:string,body?:unknown)=>Promise<T>;
type Translate=(s:string)=>string;
export type MessageStatus={available:boolean;familyOnly?:boolean;revision:number;unread:number;interactions:number};
type Thread={peer:string;name:string;state:string;muted:number;updated:number;preview?:string;unread:number};
type Message={id:string;sender:string;recipient:string;name:string;text:string;created:number;status:string;seen:number};
export function useMessageStatus(api:Api,profile:string,enabled:boolean){
 const [status,setStatus]=useState<MessageStatus|null>(null);
 useEffect(()=>{if(!enabled)return;let live=true,stream:EventSource|undefined,timer:ReturnType<typeof setInterval>|undefined;
 const refresh=async()=>{try{const result=await api<MessageStatus>('messages/status');if(live)setStatus(result);if(live&&result.available&&!stream){stream=new EventSource('/api/social/messages/events?profile='+encodeURIComponent(profile));stream.onmessage=e=>{try{const data=JSON.parse(e.data);if(live)setStatus({...data,available:true})}catch{}}}}catch{}};
 void refresh();timer=setInterval(()=>void refresh(),15000);const visible=()=>{if(!document.hidden)void refresh()};document.addEventListener('visibilitychange',visible);
 return()=>{live=false;stream?.close();clearInterval(timer);document.removeEventListener('visibilitychange',visible)}},[api,profile,enabled]);return status;
}
export function MessageIcon(){return <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M22 3 2 10l8 4 4 8 8-19ZM10 14 22 3"/></svg>}
const validPeer=(s:string)=>{try{const u=new URL(s);const m=/^\/social\/u\/([a-f0-9]{40})(?:\/.*)?$/.exec(u.pathname);return m&&['https:','http:'].includes(u.protocol)&&!u.username&&!u.password?u.origin+'/social/u/'+m[1]+'/':null}catch{return null}};
const when=(ms:number)=>new Date(ms).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});
export function Messages({api,t,profile,revision,initialPeer,close}:{api:Api;t:Translate;profile:string;revision:number;initialPeer?:string;close:()=>void}){
 const [threads,setThreads]=useState<Thread[]>([]),[peer,setPeer]=useState(initialPeer||''),[query,setQuery]=useState(''),[results,setResults]=useState<{profile:string;name:string}[]>([]),[searching,setSearching]=useState(false),[requests,setRequests]=useState(false),[messages,setMessages]=useState<Message[]>([]),[current,setCurrent]=useState<Thread|null>(null),[draft,setDraft]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[push,setPush]=useState(true),[more,setMore]=useState(false),[ready,setReady]=useState(false);
 const bottom=useRef<HTMLDivElement>(null),historyRef=useRef<HTMLDivElement>(null),peerRef=useRef(peer),lastId=useRef(''),readPending=useRef(new Set<string>()),sendId=useRef<string|null>(null);peerRef.current=peer;
 const list=async()=>{const r=await api<{threads:Thread[];settings:{push:boolean}}>('messages');setThreads(r.threads);setPush(r.settings.push)};
 useEffect(()=>{void list().catch(e=>setError(e.message))},[revision]);
 useEffect(()=>{let active=true;if(!searching||query.trim().length<2){setResults([]);return}const timer=setTimeout(()=>void api<{profiles:{profile:string;name:string}[]}>('messages/directory?q='+encodeURIComponent(query)).then(r=>{if(active)setResults(r.profiles)}).catch(()=>{}),250);return()=>{active=false;clearTimeout(timer)}},[searching,query]);
 const load=async(p:string,older?:Message)=>{const params=new URLSearchParams({peer:p});if(older){params.set('before',String(older.created));params.set('beforeId',older.id)}const r=await api<{thread:Thread|null;messages:Message[]}>('messages/history?'+params);if(peerRef.current!==p)return;setCurrent(r.thread);setMessages(old=>older?[...r.messages,...old.filter(m=>!r.messages.some(n=>n.id===m.id))]:[...old.filter(m=>!r.messages.some(n=>n.id===m.id)&&r.messages.length&&m.created<r.messages[0].created),...r.messages]);if(older||!ready)setMore(r.messages.length===50);setReady(true)};
 useEffect(()=>{setMessages([]);setCurrent(null);setDraft('');setError('');setReady(false);setMore(false);readPending.current.clear();sendId.current=null;lastId.current='';if(peer)void load(peer).catch(e=>{if(peerRef.current===peer)setError(e.message)})},[peer]);
 useEffect(()=>{if(peer)void load(peer).catch(e=>{if(peerRef.current===peer)setError(e.message)})},[revision]);
 useEffect(()=>{if(!peer||current?.state!=='accepted'||document.hidden)return;const ids=messages.filter(m=>m.recipient===profile&&!m.seen&&!readPending.current.has(m.id)).map(m=>m.id).slice(-50);if(!ids.length)return;ids.forEach(id=>readPending.current.add(id));void api('messages/read','POST',{peer,ids}).catch(()=>ids.forEach(id=>readPending.current.delete(id)))},[peer,messages,current?.state,profile]);
 useEffect(()=>{const id=messages.at(-1)?.id||'';if(id&&id!==lastId.current){lastId.current=id;bottom.current?.scrollIntoView({block:'end'})}},[messages]);
 const open=(p:string)=>{setSearching(false);setPeer(p)};
 const action=async(value:string)=>{setBusy(true);setError('');try{await api('messages/action','POST',{peer,action:value});await load(peer);await list()}catch(e){setError((e as Error).message)}finally{setBusy(false)}};
 const send=async()=>{if(!draft.trim()||busy)return;setBusy(true);setError('');const id=sendId.current||crypto.randomUUID();sendId.current=id;try{await api('messages/send','POST',{peer,text:draft,id});if(peerRef.current===peer){setDraft('');sendId.current=null;await load(peer)}await list()}catch(e){setError((e as Error).message)}finally{setBusy(false)}};
 const changePush=async(value:boolean)=>{try{const r=await api<{push:boolean}>('messages/settings','POST',{push:value});setPush(r.push)}catch(e){setError((e as Error).message)}};
 const back=()=>{if(peer)setPeer('');else if(searching)setSearching(false);else close()};
 const requested=threads.filter(x=>x.state==='request'),shown=threads.filter(x=>requests?x.state==='request':x.state!=='request');
 const selected=threads.find(x=>x.peer===peer),name=(current?.peer===peer?current.name:undefined)||selected?.name||results.find(x=>x.profile===peer)?.name||(peer?new URL(peer).hostname:'');
 return <section className="sw-dm" aria-label={t('Messages')}>
  <header className="sw-dm-header"><button type="button" className="sw-dm-icon" aria-label={t('Back')} onClick={back}>‹</button>{peer?<PeerIdentity key={peer} peer={peer} name={name} subtitle={new URL(peer).hostname} api={api} header/>:<div className="sw-dm-title"><strong>{t('Messages')}</strong></div>}{!peer&&<button type="button" className="sw-dm-icon" aria-label={t('New message')} onClick={()=>setSearching(!searching)}>＋</button>}{peer&&current&&<details className="sw-dm-options"><summary aria-label={t('Options')}>⋯</summary><div><button disabled={busy} onClick={()=>void action(current.muted?'unmute':'mute')}>{t(current.muted?'Unmute conversation':'Mute conversation')}</button><button disabled={busy} onClick={()=>{if(current.state==='blocked'||window.confirm(t('Block this user?')))void action(current.state==='blocked'?'unblock':'block')}}>{t(current.state==='blocked'?'Unblock user':'Block user')}</button></div></details>}</header>
  {error&&<p role="alert" className="sw-dm-error">{t(error)}</p>}
  {!peer?<div className="sw-dm-list">
   <label className="sw-dm-search"><input type="search" value={query} placeholder={t('Search users or paste profile URL')} onFocus={()=>setSearching(true)} onChange={e=>setQuery(e.target.value)}/></label>
   {searching?<><button className="sw-secondary" onClick={()=>{const p=validPeer(query);if(p)open(p);else setError(t('Invalid profile URL'))}} disabled={!validPeer(query)}>{t('Open profile conversation')}</button>{results.map(r=><button type="button" className="sw-dm-row" key={r.profile} onClick={()=>open(r.profile)}><PeerIdentity peer={r.profile} name={r.name} subtitle={new URL(r.profile).hostname} api={api}/></button>)}</>:<>
   <div className="sw-dm-tabs"><button type="button" aria-pressed={!requests} onClick={()=>setRequests(false)}>{t('Messages')}</button><button type="button" aria-pressed={requests} onClick={()=>setRequests(true)}>{t('Message requests')} {requested.length||''}</button></div>
   {shown.filter(x=>x.state!=='blocked'||!requests).map(x=><button type="button" key={x.peer} className={'sw-dm-row'+(x.unread&&x.state!=='blocked'?' unread':'')} onClick={()=>open(x.peer)}><PeerIdentity peer={x.peer} name={x.name} subtitle={x.state==='blocked'?t('Blocked user'):x.preview||new URL(x.peer).hostname} api={api}/><span className="sw-dm-meta"><small>{when(x.updated)}</small>{x.unread>0&&x.state!=='blocked'&&<b>{x.unread}</b>}</span></button>)}
   {!shown.length&&<p className="sw-dm-empty">{t(requests?'No message requests':'No conversations yet')}</p>}
   <label className="sw-dm-setting"><input type="checkbox" checked={push} onChange={e=>void changePush(e.target.checked)}/>{t('Instant message push notifications')}</label></>}
  </div>:<>
   <div className="sw-dm-history" ref={historyRef}>{more&&messages.length>0&&<button className="sw-secondary" onClick={()=>void load(peer,messages[0]).catch(e=>setError(e.message))}>{t('Load more')}</button>}
    {messages.map((m,i)=><React.Fragment key={m.id}>{(i===0||new Date(messages[i-1].created).toDateString()!==new Date(m.created).toDateString())&&<small className="sw-dm-day">{new Date(m.created).toLocaleDateString()}</small>}<div className={'sw-dm-line'+(m.sender===profile?' mine':'')}><div className="sw-dm-bubble">{sharedUrl(m.text)?<ChatPostPreview url={sharedUrl(m.text)!} api={api} t={t}/>:m.text}<small>{when(m.created)} {m.sender===profile&&<span title={t(m.status)}>{m.status==='queued'?'◷':m.status==='failed'?'!':m.status==='read'?'✓✓':'✓'} {t(m.status)}</span>}</small></div></div></React.Fragment>)}<div ref={bottom}/></div>
   {current?.state==='request'?<div className="sw-dm-request"><p>{t('Accept this message request to reply.')}</p><button className="sw-primary" disabled={busy} onClick={()=>void action('accept')}>{t('Accept')}</button><button className="sw-secondary" disabled={busy} onClick={()=>void action('block')}>{t('Block user')}</button></div>:current?.state==='blocked'?<div className="sw-dm-request"><button className="sw-secondary" disabled={busy} onClick={()=>void action('unblock')}>{t('Unblock user')}</button></div>:<form className="sw-dm-compose" onSubmit={e=>{e.preventDefault();void send()}}><textarea rows={1} maxLength={4000} value={draft} placeholder={t('Write a message…')} aria-label={t('Write a message…')} disabled={busy||!ready} onChange={e=>{setDraft(e.target.value);sendId.current=null}}/><button type="submit" className="sw-dm-send" aria-label={t('Send message')} disabled={!draft.trim()||busy||!ready}><MessageIcon/></button></form>}
  </>}
 </section>
}

function sharedUrl(text:string){try{if(text!==text.trim()||/\s/.test(text)||text.length>2048)return null;const u=new URL(text);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password?u.href:null}catch{return null}}
type ChatPreview={url:string;title:string;description:string;image:string;host:string;quote?:{author:string;publishedAt:string}};
export function ChatPostPreview({url,api,t}:{url:string;api:Api;t:Translate}){
 const [value,setValue]=useState<ChatPreview|null>(null),[failed,setFailed]=useState(false);
 useEffect(()=>{let active=true;setValue(null);setFailed(false);void api<ChatPreview>('preview','POST',{url,chat:true}).then(v=>{if(active)setValue(v)}).catch(()=>{if(active)setFailed(true)});return()=>{active=false}},[url,api]);
 // No raw URL or external link when policy denies the preview. No embedded player.
 if(!value)return <div className="sw-dm-post-placeholder">{t(failed?'Shared post unavailable':'Loading shared post…')}</div>;
 return <a className="sw-dm-post-card" href={value.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
 {value.quote&&<strong className="sw-dm-post-author">{value.quote.author}</strong>}
 {value.image&&<img src={value.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={e=>{e.currentTarget.style.display='none'}}/>}
 <div className="sw-dm-post-copy"><strong>{value.title}</strong>{value.description&&<p>{value.description}</p>}<small>{value.host} · {t('View original post')} ↗</small></div></a>
}
export function ShareToChat({post,api,t,familyOnly,close,onSent}:{post:SharePost;api:Api;t:Translate;familyOnly:boolean;close:()=>void;onSent:(peer:string)=>void}){
 const [threads,setThreads]=useState<Thread[]>([]),[query,setQuery]=useState(''),[results,setResults]=useState<{profile:string;name:string}[]>([]),[selected,setSelected]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const attempt=useRef<{peer:string;id:string}|null>(null),dialog=useRef<HTMLDivElement>(null);
 useEffect(()=>{let active=true;void api<{threads:Thread[]}>('messages').then(v=>{if(active)setThreads(v.threads.filter(x=>x.state==='accepted'))}).catch(e=>{if(active)setError(e.message)});dialog.current?.focus();return()=>{active=false}},[]);
 useEffect(()=>{let active=true;setResults([]);if(query.trim().length<2)return;const timer=setTimeout(()=>void api<{profiles:{profile:string;name:string}[]}>('messages/directory?q='+encodeURIComponent(query)).then(v=>{if(active)setResults(v.profiles)}).catch(()=>{}),250);return()=>{active=false;clearTimeout(timer)}},[query]);
 const candidates=[...threads.filter(x=>!query||x.name.toLowerCase().includes(query.toLowerCase())).map(x=>({profile:x.peer,name:x.name})),...results].filter((x,n,all)=>all.findIndex(y=>y.profile===x.profile)===n);
 const pasted=familyOnly?null:validPeer(query);
 const send=async()=>{if(!selected||busy)return;setBusy(true);setError('');if(attempt.current?.peer!==selected)attempt.current={peer:selected,id:crypto.randomUUID()};try{await api('messages/send','POST',{peer:selected,text:post.url,id:attempt.current.id});onSent(selected)}catch(e){setError((e as Error).message)}finally{setBusy(false)}};
 return <div className="sw-create-overlay sw-share-overlay" onMouseDown={e=>{if(!busy&&e.target===e.currentTarget)close()}}><div className="sw-create-dialog sw-share-dialog sw-dm-share" ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-label={t('Send in chat')} onKeyDown={e=>{if(e.key==='Escape'&&!busy)close();if(e.key==='Tab'){const nodes=Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),a[href]')||[]);if(e.shiftKey&&document.activeElement===nodes[0]){e.preventDefault();nodes.at(-1)?.focus()}else if(!e.shiftKey&&document.activeElement===nodes.at(-1)){e.preventDefault();nodes[0]?.focus()}}}}>
 <header className="sw-dm-share-head"><h2>{t('Send in chat')}</h2><button className="sw-create-close" onClick={close} disabled={busy} aria-label={t('Close')}>✕</button></header>
 <p className="sw-share-title">{post.title}</p>
 <label className="sw-dm-search"><input type="search" value={query} disabled={busy} onChange={e=>setQuery(e.target.value)} placeholder={t(familyOnly?'Search family members':'Search users or paste profile URL')}/></label>
 <div className="sw-dm-share-recipients">{candidates.map(x=><button type="button" className="sw-dm-row" key={x.profile} disabled={busy} aria-pressed={selected===x.profile} onClick={()=>setSelected(x.profile)}><PeerIdentity peer={x.profile} name={x.name} subtitle={new URL(x.profile).hostname} api={api}/><span className="sw-dm-select-dot">{selected===x.profile?'✓':''}</span></button>)}
 {pasted&&!candidates.some(x=>x.profile===pasted)&&<button type="button" className="sw-dm-row" disabled={busy} aria-pressed={selected===pasted} onClick={()=>setSelected(pasted)}><span className="sw-dm-row-copy">{pasted}</span><span className="sw-dm-select-dot">{selected===pasted?'✓':''}</span></button>}</div>
 {error&&<p role="alert">{t(error)}</p>}<button type="button" className="sw-primary" disabled={!selected||busy} onClick={()=>void send()}>{t('Send message')}</button></div></div>
}
