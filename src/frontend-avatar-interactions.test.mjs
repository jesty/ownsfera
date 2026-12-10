import test from 'node:test';
import assert from 'node:assert/strict';
import React,{useState} from 'react';
import {act,create} from 'react-test-renderer';
import {useAvatar} from '../social/features/profiles/use-avatar.ts';
import {usePublicationInteractions} from '../social/features/publications/use-publication-interactions.tsx';
import {CommentButton,PublicationMenu,publicationMenuPosition} from '../social/comments.tsx';
import {ReactionButton} from '../social/interactions.tsx';
const h=React.createElement;
async function fixture(fn){
 const old=new Map(),roots=[],events=[],requests=[];
 const loc={origin:'https://instance.example'};const win={location:loc,__VW_ACCOUNT_ID__:'profile'};
 const globals={window:win,location:loc,IS_REACT_ACT_ENVIRONMENT:true,fetch:async(url,init)=>{requests.push([url,init]);return new Response(JSON.stringify(url.endsWith('/media')?{kind:'image',url:'/api/images/avatar.jpg'}:{}),{status:200})},createImageBitmap:async()=>({width:100,height:100,close(){}}),document:{createElement:()=>({getContext:()=>({drawImage(){}}),toBlob:fn=>fn(new Blob(['jpeg'],{type:'image/jpeg'}))})}};
 for(const [k,v] of Object.entries(globals)){old.set(k,Object.getOwnPropertyDescriptor(globalThis,k));Object.defineProperty(globalThis,k,{configurable:true,value:v})}
 const mount=async(element)=>{let r;await act(async()=>{r=create(element)});roots.push(r);return r};
 try{await fn({mount,events,requests,win})}finally{for(const r of roots)await act(async()=>r.unmount());for(const [k,d] of old){if(d)Object.defineProperty(globalThis,k,d);else Reflect.deleteProperty(globalThis,k)}}
}
test('avatar controller validates selection, uploads image and updates profile',async()=>fixture(async({mount,events,requests})=>{
 let value;const profile={nick:'Alice',bio:'Bio',link:'https://example.org',displayName:'Alice A'};
 function Probe(){value=useAvatar({profile,nick:'Fallback',setPhotoToEdit:v=>events.push(['photo',v]),reload:async()=>events.push(['reload']),setError:v=>events.push(['error',v])});return null}
 await mount(h(Probe));const photo=new File(['a'],'photo.jpg',{type:'image/jpeg'});
 await act(async()=>{value.selectAvatar(null);value.selectAvatar(new File(['a'],'file.pdf',{type:'application/pdf'}));value.selectAvatar(photo)});
 assert.deepEqual(events[0],['error','Choose an image']);assert.deepEqual(events[1],['photo',{file:photo,target:'avatar'}]);
 await act(async()=>value.saveAvatar(photo));assert.equal(value.avatarSaving,false);
 assert.equal(requests[0][0],'/api/social/media');assert.equal(requests[0][1].headers['X-SecondWatch-Profile'],'profile');assert.deepEqual(JSON.parse(requests[1][1].body),{nick:'Alice',bio:'Bio',link:'https://example.org',displayName:'Alice A',avatar:'/api/images/avatar.jpg'});assert.deepEqual(events.slice(-2),[['photo',null],['reload']]);
}));
test('publication interactions preserve comment permissions, reactions and mutations',async()=>fixture(async({mount,events,requests,win})=>{
 let value,current;
 const policy={disabled:false,anonymousBlocked:false};
 function Probe(){const [state,setState]=useState({posts:[{id:'p',commentPolicy:policy}]});current=state;value=usePublicationInteractions({state,setState,setViewer:v=>events.push(['viewer',v]),reload:async()=>events.push(['reload'])});return null}
 await mount(h(Probe));const feed={slug:'rss',type:'rss'},item={id:'a',title:'Article',link:'https://example.org/post'};
 assert.equal(value.commentButton(feed,item),null);assert.equal(value.reactionButton(feed,item),null);
 const external={...item,commentCount:2};const btn=value.commentButton(feed,external);assert.equal(btn.type,CommentButton);await act(async()=>btn.props.onClick());assert.equal(value.commentTarget.readOnly,true);assert.equal(value.commentTarget.count,2);
 const native={...item,commentsUrl:'https://example.org/comments',reactionsUrl:'https://example.org/reactions'};await act(async()=>value.commentButton(feed,native).props.onClick());assert.equal(value.commentTarget.post,item.link);assert.equal(value.commentTarget.readOnly,false);
 assert.equal(value.reactionButton(feed,native).type,ReactionButton);win.__VW_GUEST_MODE__=true;assert.equal(value.reactionButton(feed,native),null);
 const menu=value.ownMenu('p');assert.equal(menu.type,PublicationMenu);assert.deepEqual(menu.props.policy,policy);
 await act(async()=>menu.props.onPolicy({...policy,disabled:true}));assert.equal(current.posts[0].commentPolicy.disabled,true);
 await act(async()=>menu.props.onDelete());assert.deepEqual(requests.map(([url,i])=>[url,i.method]),[['/api/social/posts/p/comment-policy','PUT'],['/api/social/posts/p','DELETE']]);assert.deepEqual(events,[['viewer',null],['reload']]);
}));

test('publication menu fits below, flips above, and scrolls inside small viewports',()=>{
 const menu={width:250,height:220},viewport={width:360,height:640};
 assert.deepEqual(publicationMenuPosition({right:340,top:100,bottom:132},menu,viewport),{left:90,top:138,maxHeight:494});
 assert.deepEqual(publicationMenuPosition({right:340,top:580,bottom:612},menu,viewport),{left:90,top:354,maxHeight:566});
 assert.deepEqual(publicationMenuPosition({right:350,top:100,bottom:132},{width:250,height:300},{width:280,height:260}),{left:22,top:138,maxHeight:114});
});
