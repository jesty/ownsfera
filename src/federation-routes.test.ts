import test,{after} from 'node:test';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import type {IncomingMessage,ServerResponse} from 'node:http';
const root=await mkdtemp(join(tmpdir(),'ownsfera-federation-routes-'));
process.env.WATCH_DATA_DIR=root;
const {publicComments,handleFederationKeys}=await import('./modules/federation/routes.js');
after(()=>rm(root,{recursive:true,force:true}));
function fixture(method:string){
 let status=0,payload='';const headers:Record<string,string>={};
 const req={method,headers:{}} as IncomingMessage;
 const res={setHeader:(key:string,value:string)=>{headers[key]=value},writeHead:(code:number)=>{status=code},end:(value?:string)=>{payload=value||''}} as unknown as ServerResponse;
 return {req,res,headers,status:()=>status,payload:()=>payload};
}
test('federated comment preflight keeps CORS and does not access storage',async()=>{
 const f=fixture('OPTIONS');
 const url=new URL('https://instance.example/social/u/'+'a'.repeat(40)+'/post/12345678-1234-1234-1234-123456789abc/comments');
 assert.equal(await publicComments(f.req,f.res,url),true);assert.equal(f.status(),204);assert.equal(f.headers['Access-Control-Allow-Origin'],'*');
});
test('federation key rotation rejects non-administrators',async()=>{
 const f=fixture('POST');assert.equal(await handleFederationKeys(f.req,f.res,'federation/rotate-all','POST',{id:'u_'+'a'.repeat(40),name:'Test',provider:'passkey'},false),true);assert.equal(f.status(),403);
});
test('federation handlers leave unrelated paths untouched',async()=>{
 const f=fixture('GET');assert.equal(await publicComments(f.req,f.res,new URL('https://instance.example/other')),false);assert.equal(f.status(),0);
});

test('instance discovery serves only the ownsfera GET path and exposes no private key',async()=>{
 const f=fixture('GET');
 assert.equal(await publicComments(f.req,f.res,new URL('https://instance.example/.well-known/ownsfera.json')),true);
 assert.equal(f.status(),200);
 const data=JSON.parse(f.payload());
 assert.equal(data.version,1);assert.equal(data.profileKeys,true);assert.match(data.publicKey,/BEGIN PUBLIC KEY/);assert.equal(data.privateKey,undefined);
 const old=fixture('GET');assert.equal(await publicComments(old.req,old.res,new URL('https://instance.example/.well-known/secondwatch.json')),false);
 const wrongMethod=fixture('POST');assert.equal(await publicComments(wrongMethod.req,wrongMethod.res,new URL('https://instance.example/.well-known/ownsfera.json')),false);
});
