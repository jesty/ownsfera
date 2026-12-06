import test from 'node:test';
import assert from 'node:assert/strict';
import type {IncomingMessage,ServerResponse} from 'node:http';
import {handleShareTarget} from './server/share-target.js';
type Deps=NonNullable<Parameters<typeof handleShareTarget>[4]>;
const owner='u_'+'a'.repeat(40),profile='u_'+'b'.repeat(40);
const identity={id:owner,name:'Test',provider:'local' as const};
const photo={bytes:Buffer.from('photo'),name:'photo.jpg',type:'image/jpeg'};
async function call(overrides:Partial<Deps>={},method='POST',path='/share-target',guest=false){
 let status=0,location='',stashed:unknown;
 const deps:Deps={correctOrigin:()=>true,localIdentity:()=>identity,session:()=>identity,defaultProfile:()=>profile,parseShare:async()=>({params:new URLSearchParams()}),stashSharedFile:(id,file)=>{stashed={id,file};return 'token'},...overrides};
 const res={writeHead:(code:number,headers:Record<string,string>)=>{status=code;location=headers.Location},end(){}} as unknown as ServerResponse;
 const handled=await handleShareTarget({method} as IncomingMessage,res,new URL(path,'https://example.org'),guest,deps);
 return {handled,status,url:new URL(location||'/', 'https://example.org'),stashed};
}
test('share target rejects wrong method, origin, missing session and malformed multipart',async()=>{
 assert.equal((await call({},'GET')).handled,false);
 assert.equal((await call({},'POST','/other')).handled,false);
 const origin=await call({correctOrigin:()=>false,parseShare:async()=>{throw Error('must not parse')}});
 assert.equal(origin.status,303);assert.equal(origin.url.searchParams.get('shareError'),'Share origin not allowed');
 const anonymous=await call({session:()=>null});assert.equal(anonymous.status,303);assert.equal(anonymous.url.pathname,'/');
 const invalid=await call({parseShare:async()=>{throw Error('Invalid shared file form')}});assert.equal(invalid.status,303);assert.equal(invalid.url.searchParams.get('shareError'),'Invalid shared file form');
});
test('photo takes priority over links, and uses the selected profile',async()=>{
 for(const url of ['https://www.vinted.it/catalog?search_text=coat','https://example.org/article','']){
  const result=await call({parseShare:async()=>({params:new URLSearchParams({url,text:'Caption'}),file:photo})},'POST','/share-target',true);
  assert.equal(result.status,303);assert.equal(result.url.pathname,'/social/create');assert.equal(result.url.searchParams.get('upload'),'token');assert.equal(result.url.searchParams.get('profile'),profile);assert.equal(result.url.searchParams.get('text'),'Caption');assert.equal(result.url.searchParams.get('url'),url||null);assert.deepEqual(result.stashed,{id:profile,file:photo});
 }
});
test('link-only and text-only shares retain their destinations',async()=>{
 const link=await call({parseShare:async()=>({params:new URLSearchParams({url:'https://example.org/article',text:'Caption'})})});
 assert.equal(link.status,303);assert.equal(link.url.pathname,'/social/follow');assert.equal(link.url.searchParams.get('add'),'https://example.org/article');assert.equal(link.url.searchParams.get('note'),'Caption');
 const note=await call({parseShare:async()=>({params:new URLSearchParams({text:'Caption'})})});
 assert.equal(note.status,303);assert.equal(note.url.pathname,'/social/create');assert.equal(note.url.searchParams.get('text'),'Caption');
});
