import test from 'node:test';
import assert from 'node:assert/strict';
import type {IncomingMessage,ServerResponse} from 'node:http';
import {handleStaticRoute,loadStaticAssets} from './server/static-routes.js';
import {fileURLToPath} from 'node:url';
const assets=()=>loadStaticAssets(fileURLToPath(new URL('../web/',import.meta.url)));
async function call(path:string,method='GET'){
 const headers:Record<string,string>={};let payload:unknown;let status=0;
 const req={method} as IncomingMessage;
 const res={writeHead:(code:number,h:Record<string,string>)=>{status=code;Object.assign(headers,h)},end:(value:unknown)=>{payload=value}} as unknown as ServerResponse;
 const handled=await handleStaticRoute(req,res,new URL(path,'http://localhost'),await assets());
 return {handled,status,headers,payload};
}
test('PWA manifest and service worker preserve content type and cache policy',async()=>{
 const manifest=await call('/manifest.webmanifest');assert.equal(manifest.status,200);assert.equal(manifest.headers['Content-Type'],'application/manifest+json');assert.equal(manifest.headers['Cache-Control'],'public, max-age=3600');
 const sw=await call('/sw.js');assert.equal(sw.headers['Service-Worker-Allowed'],'/');assert.equal(sw.headers['Cache-Control'],'no-store');
});
test('canonical PWA icons render PNG and unrelated requests fall through',async()=>{
 const current=await call('/icon-192.png'),large=await call('/icon-512.png');assert.equal(current.headers['Content-Type'],'image/png');assert.equal(large.headers['Content-Type'],'image/png');assert.notDeepEqual(current.payload,large.payload);
 for(const [path,method] of [['/api/state','GET'],['/icon.svg','POST'],['/secret.txt','GET']])assert.equal((await call(path,method)).handled,false);
});
test('device enrollment HTML keeps CSP and private cache policy',async()=>{
 const r=await call('/devices/add');assert.equal(r.status,200);assert.equal(r.headers['Cache-Control'],'private, no-store');assert.match(r.headers['Content-Security-Policy'],/frame-ancestors 'none'/);
});
