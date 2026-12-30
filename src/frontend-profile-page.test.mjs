import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {act,create} from 'react-test-renderer';
import {ProfilePage} from '../social/pages/profile.tsx';
import {useProfileDraft} from '../social/features/profiles/use-profile-draft.ts';
import {commentPolicy} from '../src/shared/comment-policy.ts';
const h=React.createElement;
async function fixture(fn,archiveResponse={posts:[],next:null}){
 const old=new Map(),roots=[],events=[],requests=[];
 const publicUrl='https://instance.example/social/u/'+'a'.repeat(40)+'/';
 const win=Object.assign(new EventTarget(),{__VW_ACCOUNT_ID__:'profile',__VW_GUEST_MODE__:true,confirm:()=>true});
 const loc={origin:'https://instance.example',pathname:'/social/me',href:'https://instance.example/social/me'};win.location=loc;
 for(const [k,v] of Object.entries({window:win,location:loc,IS_REACT_ACT_ENVIRONMENT:true,fetch:async(url,init)=>{requests.push([url,init]);return new Response(JSON.stringify(url.includes('stats')?{followers:0,following:0,reads24h:0}:url.includes('stories/archive')?archiveResponse:{}),{status:200})}})){old.set(k,Object.getOwnPropertyDescriptor(globalThis,k));Object.defineProperty(globalThis,k,{configurable:true,value:v})}
 const mount=async(element)=>{let r;await act(async()=>{r=create(element)});roots.push(r);return r};
 const state={circles:[],profile:{nick:'Alice',bio:'Biography',link:'https://example.com'},publicUrl,stats:{followers:0,following:0,reads24h:0},commentPolicy:commentPolicy(undefined),posts:[]};
 const props={state,avatarInput:{current:{click:()=>events.push(['avatar'])}},setShowProfileQr:v=>events.push(['qr',v]),reload:async()=>{},doAction:async f=>{await f()},working:false,setCreatePicker:v=>events.push(['create',v]),nav:v=>events.push(['nav',v]),commentCounts:{},setCommentTarget:v=>events.push(['comment',v]),openShare:async v=>events.push(['share',v])};
 try{await fn({mount,state,props,requests,events,win})}finally{for(const r of roots)await act(async()=>r.unmount());for(const [k,d] of old){if(d)Object.defineProperty(globalThis,k,d);else Reflect.deleteProperty(globalThis,k)}}
}
const button=(r,label)=>r.root.findAllByType('button').find(b=>b.props.children===label||b.props['aria-label']===label);
const click=async(r,label)=>{const b=button(r,label);assert.ok(b,label);await act(async()=>b.props.onClick())};
test('profile page preserves edit, interaction policy, cancel and QR actions',async()=>fixture(async({mount,state,props,requests,events})=>{
 function Probe(){const draft=useProfileDraft(state);return h(ProfilePage,{...props,draft})}
 const r=await mount(h(Probe));
 assert.doesNotMatch(JSON.stringify(r.toJSON()),/Trusted circles/);
 const menu=r.root.findByType('details');
 assert.deepEqual(menu.findAllByType('a').map(a=>a.props.children),['Public profile','RSS','Atom','JSON Feed']);
 assert.deepEqual(menu.findAllByType('button').map(b=>b.props.children),['Edit','QRcode']);
 assert.equal(r.root.findByProps({className:'sw-feed-profile-top'}).children[0].props['aria-label'],'Change profile photo');
 await click(r,'Change profile photo');await click(r,'QRcode');await click(r,'Edit');
 const form=r.root.findByType('form'),inputs=form.findAllByType('input');
 await act(async()=>inputs[0].props.onChange({target:{value:'New nickname'}}));
 await act(async()=>form.findByType('textarea').props.onChange({target:{value:'New bio'}}));
 await act(async()=>inputs[1].props.onChange({target:{value:'https://example.org'}}));
 await act(async()=>inputs[2].props.onChange({target:{checked:true}}));
 await act(async()=>form.props.onSubmit({preventDefault(){}}));
 const updates=requests.filter(([url,init])=>init.method==='PUT');assert.equal(updates.length,2);assert.equal(JSON.parse(updates[0][1].body).nick,'New nickname');assert.equal(JSON.parse(updates[1][1].body).disabled,true);
 await click(r,'Edit');await click(r,'Cancel');assert.equal(r.root.findAllByType('form').length,0);
 await click(r,'Stories');assert.match(JSON.stringify(r.toJSON()),/No stories yet/);
 assert.deepEqual(events.slice(0,2),[['avatar'],['qr',true]]);
}));
test('profile publications retain permalink, sharing, comments and confirmed deletion',async()=>fixture(async({mount,state,props,requests,events,win})=>{
 const post={id:'12345678-1234-1234-1234-123456789012',type:'post',title:'Example post',text:'Content',createdAt:'2026-01-01T00:00:00Z',image:'https://example.org/file.pdf',mediaKind:'file'};
 const full={...state,posts:[post]};
 function Probe(){const draft=useProfileDraft(full);return h(ProfilePage,{...props,state:full,draft})}
 const r=await mount(h(Probe));const article=r.root.findByType('article');
 assert.match(JSON.stringify(r.toJSON()),/Download attachment/);
 await act(async()=>article.props.onClick({target:{closest:()=>false}}));assert.ok(events.some(e=>e[0]==='nav'));
 const link=article.findAllByType('a').find(a=>a.props.className==='sw-post-detail-link');await act(async()=>link.props.onClick({preventDefault(){}}));
 const share=article.findAllByType('button').find(b=>b.props['aria-label']==='Share');await act(async()=>share.props.onClick());assert.ok(events.some(e=>e[0]==='share'&&e[1].title===post.title));
 const comment=article.findAllByType('button').find(b=>String(b.props['aria-label']||'').includes('Comment'));assert.ok(comment);await act(async()=>comment.props.onClick());assert.ok(events.some(e=>e[0]==='comment'));
 win.confirm=()=>false;await click(r,'Delete');assert.equal(requests.filter(([,i])=>i.method==='DELETE').length,0);
 win.confirm=()=>true;await click(r,'Delete');assert.ok(requests.some(([url,i])=>url.endsWith('/posts/'+post.id)&&i.method==='DELETE'));
}));
test('profile pencil opens the editor with the current audience, supports multiple circles and preserves cancel',async()=>fixture(async({mount,state,props,requests})=>{
 const post={id:'12345678-1234-1234-1234-123456789012',type:'post',title:'Visibility post',text:'Content',createdAt:'2026-01-01T00:00:00Z',image:null,link:null};
 const circles=[{id:'one',name:'Friends'},{id:'two',name:'Family'}];
 const {PublicationEditor}=await import('../social/features/publications/publication-editor.tsx');
 let refreshed=0;
 function Probe({visibility}){
  const [target,setTarget]=React.useState(null);
  const full={...state,circles,posts:[{...post,visibility}]};
  const draft=useProfileDraft(full);
  return h(React.Fragment,null,h(ProfilePage,{...props,state:full,draft,onEdit:setTarget}),target&&h(PublicationEditor,{post:target,circles,onClose:()=>setTarget(null),onSaved:async()=>{refreshed++}}));
 }
 const r=await mount(h(Probe));
 const open=async()=>act(async()=>button(r,'Edit publication').props.onClick({stopPropagation(){}}));
 const radios=()=>r.root.findAllByType('input').filter(i=>i.props.name==='edit-visibility');
 const submit=()=>r.root.findAllByType('button').find(b=>b.props.type==='submit');
 await open();
 assert.equal(radios()[0].props.checked,true);
 await act(async()=>radios()[2].props.onChange());
 assert.equal(submit().props.disabled,true);
 const checks=()=>r.root.findAllByType('input').filter(i=>i.props.type==='checkbox');
 await act(async()=>checks()[0].props.onChange());
 await act(async()=>checks()[1].props.onChange());
 assert.equal(submit().props.disabled,false);
 await act(async()=>r.root.findByType('form').props.onSubmit({preventDefault(){}}));
 const writes=()=>requests.filter(([url,i])=>url.endsWith('/posts/'+post.id)&&i.method==='PUT');
 assert.deepEqual(JSON.parse(writes()[0][1].body).visibility,{kind:'circles',circleIds:['one','two']});
 assert.equal(refreshed,1);
 assert.equal(radios().length,0);
 await act(async()=>r.update(h(Probe,{visibility:{kind:'circles',circleIds:['one','two']}})));
 await open();
 assert.equal(radios()[2].props.checked,true);
 assert.ok(checks().every(i=>i.props.checked));
 await act(async()=>radios()[1].props.onChange());
 await click(r,'Cancel');
 assert.equal(writes().length,1);
 await act(async()=>r.update(h(Probe,{visibility:{kind:'private'}})));
 await open();
 assert.equal(radios()[1].props.checked,true);
 await click(r,'Cancel');
 assert.equal(writes().length,1);
}));
test('profile shows publications heading and create action only when the selected tab is empty',async()=>fixture(async({mount,state,props,events})=>{
 const createdAt=new Date().toISOString();
 const post={id:'p',type:'post',title:'Post',text:'Content',createdAt,image:null,link:null};
 const story={...post,id:'s',type:'story',title:'Story'};
 function Probe({posts}){const full={...state,posts};const draft=useProfileDraft(full);return h(ProfilePage,{...props,state:full,draft})}
 const r=await mount(h(Probe,{posts:[]}));
 const heading=()=>r.root.findAllByType('h2').some(n=>n.props.children==='Your publications');
 const createButton=()=>r.root.findAllByType('button').find(n=>Array.isArray(n.props.children)&&n.props.children.includes('Create'));
 assert.equal(heading(),true);assert.ok(createButton());
 await act(async()=>createButton().props.onClick());assert.deepEqual(events,[['create',true]]);
 await act(async()=>r.update(h(Probe,{posts:[post]})));
 assert.equal(heading(),false);assert.equal(createButton(),undefined);
 await click(r,'Stories');assert.equal(heading(),true);assert.ok(createButton());
 await act(async()=>r.update(h(Probe,{posts:[post,story]})));
 assert.equal(heading(),false);assert.equal(createButton(),undefined);
 await click(r,'Posts');assert.equal(heading(),false);assert.equal(createButton(),undefined);
}));

test('archive is loaded only on Stories and shares the same list without public actions',async()=>{
 const archived={id:'old-story',type:'story',title:'Archived memory',text:'Private history',createdAt:'2026-01-01T00:00:00Z',archivedAt:'2026-01-03T00:00:00Z',image:null,link:null,visibility:{kind:'private'}};
 const active={...archived,id:'new-story',title:'Current story',createdAt:new Date().toISOString(),archivedAt:undefined,visibility:undefined};
 await fixture(async({mount,state,props,requests})=>{
  function Probe(){const full={...state,posts:[active]};return h(ProfilePage,{...props,state:full,draft:useProfileDraft(full)})}
  const r=await mount(h(Probe));assert.equal(requests.some(([url])=>url.includes('stories/archive')),false);
  await click(r,'Stories');const articles=r.root.findAllByType('article');assert.equal(articles.length,2);
  assert.match(JSON.stringify(r.toJSON()),/Current story/);assert.match(JSON.stringify(r.toJSON()),/Archived memory/);
  const old=articles[1];assert.equal(old.findAllByType('a').length,0);assert.equal(old.findAllByType('button').length,1);assert.equal(old.findByType('button').props['aria-label'],'Delete');
  assert.equal(button(r,'Archived'),undefined);
  await act(async()=>old.findByType('button').props.onClick());assert.equal(r.root.findAllByType('article').length,1);
 },{posts:[archived],next:null});
});
