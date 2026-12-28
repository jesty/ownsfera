import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {act,create} from 'react-test-renderer';
import {TimelinePage} from '../social/pages/timeline.tsx';
import {FeedProfileHeader} from '../social/features/feed/feed-profile-header.tsx';
import {ProfileLinksMenu} from '../social/features/profiles/profile-links-menu.tsx';
import {TimelineEntry} from '../social/features/feed/timeline-entry.tsx';
import {defaultAlgorithm} from '../src/shared/feed-algorithm.ts';
const h=React.createElement;
const item={id:'12345678-1234-1234-1234-123456789012',title:'Example article',description:'Article body',link:'https://instance.example/social/u/'+'a'.repeat(40)+'/post/12345678-1234-1234-1234-123456789012',publishedAt:'2026-01-01T00:00:00Z',image:'https://example.org/file.pdf',mediaKind:'file'};
const feed={slug:'me',name:'Personal',type:'user',url:'https://instance.example/social/u/'+'a'.repeat(40)+'/',ownsfera:true,items:[item],bio:'Author biography',authorProfile:{nick:'Author',displayName:'Display',followers:2,following:3,link:'https://example.org/'}};
async function fixture(fn){
 const old=new Map(),roots=[],events=[];
 const doc=Object.assign(new EventTarget(),{hidden:false});
 const loc={origin:'https://instance.example',pathname:'/social',href:'https://instance.example/social'};
 const win=Object.assign(new EventTarget(),{location:loc,__VW_ACCOUNT_ID__:'profile',__VW_GUEST_MODE__:true});
 for(const [k,v] of Object.entries({window:win,document:doc,location:loc,IS_REACT_ACT_ENVIRONMENT:true})){old.set(k,Object.getOwnPropertyDescriptor(globalThis,k));Object.defineProperty(globalThis,k,{configurable:true,value:v})}
 const mount=async(element,createNodeMock)=>{let r;await act(async()=>{r=create(element,{createNodeMock})});roots.push(r);return r};
 const callbacks=names=>Object.fromEntries(names.split(',').map(k=>[k,(...v)=>events.push([k,...v])]));
 try{await fn({mount,events,callbacks})}finally{for(const r of roots)await act(async()=>r.unmount());for(const [k,d] of old){if(d)Object.defineProperty(globalThis,k,d);else Reflect.deleteProperty(globalThis,k)}}
}
const markup=r=>JSON.stringify(r.toJSON());
const click=async node=>act(async()=>node.props.onClick());
test('feed header retains source controls, public profile and messaging',async()=>fixture(async({mount,events,callbacks})=>{
 const props={feed:{...feed,slug:'person'},sources:[{slug:'person'}],algorithm:defaultAlgorithm(),working:false,pushBusy:false,pushSettings:{sources:[]},messagingAvailable:true,...callbacks('setPriority,changePush,openMessages,onFollowChange')};
 const r=await mount(h(FeedProfileHeader,props));assert.match(markup(r),/Author biography/);assert.match(markup(r),/Followers/);
 const menu=r.root.findByType('details');
 assert.equal(menu.findByType('summary').props['aria-label'],'Profile links');
 const unfollow=r.root.findByProps({className:'sw-profile-follow-action'});assert.equal(unfollow.props.children,'Unfollow');await click(unfollow);assert.deepEqual(events.shift(),['onFollowChange',feed.url,'person']);
 assert.deepEqual(menu.findAllByType('a').map(a=>a.props.children),['Public profile','RSS','Atom','JSON Feed','Website']);
 const top=r.root.findByProps({className:'sw-feed-profile-top'});
 assert.equal(top.children[0].props.className,'sw-feed-profile-avatar');
 assert.equal(top.children[1].props.className,'sw-feed-profile-identity');
 const message=menu.findAllByType('button').find(b=>b.props.children==='Message');await click(message);assert.deepEqual(events[0],['openMessages',feed.url]);
 await act(async()=>r.update(h(FeedProfileHeader,{...props,sources:[]})));
 const follow=r.root.findByProps({className:'sw-profile-follow-action'});assert.equal(follow.props.children,'Follow');await click(follow);assert.deepEqual(events.at(-1),['onFollowChange',feed.url]);
 await act(async()=>r.update(h(FeedProfileHeader,{...props,feed,sources:[]})));assert.equal(r.root.findAllByProps({className:'sw-profile-follow-action'}).length,0);
 await act(async()=>r.update(h(FeedProfileHeader,{...props,feed:undefined})));assert.equal(r.toJSON(),null);
}));
test('timeline entry preserves attachments, local navigation and interaction slots',async()=>fixture(async({mount,events,callbacks})=>{
 const props={feed,item,...callbacks('switchFeed,nav,setPublicationMenuOpen'),ownMenu:()=>h('span',null,'Own menu'),openShare:async v=>events.push(['share',v]),postBookmark:()=>h('span',null,'Bookmark'),reactionButton:()=>h('span',null,'Reaction'),commentButton:()=>h('span',null,'Comment')};
 const r=await mount(h(TimelineEntry,props));for(const word of ['Download attachment','Own menu','Bookmark','Reaction','Comment'])assert.match(markup(r),new RegExp(word));
 await click(r.root.findAllByType('button').find(b=>b.props['aria-label']===feed.name));assert.deepEqual(events[0],['switchFeed','me']);
 const link=r.root.findAllByType('a').find(a=>a.props.className==='sw-post-detail-link');await act(async()=>link.props.onClick({preventDefault(){}}));assert.ok(events.some(e=>e[0]==='nav'));
 const share=r.root.findAllByType('button').find(b=>b.props['aria-label']==='Share');await click(share);assert.ok(events.some(e=>e[0]==='share'&&e[1]===item));
}));
test('timeline screen preserves refresh, empty state, pagination and feed warnings',async()=>fixture(async({mount,events,callbacks})=>{
 const props={state:{sources:[],read:[]},activeFeed:null,feeds:[{...feed,error:'offline'}],stories:[],timeline:[],algorithm:defaultAlgorithm(),working:false,pushBusy:false,pushSettings:null,messagingAvailable:false,newPosts:2,visibleCount:40,hasMore:true,timelineEnd:{current:null},pageBusy:false,readingPaused:true,autoMarkRead:async()=>{},ownMenu:()=>null,openShare:async()=>{},postBookmark:()=>null,reactionButton:()=>null,commentButton:()=>null,...callbacks('setPriority,changePush,openMessages,nav,setViewer,switchFeed,refreshTimeline,loadMore,setPublicationMenuOpen')};
 const r=await mount(h(TimelinePage,props));assert.match(markup(r),/No posts yet/);assert.match(markup(r),/Some feeds are unavailable/);
 await click(r.root.findAllByType('button').find(b=>b.props.className==='sw-new-posts'));await click(r.root.findAllByType('button').find(b=>b.props.children==='Load more'));
 assert.deepEqual(events,[['refreshTimeline'],['loadMore']]);
 await act(async()=>r.update(h(TimelinePage,{...props,activeFeed:'me',timeline:[{feed,item}],hasMore:false,newPosts:0})));assert.match(markup(r),/Example article/);assert.doesNotMatch(markup(r),/Load more/);
}));

test('personal profile shows a story preview instead of avatar and allows reopening already seen stories',async()=>fixture(async({mount,events,callbacks})=>{
 const story={...item,id:'story',type:'story',publishedAt:new Date().toISOString(),mediaKind:'image',image:'https://example.org/story.webp'};
 const person={...feed,slug:'person',avatar:'https://example.org/avatar.webp',items:[item,story]};
 const props={state:{sources:[],read:[]},activeFeed:'person',feeds:[person],stories:[],timeline:[],algorithm:defaultAlgorithm(),working:false,pushBusy:false,pushSettings:null,messagingAvailable:false,newPosts:0,visibleCount:40,hasMore:false,timelineEnd:{current:null},pageBusy:false,readingPaused:true,autoMarkRead:async()=>{},ownMenu:()=>null,openShare:async()=>{},postBookmark:()=>null,reactionButton:()=>null,commentButton:()=>null,...callbacks('setPriority,changePush,openMessages,nav,setViewer,switchFeed,refreshTimeline,loadMore,setPublicationMenuOpen')};
 const r=await mount(h(TimelinePage,props));
 assert.equal(r.root.findAllByProps({className:'sw-feed-profile-avatar'}).length,0);
 assert.equal(r.root.findAllByProps({className:'sw-stories'}).length,0);
 assert.match(markup(r),/story.webp/);assert.doesNotMatch(markup(r),/avatar.webp/);
 await click(r.root.findByProps({className:'sw-profile-story-preview'}));
 assert.deepEqual(events[0],['setViewer',{feeds:[{...person,items:[story]}],start:0}]);
 await act(async()=>r.update(h(TimelinePage,{...props,feeds:[{...person,items:[item]}]})));
 assert.match(markup(r),/avatar.webp/);assert.equal(r.root.findAllByProps({className:'sw-profile-story-preview'}).length,0);
}));

test('profile link disclosure closes on escape, selection and focus leaving the menu',async()=>fixture(async({mount})=>{
 let focused=false,stopped=false;
 const inside={},outside={};
 const native={open:true,contains:node=>node===inside,querySelector:()=>({focus:()=>{focused=true}})};
 const r=await mount(h(ProfileLinksMenu,null,h('a',{href:'https://example.org'},'Website')),el=>el.type==='details'?native:{});
 const details=r.root.findByType('details'),nav=r.root.findByType('nav');
 await act(async()=>details.props.onBlur({currentTarget:native,relatedTarget:inside}));assert.equal(native.open,true);
 await act(async()=>details.props.onBlur({currentTarget:native,relatedTarget:null}));assert.equal(native.open,true);
 await act(async()=>details.props.onKeyDown({key:'Escape',stopPropagation:()=>{stopped=true}}));assert.equal(native.open,false);assert.equal(focused,true);assert.equal(stopped,true);
 native.open=true;await act(async()=>nav.props.onClick({target:{closest:()=>true}}));assert.equal(native.open,false);
 native.open=true;await act(async()=>details.props.onBlur({currentTarget:native,relatedTarget:outside}));assert.equal(native.open,false);
}));
