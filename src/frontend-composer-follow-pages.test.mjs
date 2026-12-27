import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {act,create} from 'react-test-renderer';
import {ComposerPage} from '../social/pages/composer.tsx';
import {FollowPage} from '../social/pages/follow.tsx';
import {defaultStoryDesign} from '../src/shared/publication-design.ts';
const h=React.createElement;
async function fixture(fn){
 const old=new Map(),roots=[],events=[],requests=[];
 const win={__VW_ACCOUNT_ID__:'profile'};
 for(const [k,v] of Object.entries({window:win,IS_REACT_ACT_ENVIRONMENT:true,fetch:async(url,init)=>{requests.push([url,init]);return new Response('{}',{status:200})}})){old.set(k,Object.getOwnPropertyDescriptor(globalThis,k));Object.defineProperty(globalThis,k,{configurable:true,value:v})}
 const mount=async(element)=>{let r;await act(async()=>{r=create(element)});roots.push(r);return r};
 const setters=names=>Object.fromEntries(names.split(',').map(k=>[k,(...v)=>events.push([k,...v])]));
 try{await fn({mount,events,requests,setters})}finally{for(const r of roots)await act(async()=>r.unmount());for(const [k,d] of old){if(d)Object.defineProperty(globalThis,k,d);else Reflect.deleteProperty(globalThis,k)}}
}
test('composer preserves validation, labels, attachments and publish action',async()=>fixture(async({mount,events,setters})=>{
 const draft={kind:'post',file:null,galleryFiles:[],storyDesign:defaultStoryDesign(),previewBusy:false,preparedFile:null,mediaPreview:null,content:'',link:'',title:'',adv:false,aiGenerated:false,adProviderId:'',...setters('changeKind,setStoryDesign,setPrimaryFile,setGalleryFiles,setMediaPreview,setPreparedFile,setFile,setContent,setLink,setTitle,setAdv,setAiGenerated,setAgeRating,setAdProviderId,chooseFiles')};
 const ref={current:{click:()=>events.push(['file-picker'])}};
 const props={draft,adProviders:[{id:'p',name:'Partner',type:'affiliate'}],working:false,submitPost:async()=>events.push(['submit']),messageInput:{current:null},cameraInput:ref,videoCameraInput:ref,libraryInput:ref,documentInput:ref,...setters('setPhotoToEdit,setError')};
 const r=await mount(h(ComposerPage,props));const publish=()=>r.root.findAllByType('button').find(b=>b.props.className==='sw-primary sw-publication-publish');
 assert.equal(publish().props.disabled,true);
 await act(async()=>r.root.findByType('textarea').props.onChange({target:{value:'Message'}}));
 const labels=r.root.findAllByType('input').filter(i=>i.props.type==='checkbox');await act(async()=>labels[0].props.onChange({target:{checked:true}}));await act(async()=>labels[1].props.onChange({target:{checked:true}}));await act(async()=>labels[2].props.onChange({target:{checked:true}}));
 await act(async()=>r.root.findByType('select').props.onChange({target:{value:'p'}}));
 const photo=new File(['a'],'photo.jpg',{type:'image/jpeg'});
 const input=r.root.findAllByType('input').find(i=>i.props.type==='file');await act(async()=>input.props.onChange({target:{files:[photo],value:'chosen'}}));
 await act(async()=>r.root.findAllByType('button').find(b=>b.props['aria-label']==='Take a photo').props.onClick());
 await act(async()=>r.root.findAllByType('button')[1].props.onClick());
 await act(async()=>r.update(h(ComposerPage,{...props,draft:{...draft,content:'Message'}})));assert.equal(publish().props.disabled,false);
 await act(async()=>r.root.findByType('form').props.onSubmit({preventDefault(){}}));
 const pdf=new File(['a'],'file.pdf',{type:'application/pdf'});
 await act(async()=>r.update(h(ComposerPage,{...props,draft:{...draft,file:pdf,preparedFile:pdf}})));assert.match(JSON.stringify(r.toJSON()),/file.pdf/);
 await act(async()=>r.root.findAllByType('button').find(b=>b.props['aria-label']==='Remove photo').props.onClick());
 assert.ok(events.some(e=>e[0]==='chooseFiles'&&e[1][0]===photo));assert.ok(events.some(e=>e[0]==='changeKind'&&e[1]==='story'));assert.ok(events.some(e=>e[0]==='setAgeRating'&&e[1]===13));assert.ok(events.some(e=>e[0]==='submit'));
}));
test('follow screen preserves ambiguous choices, candidate selection and busy guard',async()=>fixture(async({mount,events,requests,setters})=>{
 const choice={url:'https://example.org/',note:'note',reason:'uncertain'};
 const props={url:choice.url,sourceName:'Name',candidates:[{url:'https://example.org/rss',name:'Feed'}],sharedChoice:choice,working:false,...setters('setUrl,setSourceName,setCandidates,setSharedChoice,nav'),createPost:(...args)=>events.push(['createPost',...args]),followLink:async(...a)=>events.push(['follow',...a]),doAction:async f=>{await f()}};
 const r=await mount(h(FollowPage,props));
 assert.match(JSON.stringify(r.toJSON()),/Source URL/);assert.doesNotMatch(JSON.stringify(r.toJSON()),/Feed or search URL|Vinted/);
 await act(async()=>r.root.findByType('form').props.onSubmit({preventDefault(){}}));assert.equal(JSON.parse(requests[0][1].body).name,'Name');
 await act(async()=>r.root.findAllByType('input')[0].props.onChange({target:{value:'https://other.example/'}}));
 await act(async()=>r.root.findAllByType('input')[1].props.onChange({target:{value:'Other'}}));
 await act(async()=>r.root.findAllByType('button')[1].props.onClick());assert.ok(events.some(e=>e[0]==='createPost'&&e[1]===choice));
 await act(async()=>r.root.findAllByType('button')[2].props.onClick());assert.ok(events.some(e=>e[0]==='createPost'&&e[2]==='story'));
 await act(async()=>r.root.findAllByType('button')[3].props.onClick());assert.equal(JSON.parse(requests.at(-1)[1].body).url,props.candidates[0].url);
 await act(async()=>r.update(h(FollowPage,{...props,working:true,sharedChoice:null,candidates:[]})));const count=events.length;await act(async()=>r.root.findByType('form').props.onSubmit({preventDefault(){}}));assert.equal(events.length,count);assert.equal(r.root.findByType('button').props.disabled,true);
}));
