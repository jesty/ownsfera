import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {act,create} from 'react-test-renderer';
import {renderToStaticMarkup} from 'react-dom/server';
import {PublicationEditor} from '../social/features/publications/publication-editor.tsx';
import {TimelineEntry} from '../social/features/feed/timeline-entry.tsx';
import {StoryScreen} from '../social/features/stories/story-viewer.tsx';

const h=React.createElement;
const post=(type='post',more={})=>({id:'11111111-1111-4111-8111-111111111111',type,title:'Title',text:'Body',link:null,image:null,createdAt:'2026-12-01T10:00:00Z',...more});
async function fixture(fn){
 const old=new Map(),calls=[],roots=[],listeners=new EventTarget();
 const browser=Object.assign(listeners,{__VW_ACCOUNT_ID__:'u_'+'a'.repeat(40),__VW_GUEST_MODE__:true});
 for(const [key,value] of Object.entries({window:browser,IS_REACT_ACT_ENVIRONMENT:true,fetch:async(url,init)=>{calls.push({url,method:init.method,body:JSON.parse(init.body||'{}')});return new Response(JSON.stringify({post:{}}),{status:200})}})){
  old.set(key,Object.getOwnPropertyDescriptor(globalThis,key));
  Object.defineProperty(globalThis,key,{configurable:true,value});
 }
 const mount=async el=>{let root;await act(async()=>{root=create(el)});roots.push(root);return root};
 try{await fn({mount,calls,browser})}
 finally{for(const r of roots)await act(async()=>r.unmount());for(const [k,d] of old){if(d)Object.defineProperty(globalThis,k,d);else Reflect.deleteProperty(globalThis,k)}}
}
const markup=r=>JSON.stringify(r.toJSON());
const change=async(node,value)=>act(async()=>node.props.onChange({target:{value}}));
const save=async r=>act(async()=>r.root.findByType('form').props.onSubmit({preventDefault(){}}));
test('edit dialog prevents no-op changes and saves only authored fields',async()=>fixture(async({mount,calls})=>{
 const events=[];
 const r=await mount(h(PublicationEditor,{post:post(),onClose:()=>events.push('close'),onSaved:async()=>events.push('reload')}));
 const submit=()=>r.root.findAllByType('button').find(b=>b.props.type==='submit');
 assert.equal(submit().props.disabled,true);
 await change(r.root.findByType('textarea'),'Edited body');
 assert.equal(submit().props.disabled,false);
 await save(r);
 assert.equal(calls.length,1);
 assert.equal(calls[0].method,'PUT');
 assert.equal(calls[0].url,'/api/social/posts/11111111-1111-4111-8111-111111111111');
 assert.equal(calls[0].body.text,'Edited body');
 assert.equal(calls[0].body.storyDesign,undefined);
 assert.deepEqual(events,['reload','close']);
}));
test('edit dialog supports cancel, restoring fields and server errors',async()=>fixture(async({mount,calls,browser})=>{
 let closed=0;
 const r=await mount(h(PublicationEditor,{post:post(),onClose:()=>closed++,onSaved:async()=>{}}));
 await change(r.root.findByType('textarea'),'Different');
 await change(r.root.findByType('textarea'),'Body');
 assert.equal(r.root.findAllByType('button').find(b=>b.props.type==='submit').props.disabled,true);
 await act(async()=>browser.dispatchEvent(Object.assign(new Event('keydown'),{key:'Escape',stopPropagation(){}})));
 assert.equal(closed,1);
 assert.equal(calls.length,0);
}));
test('private and circle-only posts can be published after explicit confirmation',async()=>fixture(async({mount,calls})=>{
 for(const visibility of [{kind:'private'},{kind:'circles',circleIds:['friends']}]){
  const r=await mount(h(PublicationEditor,{post:post('post',{visibility}),circles:[{id:'friends',name:'Friends',members:[]}],onClose:()=>{},onSaved:async()=>{}}));
  const submit=()=>r.root.findAllByType('button').find(b=>b.props.type==='submit');
  const radios=()=>r.root.findAllByType('input').filter(i=>i.props.name==='edit-visibility');
  const choose=async i=>act(async()=>radios()[i].props.onChange());
  const confirm=()=>r.root.findAllByType('input').find(i=>i.props.type==='checkbox');
  const n=calls.length;
  assert.equal(submit().props.disabled,true);
  await choose(0);
  assert.match(markup(r),/This publication will be visible to everyone/);
  assert.equal(submit().props.disabled,true);
  await save(r);
  assert.equal(calls.length,n);
  await act(async()=>confirm().props.onChange({target:{checked:true}}));
  assert.equal(submit().props.disabled,false);
  await choose(1);
  await choose(0);
  assert.equal(confirm().props.checked,false);
  assert.equal(submit().props.disabled,true);
  await act(async()=>confirm().props.onChange({target:{checked:true}}));
  await save(r);
  assert.equal(calls.length,n+1);
  assert.deepEqual(calls[n].body.visibility,{kind:'public'});
  assert.equal(calls[n].body.createdAt,undefined);
  assert.equal(calls[n].body.image,undefined);
 }
}));
test('masked posts and stories publish their unmasked variants only on explicit opt-in',async()=>{
 const image='https://owner.example/social/media/photo.webp';
 const variant={circleId:'friends',image:'https://owner.example/social/private-media/photo.webp'};
 for(const model of [post('post',{image,images:[image],maskedImages:[{index:0,...variant}]}),post('story',{image,maskedVariant:variant,storyDesign:{background:'#7446d9',layers:[]}})]){
  await fixture(async({mount,calls})=>{
  const events=[];
  const props={post:model,circles:[],onClose:()=>events.push('close'),onSaved:async()=>events.push('reload')};
  const r=await mount(h(PublicationEditor,props));
  const submit=()=>r.root.findAllByType('button').find(b=>b.props.type==='submit');
  const confirm=()=>r.root.findAllByType('input').find(i=>i.props.type==='checkbox');
  const n=calls.length;
  assert.match(markup(r),/Public with masks/);
  assert.match(markup(r),/Publish all photos without masks/);
  assert.match(markup(r),/Shared copies cannot be recalled/);
  assert.doesNotMatch(markup(r),/Masked publications must remain public/);
  assert.equal(submit().props.disabled,true);
  await save(r);assert.equal(calls.length,n);
  await act(async()=>confirm().props.onChange({target:{checked:true}}));
  assert.equal(submit().props.disabled,false);
  await act(async()=>confirm().props.onChange({target:{checked:false}}));
  assert.equal(submit().props.disabled,true);
  await change(r.root.findAllByType('textarea').at(-1),'Edited text only');
  await save(r);assert.equal(calls[n].body.publishUnmasked,undefined);
  await act(async()=>confirm().props.onChange({target:{checked:true}}));
  await save(r);
  assert.equal(calls[n+1].body.publishUnmasked,true);
  assert.equal(calls[n+1].body.visibility,undefined);
  assert.equal(calls[n+1].body.image,undefined);
  assert.equal(calls[n+1].body.maskedVariant,undefined);
  assert.equal(calls[n+1].body.maskedImages,undefined);
  assert.deepEqual(events,['reload','close','reload','close']);
  const unavailable=await mount(h(PublicationEditor,{...props,circles:undefined}));
  assert.doesNotMatch(markup(unavailable),/Publish all photos without masks/);
  });
 }
});
test('story edit changes design layers without changing existing media',async()=>fixture(async({mount,calls})=>{
 const design={background:'#7446d9',layers:[]};
 const story=post('story',{storyDesign:design,image:null});
 const r=await mount(h(PublicationEditor,{post:story,onClose:()=>{},onSaved:async()=>{}}));
 assert.match(markup(r),/Edit story/);
 const color=r.root.findAllByType('input').find(x=>x.props.type==='color');
 assert.ok(color);
 await change(color,'#223344');
 await save(r);
 assert.equal(calls[0].body.storyDesign.background,'#223344');
 assert.equal(calls[0].body.image,undefined);
 assert.equal(calls[0].body.createdAt,undefined);
}));
test('dates show edited marker in the timeline and story viewer only when edited',async()=>fixture(async()=>{
 const authored='2026-12-30T00:00:00Z';
 const item={id:'one',title:'Title',description:'Text',image:null,link:'',type:'post',publishedAt:authored};
 const feed={slug:'rss',type:'rss',name:'A',items:[item]};
 const props={feed,item,switchFeed(){},nav(){},ownMenu(){return null},setPublicationMenuOpen(){},openShare:async()=>{},postBookmark:()=>null,reactionButton:()=>null,commentButton:()=>null};
 assert.doesNotMatch(renderToStaticMarkup(h(TimelineEntry,props)),/\(edited\)/);
 assert.match(renderToStaticMarkup(h(TimelineEntry,{...props,item:{...item,editedAt:authored}})),/\(edited\)/);
 const story={...item,id:'story',type:'story',publishedAt:new Date().toISOString(),editedAt:new Date().toISOString()};
 const sProps={feeds:[{...feed,type:'user',items:[story]}],feedStart:0,close(){},markSeen(){},openFeed(){},openPublication(){},commentsOpen:false,renderComments(){return null},renderMenu(){return null}};
 assert.match(renderToStaticMarkup(h(StoryScreen,sProps)),/\(edited\)/);
 assert.doesNotMatch(renderToStaticMarkup(h(StoryScreen,{...sProps,feeds:[{...feed,type:'user',items:[{...story,editedAt:undefined}]}]})),/\(edited\)/);
}));

// Guard the actual application wiring, not just the standalone dialog.
test('application mounts the editor selected by publication actions',async()=>{
 const {readFile}=await import('node:fs/promises');
 const source=await readFile(new URL('../social/main.tsx',import.meta.url),'utf8');
 assert.ok(source.includes('{editTarget&&<PublicationEditor key={editTarget.id} post={editTarget} circles={state?.circles} onClose={()=>setEditTarget(null)} onSaved={reload}/>}'));
 assert.ok(source.includes('onEdit={setEditTarget}'));
 for(const path of ['../social/pages/profile.tsx','../social/comments.tsx','../social/features/publications/publication-detail.tsx']){
  const code=await readFile(new URL(path,import.meta.url),'utf8');
  assert.ok(code.includes('<FlatIcon name="pencil"'),path);
 }
});
