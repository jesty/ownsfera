import test from 'node:test';
import assert from 'node:assert/strict';
import React,{useState} from 'react';
import {act,create} from 'react-test-renderer';
import {PublicationOptions} from '../social/features/publications/publication-options.tsx';
import {CircleSettings} from '../social/features/circles/settings.tsx';
import {ComposerPage} from '../social/pages/composer.tsx';
import {GalleryDraft,StoryArt,StoryComposer} from '../social/publication-editor.tsx';
import {FollowPage} from '../social/pages/follow.tsx';
import {defaultStoryDesign} from '../src/shared/publication-design.ts';
const h=React.createElement;
async function fixture(fn){
 const old=new Map(),roots=[],events=[],requests=[];let providerResponse;
 const win={__VW_ACCOUNT_ID__:'profile'};
 for(const [k,v] of Object.entries({window:win,IS_REACT_ACT_ENVIRONMENT:true,fetch:async(url,init)=>{requests.push([url,init]);if(url==='/api/social/ad-providers'&&providerResponse)return providerResponse();return new Response('{}',{status:200})}})){old.set(k,Object.getOwnPropertyDescriptor(globalThis,k));Object.defineProperty(globalThis,k,{configurable:true,value:v})}
 const mount=async(element,options)=>{let r;await act(async()=>{r=create(element,options)});roots.push(r);return r};
 const setters=names=>Object.fromEntries(names.split(',').map(k=>[k,(...v)=>events.push([k,...v])]));
 try{await fn({mount,events,requests,setters,setProviderResponse:fn=>providerResponse=fn})}finally{for(const r of roots)await act(async()=>r.unmount());for(const [k,d] of old){if(d)Object.defineProperty(globalThis,k,d);else Reflect.deleteProperty(globalThis,k)}}
}
test('composer preserves validation, labels, attachments and publish action',async()=>fixture(async({mount,events,setters})=>{
 const draft={kind:'post',file:null,galleryFiles:[],storyDesign:defaultStoryDesign(),previewBusy:false,preparedFile:null,mediaPreview:null,content:'',link:'',title:'',adv:false,aiGenerated:false,adProviderId:'',...setters('changeKind,setStoryDesign,setPrimaryFile,setGalleryFiles,setMediaPreview,setPreparedFile,setFile,setContent,setLink,setTitle,setAdv,setAiGenerated,setAgeRating,setAdProviderId,chooseFiles')};
 const ref={current:{click:()=>events.push(['file-picker'])}};
 const props={draft,editCircles:()=>{},adProviders:[{id:'p',name:'Partner',type:'affiliate'}],working:false,submitPost:async()=>events.push(['submit']),messageInput:{current:null},cameraInput:ref,videoCameraInput:ref,libraryInput:ref,documentInput:ref,...setters('setPhotoToEdit,setError')};
 const r=await mount(h(ComposerPage,props));const publish=()=>r.root.findAllByType('button').find(b=>b.props.className==='sw-primary sw-publication-publish');
 assert.equal(publish().props.disabled,true);
 assert.equal(r.root.findByProps({className:'sw-publication-actions'}).findAllByType('p').length,0);
 await act(async()=>r.root.findByType('textarea').props.onChange({target:{value:'Message'}}));
 const dropdown=label=>r.root.findAllByType('select').find(b=>b.props['aria-label']===label);
 assert.equal(dropdown('Labels').props.title,'No labels');assert.equal(dropdown('Audience').props.title,'Public');assert.equal(dropdown('Ad provider').props.title,'No ADV');
 for(const value of ['adv','ai','13','clear'])await act(async()=>dropdown('Labels').props.onChange({target:{value}}));
 assert.equal(dropdown('Ad provider').findAllByType('option').some(o=>o.props.value==='p'),true);
 await act(async()=>dropdown('Ad provider').props.onChange({target:{value:'p'}}));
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
test('composer shows video help only for a selected video and retains restricted audience notice',async()=>fixture(async({mount,setters})=>{
 const draft={kind:'post',file:null,galleryFiles:[],storyDesign:defaultStoryDesign(),previewBusy:false,preparedFile:null,mediaPreview:null,content:'Message',link:'',title:'',adv:false,aiGenerated:false,adProviderId:'',...setters('changeKind,setStoryDesign,setPrimaryFile,setGalleryFiles,setMediaPreview,setPreparedFile,setFile,setContent,setLink,setTitle,setAdv,setAiGenerated,setAgeRating,setAdProviderId,chooseFiles')};
 const ref={current:null};
 const props={draft,visibility:{kind:'public'},editCircles:()=>{},adProviders:[],working:false,submitPost:async()=>{},messageInput:ref,cameraInput:ref,videoCameraInput:ref,libraryInput:ref,documentInput:ref,...setters('setPhotoToEdit,setError')};
 const r=await mount(h(ComposerPage,props));
 const footer=()=>r.root.findByProps({className:'sw-publication-actions'});
 const hints=()=>footer().findAllByType('p').map(n=>n.props.children);
 const video=new File(['a'],'video.mp4',{type:'video/mp4'});
 const photo=new File(['a'],'photo.jpg',{type:'image/jpeg'});
 const pdf=new File(['a'],'file.pdf',{type:'application/pdf'});
 const videoHint='Videos up to 60 MB are automatically compressed to a maximum of 15 MB. Other files: up to 15 MB.';
 const privateHint='Only your selected audience can read this publication.';
 const update=async(kind,file,visibility,previewBusy=false)=>act(async()=>r.update(h(ComposerPage,{...props,visibility,draft:{...draft,kind,file,preparedFile:previewBusy?null:file,previewBusy}})));
 for(const file of [null,photo,pdf,video,null]){
  await update('post',file,{kind:'public'});
  assert.deepEqual(hints(),file===video?[videoHint]:[]);
  assert.equal(footer().findByType('button').props.children,'Publish');
 }
 await update('story',video,{kind:'private'},true);
 assert.deepEqual(hints(),['Preparing video…',videoHint,privateHint]);
 assert.equal(footer().findByType('button').props.disabled,true);
 await update('story',video,{kind:'private'});
 assert.deepEqual(hints(),[videoHint,privateHint]);
 await update('story',photo,{kind:'private'});
 assert.deepEqual(hints(),[privateHint]);
 await update('story',null,{kind:'public'});
 assert.deepEqual(hints(),[]);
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

test('composer options and separate circle screen preserve draft after deleting selections',async()=>fixture(async({mount,events,setters,requests})=>{
 const circles=[{id:'one',owner:'me',name:'Friends',members:[]},{id:'two',owner:'me',name:'Family',members:[]}];
 const draft={kind:'post',file:null,galleryFiles:[],storyDesign:defaultStoryDesign(),previewBusy:false,preparedFile:null,mediaPreview:null,content:'Private draft',link:'',title:'',adv:false,aiGenerated:false,adProviderId:'',...setters('changeKind,setStoryDesign,setPrimaryFile,setGalleryFiles,setMediaPreview,setPreparedFile,setFile,setContent,setLink,setTitle,setAdv,setAiGenerated,setAgeRating,setAdProviderId,chooseFiles')};
 const ref={current:null};let selected,back;
 window.confirm=()=>true;
 function Probe(){
  const [available,setAvailable]=useState(circles),[visibility,setVisibility]=useState({kind:'public'}),[page,setPage]=useState('create');
  selected=visibility;back=()=>setPage('create');
  const action=async fn=>{await fn();if(requests.at(-1)[1].method==='DELETE')setAvailable(old=>old.filter(c=>!requests.at(-1)[0].endsWith('/'+c.id)))};
  return page==='circles'?h(CircleSettings,{circles:available,working:false,action}):h(ComposerPage,{draft,circles:available,visibility,setVisibility,editCircles:()=>setPage('circles'),adProviders:[],working:false,submitPost:async()=>events.push(['submit']),messageInput:ref,cameraInput:ref,videoCameraInput:ref,libraryInput:ref,documentInput:ref,...setters('setPhotoToEdit,setError')});
 }
 const r=await mount(h(Probe));
 const publication=()=>r.root.findByType('form');
 const dropdown=label=>publication().findAllByType('select').find(b=>b.props['aria-label']===label);
 const choose=value=>act(async()=>dropdown('Audience').props.onChange({target:{value}}));
 await choose('circle:one');await choose('circle:two');await choose('circle:one');assert.deepEqual(selected.circleIds,['two']);await choose('circle:one');
 assert.deepEqual(selected.circleIds,['two','one']);assert.equal(dropdown('Audience').props.title,'Friends, Family');
 const publish=()=>publication().findAllByType('button').find(n=>n.props.className==='sw-primary sw-publication-publish');
 assert.equal(publish().props.disabled,false);assert.equal(dropdown('Ad provider').props.disabled,true);
 await choose('edit');
 for(const id of ['one','two']){
  await act(async()=>r.root.findAllByType('button').find(b=>b.props.children==='Delete').props.onClick());
  assert.equal(requests.at(-1)[0],'/api/social/circles/'+id);
 }
 await act(async()=>back());
 assert.deepEqual(selected,{kind:'circles',circleIds:[]});assert.equal(publish().props.disabled,true);
 let prevented=0;await act(async()=>publication().props.onSubmit({preventDefault:()=>prevented++}));assert.equal(prevented,1);
 assert.equal(events.some(e=>e[0]==='submit'),false);
 assert.equal(publication().findByType('textarea').props.value,'Private draft');
 assert.equal(dropdown('Audience').findAllByType('option').some(o=>String(o.props.value).startsWith('circle:')),false);
 await choose('private');assert.equal(selected.kind,'private');assert.equal(publish().props.disabled,false);
 await choose('public');assert.equal(selected.kind,'public');assert.equal(dropdown('Ad provider').props.disabled,false);
}));

test('native selects fetch the latest custom affiliate and AdSense providers without filtering them by delivery settings',async()=>fixture(async({mount,requests,setProviderResponse})=>{
 const custom={id:'custom',name:'Custom affiliate advert',type:'affiliate',url:'https://example.test',bannerText:'Custom'};
 const adsense={id:'google',name:'Google provider',type:'adsense',publisherId:'ca-pub-1234567890123456',slotId:'1234567890'};
 setProviderResponse(()=>new Response(JSON.stringify({providers:[custom,adsense]})));
 function Probe(){
  const [adv,setAdv]=useState(false),[aiGenerated,setAiGenerated]=useState(false),[ageRating,setAgeRating]=useState(),[adProviderId,setAdProviderId]=useState(''),[visibility,setVisibility]=useState({kind:'public'});
  return h(PublicationOptions,{circles:[{id:'one',owner:'me',name:'Friends',members:[]}],visibility,setVisibility,editCircles:()=>{},working:false,adv,aiGenerated,ageRating,adProviderId,adProviders:[],setAdv,setAiGenerated,setAgeRating,setAdProviderId});
 }
 const r=await mount(h(Probe));const select=label=>r.root.findAllByType('select').find(n=>n.props['aria-label']===label);
 assert.equal(r.root.findAllByType('select').length,3);assert.equal(requests[0][0],'/api/social/ad-providers');
 const ads=()=>select('Ad provider').findAllByType('option').map(o=>o.props.children);
 assert.deepEqual(ads(),['No ADV',custom.name,adsense.name]);
 const choose=async(label,value)=>act(async()=>select(label).props.onChange({target:{value}}));
 await choose('Ad provider','custom');assert.equal(select('Ad provider').props.value,'custom');assert.equal(select('Labels').props.title,'ADV');
 assert.equal(select('Labels').findAllByType('option').find(o=>o.props.value==='adv').props.disabled,true);
 await choose('Labels','ai');await choose('Labels','16');assert.equal(select('Labels').props.title,'ADV, AI Generated, 16+');
 await choose('Labels','16');assert.equal(select('Labels').props.title,'ADV, AI Generated');
 await choose('Audience','circle:one');assert.equal(select('Ad provider').props.value,'');assert.equal(select('Ad provider').props.disabled,true);
 await choose('Audience','public');assert.equal(select('Ad provider').props.disabled,false);assert.deepEqual(ads(),['No ADV',custom.name,adsense.name]);
 setProviderResponse(()=>new Response(JSON.stringify({error:'Network error'}),{status:500}));
 const fallback=await mount(h(PublicationOptions,{circles:[],visibility:{kind:'public'},setVisibility:()=>{},editCircles:()=>{},working:false,adv:false,aiGenerated:false,adProviders:[custom],adProviderId:'',setAdv:()=>{},setAiGenerated:()=>{},setAgeRating:()=>{},setAdProviderId:()=>{}}));
 assert.ok(fallback.root.findAllByType('option').some(o=>o.props.value==='custom'));
}));

test('all story disclosure badges are anchored to the canvas stage, not the emoji toolbar',async()=>fixture(async({mount,setters})=>{
 const draft={kind:'story',file:null,galleryFiles:[],storyDesign:defaultStoryDesign(),previewBusy:false,preparedFile:null,mediaPreview:null,content:'',link:'',title:'',adv:true,aiGenerated:true,ageRating:16,adProviderId:'',...setters('changeKind,setStoryDesign,setPrimaryFile,setGalleryFiles,setMediaPreview,setPreparedFile,setFile,setContent,setLink,setTitle,setAdv,setAiGenerated,setAgeRating,setAdProviderId,chooseFiles')};
 const ref={current:null};
 const props={draft,editCircles:()=>{},adProviders:[],working:false,submitPost:async()=>{},messageInput:ref,cameraInput:ref,videoCameraInput:ref,libraryInput:ref,documentInput:ref,...setters('setPhotoToEdit,setError')};
 const r=await mount(h(ComposerPage,props));
 const stage=()=>r.root.findByProps({className:'sw-story-stage'});
 const badges=()=>stage().findAllByType('span').filter(n=>n.props.className?.includes('sw-adv-badge'));
 const composer=r.root.findByProps({className:'sw-story-composer'});
 assert.deepEqual(badges().map(n=>n.props.children),['ADV','AI Generated', [16,'+']]);
 assert.equal(composer.findAllByProps({className:'sw-emoji-picker'}).length,0);
 const emojiButton=composer.findByProps({'aria-label':'Add emoji',type:'button'});
 await act(async()=>emojiButton.props.onClick());
 assert.equal(composer.findByProps({className:'sw-emoji-picker'}).findAllByType('span').length,0);
 assert.equal(r.root.findAllByProps({className:'sw-adv-media'}).length,0);
 await act(async()=>r.update(h(ComposerPage,{...props,draft:{...draft,adv:false,aiGenerated:false,ageRating:undefined}})));
 assert.equal(badges().length,0);
 assert.equal(stage().findAllByProps({className:'sw-story-art sw-story-art-edit'}).length,1);
}));

test('story toolbar keeps text, emoji and color inline and reveals emoji choices only on demand',async()=>fixture(async({mount})=>{
 let current;
 function Probe(){
  const [design,setDesign]=useState(defaultStoryDesign());
  current=design;
  return h(StoryComposer,{design,onChange:setDesign,file:null,preview:null,onRemove:()=>{},t:s=>s});
 }
 const r=await mount(h(Probe));
 const toolbar=()=>r.root.findByProps({className:'sw-story-toolbar'});
 const toggle=()=>toolbar().findByProps({'aria-label':'Add emoji',type:'button'});
 const panel=()=>toolbar().findAllByProps({className:'sw-emoji-picker'});
 const click=async node=>act(async()=>node.props.onClick());
 assert.deepEqual(toolbar().children.map(n=>n.props['aria-label']),['Add text','Add emoji','Background color','Add face mask']);
 assert.equal(toolbar().findAllByType('label').length,0);
 assert.equal(toggle().props['aria-expanded'],false);
 assert.equal(panel().length,0);
 await click(toggle());
 assert.equal(toggle().props['aria-expanded'],true);
 assert.equal(toggle().props['aria-controls'],panel()[0].props.id);
 assert.equal(panel()[0].findAllByType('button').length,12);
 await click(toggle());assert.equal(panel().length,0);
 await click(toggle());
 await act(async()=>toolbar().props.onBlur({relatedTarget:{},currentTarget:{contains:()=>true}}));
 assert.equal(panel().length,1);
 await act(async()=>toolbar().props.onBlur({relatedTarget:{},currentTarget:{contains:()=>false}}));
 assert.equal(panel().length,0);
 await click(toggle());
 await act(async()=>toolbar().props.onKeyDown({key:'Escape',preventDefault(){}}));
 assert.equal(panel().length,0);
 await click(toggle());
 await click(panel()[0].findByProps({'aria-label':'❤️'}));
 assert.equal(current.layers.length,1);assert.equal(current.layers[0].text,'❤️');
 const remove=r.root.findByProps({'aria-label':'Remove overlay',type:'button'});assert.equal(remove.findByType('svg').props['data-icon'],'delete');
 assert.equal(panel().length,0);
 await click(toggle());await click(toolbar().findByProps({'aria-label':'Add text'}));
 assert.equal(panel().length,0);assert.equal(r.root.findAllByProps({className:'sw-story-context sw-story-new-text'}).length,1);
 await click(toggle());
 await click(toolbar().findByProps({'aria-label':'Background color'}));
 assert.equal(panel().length,0);
 await act(async()=>toolbar().findByProps({'aria-label':'Background color'}).props.onChange({target:{value:'#123456'}}));
 assert.equal(current.background,'#123456');
 for(let i=1;i<12;i++){
  await click(toggle());await click(panel()[0].findByProps({'aria-label':'🔥'}));
 }
 assert.equal(current.layers.length,12);assert.equal(toggle().props.disabled,true);
 assert.equal(panel().length,0);
}));

test('face-mask editor uses one circle for every opaque sticker and has no text editor',async()=>fixture(async({mount})=>{
 const photo=new File(['a'],'photo.jpg',{type:'image/jpeg'});
 const circles=[{id:'one',owner:'me',name:'Friends',members:[]},{id:'two',owner:'me',name:'Family',members:[]}];
 let current;
 function Probe(){
  const [design,setDesign]=useState(defaultStoryDesign());
  current=design;
  return h(StoryComposer,{design,onChange:setDesign,file:photo,preview:'data:image/jpeg;base64,AA',onRemove:()=>{},circles,t:s=>s});
 }
 const r=await mount(h(Probe));
 const button=()=>r.root.findByProps({'aria-label':'Add face mask'});
 const panel=()=>r.root.findByProps({className:'sw-story-context sw-story-mask-context'});
 const choose=async value=>act(async()=>panel().findByType('select').props.onChange({target:{value}}));
 const add=()=>act(async()=>button().props.onClick());
 assert.equal(button().props.disabled,false);
 await add();assert.equal(current.faceMask.stickers.length,1);assert.equal(current.faceMask.circleId,'');
 assert.equal(panel().findAllByType('textarea').length,0);
 assert.equal(panel().findByProps({'aria-label':'Remove overlay',type:'button'}).findByType('svg').props['data-icon'],'delete');
 await choose('one');
 await act(async()=>panel().findByProps({type:'range'}).props.onChange({target:{value:'45'}}));
 const id=current.faceMask.stickers[0].id;
 await act(async()=>r.root.findByType(StoryArt).props.onMove(id,25,30));
 assert.deepEqual(current.faceMask.stickers[0],{id,x:25,y:30,size:45});
 await add();assert.equal(current.faceMask.stickers.length,2);assert.equal(panel().findByType('select').props.value,'one');
 await choose('two');assert.equal(current.faceMask.circleId,'two');
 await act(async()=>r.root.findByType(StoryArt).props.onSelect(id));
 assert.equal(panel().findByType('select').props.value,'two');
 for(let i=0;i<2;i++){
  await act(async()=>r.root.findByType(StoryArt).props.onSelect(current.faceMask.stickers[0].id));
  await act(async()=>panel().findAllByType('button').find(b=>b.props['aria-label']==='Remove overlay').props.onClick());
 }
 assert.equal(current.faceMask,undefined);
}));

test('composer media controls precede the message and More keeps the three selects and draft values mounted',async()=>fixture(async({mount,setters})=>{
 const ref={current:null};
 function Probe(){
  const [detailsOpen,setDetailsOpen]=useState(false),[kind,changeKind]=useState('post'),[title,setTitle]=useState(' retained title'),[content,setContent]=useState('Draft');
  const draft={kind,changeKind,detailsOpen,setDetailsOpen,title,setTitle,content,setContent,file:null,galleryFiles:[],storyDesign:defaultStoryDesign(),previewBusy:false,preparedFile:null,mediaPreview:null,link:'',adv:false,aiGenerated:false,adProviderId:'',...setters('setStoryDesign,setPrimaryFile,setGalleryFiles,setMediaPreview,setPreparedFile,setFile,setLink,setAdv,setAiGenerated,setAgeRating,setAdProviderId,chooseFiles')};
  return h(ComposerPage,{draft,visibility:{kind:'private'},editCircles:()=>{},adProviders:[],working:false,submitPost:async()=>{},messageInput:ref,cameraInput:ref,videoCameraInput:ref,libraryInput:ref,documentInput:ref,...setters('setPhotoToEdit,setError')});
 }
 const r=await mount(h(Probe));
 const more=()=>r.root.findByProps({className:'sw-publication-more-link'});
 const panel=()=>r.root.findByProps({className:'sw-publication-details'});
 const order=()=>r.root.findByType('form').children.map(n=>n.props?.className);
 for(const kind of ['post','story']){
  if(kind==='story')await act(async()=>r.root.findAllByType('button').find(n=>n.props.children==='Story').props.onClick());
  const classes=order();
  assert.ok(classes.findIndex(c=>c?.startsWith('sw-camera-controls'))<classes.indexOf('sw-publication-message'));
  assert.ok(classes.indexOf('sw-publication-message')<classes.indexOf('sw-publication-more-link'));
  assert.ok(classes.indexOf('sw-publication-more-link')<classes.indexOf('sw-publication-details'));
  assert.equal(panel().props.hidden,true);
  assert.equal(more().props.children,'More...');
  assert.equal(more().props['aria-controls'],panel().props.id);
  await act(async()=>more().props.onClick());
  assert.equal(panel().props.hidden,false);
  assert.equal(more().props['aria-expanded'],true);
  assert.equal(more().props.children,'Less...');
  assert.equal(panel().findAllByType('select').length,3);
  assert.ok(panel().findAllByType('input').some(n=>n.props.value===' retained title'));
  await act(async()=>more().props.onClick());
  assert.equal(panel().props.hidden,true);
  assert.equal(more().props['aria-expanded'],false);
  assert.equal(r.root.findByType('textarea').props.value,'Draft');
 }
}));

test('photo face mask controls share the circle across stickers and allow resize and removal',async()=>fixture(async({mount})=>{
 const {PhotoMaskEditor}=await import('../social/features/publications/photo-mask-editor.tsx');
 let mask;
 function Probe(){const [value,setValue]=useState();mask=value;return h(PhotoMaskEditor,{url:'data:image/jpeg;base64,AA',mask:value,onChange:setValue,circles:[{id:'one',name:'Family'}],canAdd:true,t:s=>s,alt:'Photo'})}
 const r=await mount(h(Probe));
 const add=()=>r.root.findByProps({'aria-label':'Add face mask',title:'Add face mask'});
 await act(async()=>add().props.onClick());assert.equal(mask.stickers.length,1);
 await act(async()=>r.root.findByType('select').props.onChange({target:{value:'one'}}));
 await act(async()=>add().props.onClick());assert.equal(mask.circleId,'one');assert.equal(mask.stickers.length,2);
 await act(async()=>r.root.findByProps({type:'range'}).props.onChange({target:{value:'50'}}));assert.equal(mask.stickers[1].size,50);
 await act(async()=>r.root.findByProps({'aria-label':'Remove overlay',title:'Remove overlay'}).props.onClick());assert.equal(mask.stickers.length,1);
 await act(async()=>r.root.findAllByProps({'aria-label':'Add face mask'}).find(n=>n.props['aria-pressed']!==undefined).props.onClick());
 await act(async()=>r.root.findByProps({'aria-label':'Remove overlay',title:'Remove overlay'}).props.onClick());assert.equal(mask,undefined);
}));


test('gallery puts the edit pencil and privacy sticker together and preserves mask editing',async()=>fixture(async({mount,events})=>{
 const oldReader=Object.getOwnPropertyDescriptor(globalThis,'FileReader');
 class Reader{readAsDataURL(){this.result='data:image/jpeg;base64,AA';this.onload()}}
 Object.defineProperty(globalThis,'FileReader',{configurable:true,value:Reader});
 try{
  const file=new File(['photo'],'one.jpg',{type:'image/jpeg'}),prepare=async f=>f,circles=[{id:'one',name:'Family'}];
  let mask;
  function Probe(){const [value,setValue]=useState();mask=value;return h(GalleryDraft,{files:[file],onChange:()=>{},onEdit:i=>events.push(['edit',i]),t:s=>s,prepare,masks:new Map(value?[[file,value]]:[]),onMask:(_,v)=>setValue(v),circles,publicAudience:true})}
  const r=await mount(h(Probe));
  const controls=()=>r.root.findByProps({className:'sw-draft-photo-edit-tools'});
  const edit=()=>controls().findByProps({'aria-label':'Edit photo'});
  const privacy=()=>controls().findByProps({'aria-label':'Add face mask'});
  assert.deepEqual(controls().findAllByType('button').map(b=>b.props['aria-label']),['Edit photo','Add face mask']);
  assert.equal(edit().findByType('svg').props['data-icon'],'edit');
  assert.equal(r.root.findAllByProps({className:'sw-photo-mask-tools'}).length,0);
  await act(async()=>edit().props.onClick());assert.deepEqual(events,[['edit',0]]);
  await act(async()=>privacy().props.onClick());assert.equal(mask.stickers.length,1);assert.equal(edit().props.disabled,true);
  await act(async()=>r.root.findByType('select').props.onChange({target:{value:'one'}}));assert.equal(mask.circleId,'one');
  await act(async()=>r.root.findByProps({'aria-label':'Remove overlay',title:'Remove overlay'}).props.onClick());
  assert.equal(mask,undefined);assert.equal(edit().props.disabled,false);
  assert.equal(r.root.findAllByProps({className:'sw-photo-mask-tools'}).length,0);
 }finally{if(oldReader)Object.defineProperty(globalThis,'FileReader',oldReader);else Reflect.deleteProperty(globalThis,'FileReader')}
}));
