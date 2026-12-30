import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import type {IncomingMessage,ServerResponse} from 'node:http';
import type {Identity} from './auth.js';
import type {Post,SocialUser} from './modules/feed/types.js';
import type {SocialMutate} from './modules/profiles/mutations.js';
import {handlePublicationWrites} from './modules/publications/routes.js';
import {applyPublicationEdit} from './modules/publications/edit.js';
import {storyExpiresAt} from './shared/publication-placement.js';

const owner='u_'+'a'.repeat(40);
const identity={id:owner,name:'Owner',provider:'passkey'} as Identity;
const stamp='2026-12-01T10:00:00.000Z';
const publication=(type:'post'|'story'='post'):Post=>({id:'11111111-1111-4111-8111-111111111111',type,title:'Title',text:'Original',image:null,link:null,createdAt:stamp,updatedAt:stamp,storyDesign:type==='story'?{background:'#7446d9',layers:[]}:undefined});
test('editing preserves original publication date and only marks real changes',()=>{
 const post=publication();
 assert.equal(applyPublicationEdit(post,{title:'Title',text:'Original'}).editedAt,undefined);
 const result=applyPublicationEdit(post,{text:'Revised'},'2026-12-02T10:00:00.000Z');
 assert.equal(result.createdAt,stamp);
 assert.equal(result.editedAt,'2026-12-02T10:00:00.000Z');
 assert.equal(result.updatedAt,result.editedAt);
 assert.equal(result.text,'Revised');
 assert.equal(applyPublicationEdit(result,{text:'Revised'},'2026-12-03T10:00:00.000Z').editedAt,result.editedAt);
});
test('story design can be changed without extending its expiry',()=>{
 const story=publication('story'),expiry=storyExpiresAt(story);
 applyPublicationEdit(story,{storyDesign:{background:'#112233',layers:[{id:'one',text:'Hello',x:50,y:50,size:8,color:'#ffffff'}]}},'2026-12-02T10:00:00.000Z');
 assert.equal(storyExpiresAt(story),expiry);
 assert.equal(story.storyDesign?.layers[0].text,'Hello');
});
test('edits reject invalid fields, empty content and unsafe story masks',()=>{
 const post=publication();
 assert.throws(()=>applyPublicationEdit(post,{text:8}),/Invalid publication edit/);
 assert.throws(()=>applyPublicationEdit(post,{link:'javascript:alert(1)'}),/Invalid publication link/);
 assert.throws(()=>applyPublicationEdit(post,{title:'',text:''}),/Post cannot be empty/);
 assert.throws(()=>applyPublicationEdit(post,{storyDesign:{background:'#000000',layers:[]}}),/Only stories/);
 const story=publication('story');
 assert.throws(()=>applyPublicationEdit(story,{storyDesign:{background:'#000000',layers:[],faceMask:{circleId:'bad',stickers:[]}}}),/Invalid face mask/);
 assert.equal(post.editedAt,undefined);
});
async function request(payload:unknown,actor:Identity,mutate:SocialMutate,postId='11111111-1111-4111-8111-111111111111'){
 const req=Object.assign(Readable.from([JSON.stringify(payload)]),{method:'PUT',headers:{}}) as IncomingMessage;
 let status=0,result:any;
 const res={writeHead:(code:number)=>{status=code},end:(value:string)=>{result=JSON.parse(value)}} as unknown as ServerResponse;
 await handlePublicationWrites(req,res,new URL('https://example.test/api/social/posts'),`posts/${postId}`,'PUT',actor,mutate);
 return {status,result};
}
test('edit route uses authenticated owner scope and keeps existing post ID',async()=>{
 const post=publication();
 const mut:SocialMutate=async(id,actor,fn)=>{assert.equal(id,owner);assert.equal(actor.id,owner);return fn({posts:[post]} as SocialUser)};
 const result=await request({text:'Edited by owner'},identity,mut);
 assert.equal(result.status,200);
 assert.equal(result.result.post.id,post.id);
 assert.equal(result.result.post.text,'Edited by owner');
 assert.equal(result.result.post.createdAt,stamp);
});
test('edit route rejects missing publications and expired stories',async()=>{
 const mut:SocialMutate=async(_id,_actor,fn)=>fn({posts:[]} as unknown as SocialUser);
 await assert.rejects(request({text:'X'},identity,mut),/Post not found/);
 const story=publication('story');
 const withStory:SocialMutate=async(_id,_actor,fn)=>fn({posts:[story]} as SocialUser);
 await assert.rejects(request({text:'X'},identity,withStory),/Post not found/);
});
