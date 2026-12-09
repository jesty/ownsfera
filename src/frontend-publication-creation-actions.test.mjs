import test from 'node:test';
import assert from 'node:assert/strict';
import {publicationCreationActions} from '../social/features/publications/creation-actions.ts';
const names='setKind,setAdv,setAiGenerated,setAgeRating,setAdProviderId,setTitle,setContent,setLink,setFile';
function fixture(){
 const events=[];const cb=name=>(...args)=>events.push([name,...args]);
 const draft=Object.fromEntries(names.split(',').map(name=>[name,cb(name)]));
 const actions=publicationCreationActions({draft,nav:cb('nav'),setSharePost:cb('share'),setError:cb('error'),setAlreadyFollowingNotice:cb('notice'),clearFollowChoice:cb('clearChoice')});
 return {events,actions};
}
test('creation actions preserve draft resets, capture and ambiguous follow choices',()=>{
 const {events,actions}=fixture();
 actions.startPost('story');assert.deepEqual(events,[['setFile',null],['setAdv',false],['setAiGenerated',false],['setAgeRating',undefined],['setAdProviderId',''],['setTitle',''],['setContent',''],['setLink',''],['setKind','story'],['nav','/social/create']]);
 events.length=0;const photo=new File(['a'],'photo.jpg',{type:'image/jpeg'});actions.captureMedia('post',photo);assert.deepEqual(events[0],['setKind','post']);assert.deepEqual(events.slice(-2),[['setFile',photo],['nav','/social/create']]);
 events.length=0;actions.createFromChoice({note:'Shared note',url:'https://example.org/rss'});assert.ok(events.some(e=>e[0]==='setContent'&&e[1]==='Shared note'));assert.deepEqual(events.slice(-3),[['setLink','https://example.org/rss'],['clearChoice'],['nav','/social/create']]);
 events.length=0;actions.createFromChoice({note:'Shared note',url:'https://example.org/rss'},'story');assert.deepEqual(events[0],['setKind','story']);
});
test('sharing actions preserve URL checks, private media protection and native publication title handling',async()=>{
 const previousWindow=Object.getOwnPropertyDescriptor(globalThis,'window');Object.defineProperty(globalThis,'window',{configurable:true,value:{}});
 const previous=Object.getOwnPropertyDescriptor(globalThis,'location');Object.defineProperty(globalThis,'location',{configurable:true,value:{origin:'https://instance.example'}});
 try{
 const {events,actions}=fixture();await actions.openShare({title:'Invalid',link:'javascript:alert(1)'});assert.deepEqual(events,[['error','No shareable link']]);
 events.length=0;await actions.openShare({title:'  ',link:'https://example.org/post',image:'/api/images/private.jpg'});assert.deepEqual(events,[['share',{title:'Post',url:'https://example.org/post',image:null}]]);
 events.length=0;await actions.openShare({title:'Example',link:'https://example.org/post',image:'https://example.org/photo.jpg'});assert.equal(events[0][1].image,'https://example.org/photo.jpg');
 events.length=0;const url='https://instance.example/social/u/'+'a'.repeat(40)+'/post/12345678-1234-1234-1234-123456789012';actions.shareOnSecondWatch({title:'Native',url},'story');assert.ok(events.some(e=>e[0]==='setTitle'&&e[1]===''));assert.deepEqual(events.slice(-3),[['notice',false],['error',''],['nav','/social/create']]);
 events.length=0;actions.shareOnSecondWatch({title:'x'.repeat(150),url:'https://example.org/post'},'post');assert.equal(events.find(e=>e[0]==='setTitle')[1].length,120);
 }finally{if(previousWindow)Object.defineProperty(globalThis,'window',previousWindow);else Reflect.deleteProperty(globalThis,'window');if(previous)Object.defineProperty(globalThis,'location',previous);else Reflect.deleteProperty(globalThis,'location')}
});
