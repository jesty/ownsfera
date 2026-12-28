import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {CreatePicker} from '../social/app/create-picker.tsx';
import {Img} from '../social/components/image.tsx';
import {AdvBadge,AiBadge,AgeBadge,AdvMedia} from '../social/components/disclosure-badges.tsx';
import {ShareButton,ShareDialog} from '../social/features/sharing/share-dialog.tsx';
import {StoryScreen,StoryStrip,PublicStories} from '../social/features/stories/story-viewer.tsx';
const render=(component,props={})=>renderToStaticMarkup(React.createElement(component,props));
const withBrowser=fn=>{const old=Object.getOwnPropertyDescriptor(globalThis,'window');Object.defineProperty(globalThis,'window',{configurable:true,value:{}});try{return fn()}finally{if(old)Object.defineProperty(globalThis,'window',old);else Reflect.deleteProperty(globalThis,'window')}};
test('image and disclosure components preserve labels and fallbacks',()=>withBrowser(()=>{
 assert.match(render(Img,{alt:'Source',fallback:'SR'}),/SR/);
 assert.equal(render(Img,{alt:'Source',blankOnError:true}),'');
 assert.match(render(Img,{alt:'Photo',src:'https://example.com/image.jpg',wide:true}),/sw-image wide/);
 assert.match(render(AdvBadge),/Advertising/);assert.match(render(AiBadge),/AI Generated/);assert.match(render(AgeBadge,{age:18}),/18\+/);
 assert.match(render(AdvMedia,{adv:true,ai:true,age:16,visual:true,children:'Content'}),/sw-adv-media/);
 assert.equal(render(AdvMedia,{visual:false,children:'Content'}),'Content');
}));
test('sharing controls and story strip retain accessible labels',()=>withBrowser(()=>{
 assert.match(render(ShareButton,{onClick(){}}),/aria-label="Share"/);
 assert.match(render(ShareDialog,{post:{title:'Example',url:'https://example.com/',image:null},close(){},onCreate(){}}),/Share post/);
 const feed={slug:'example',name:'Example',items:[]};
 assert.match(render(StoryStrip,{feeds:[feed],onStory(){},onFeed(){}}),/Stories of Example/);
 assert.match(render(PublicStories,{feed:{...feed,type:'user',items:[{id:'story',type:'story',publishedAt:new Date().toISOString()}]}}),/Stories of Example/);
 assert.doesNotMatch(render(PublicStories,{feed}),/Stories of Example/);
 assert.equal(render(StoryScreen,{feeds:[],feedStart:0,close(){},markSeen(){},openFeed(){},openPublication(){},commentsOpen:false,renderComments(){},renderMenu(){}}),'');
}));

test('create menu follows sources without advertising marketplace searches',()=>withBrowser(()=>{
 const html=render(CreatePicker,{dialogRef:{current:null},close(){},startPost(){},follow(){},scan(){}});
 assert.match(html,/Follow a source/);assert.match(html,/Enter a feed or website URL/);
 assert.doesNotMatch(html,/Vinted|Follow a new feed or search/);
 assert.match(html,/Scan QR code/);
}));

test('restricted story badges use the same flat visibility symbols as publication controls',()=>withBrowser(()=>{
 const item={id:'story',title:'Private story',description:'Text',link:'',image:null,type:'story',publishedAt:new Date().toISOString(),restricted:true};
 const screen=restrictedAudience=>render(StoryScreen,{feeds:[{slug:'example',name:'Example',type:'user',items:[{...item,restrictedAudience}]}],feedStart:0,close(){},markSeen(){},openFeed(){},openPublication(){},commentsOpen:false,renderComments(){},renderMenu(){}});
 for(const [audience,icon,label] of [['circles','circles','Trusted circles'],['private','private','Only me'],[undefined,'lock','Restricted publication']]){
  const html=screen(audience);assert.match(html,new RegExp('data-icon="'+icon+'"'));assert.match(html,new RegExp('title="'+label+'"'));assert.doesNotMatch(html,/🔒/);
 }
}));
