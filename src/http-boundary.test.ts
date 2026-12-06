import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import type {IncomingMessage,ServerResponse} from 'node:http';
import {body,html,socialHtml,applySecurityHeaders,redirect} from './server/http.js';
const request=(text:string)=>Readable.from([Buffer.from(text)]) as unknown as IncomingMessage;
test('HTTP body accepts objects and rejects arrays, null and oversized payloads',async()=>{assert.deepEqual(await body(request('{"ok":true}')),{ok:true});for(const value of ['null','[]','42'])await assert.rejects(body(request(value)),/Invalid JSON body/);await assert.rejects(body(request('{"ok":true}'),2),/Request too large/);});
function response(){const headers:Record<string,string>={};let content='';const res={setHeader:(key:string,value:string)=>{headers[key]=value},writeHead:(_status:number,values:Record<string,string>)=>Object.assign(headers,values),end:(value:string)=>{content=value}} as unknown as ServerResponse;return {res,headers,content:()=>content};}
test('HTML responses bind script nonces to their CSP and preserve cache policy',()=>{for(const render of [html,socialHtml]){const r=response();render(r.res,'<script>test()</script>');const nonce=/nonce="([^"]+)"/.exec(r.content())?.[1];assert.ok(nonce);assert.ok(r.headers['Content-Security-Policy'].includes("'nonce-"+nonce+"'"));assert.equal(r.headers['Cache-Control'],render===html?'no-store':'private, no-store');assert.ok(r.headers['Content-Security-Policy'].includes("frame-ancestors 'none'"));}});
test('baseline security headers are retained',()=>{const r=response();applySecurityHeaders(r.res);assert.equal(r.headers['X-Frame-Options'],'DENY');assert.equal(r.headers['X-Content-Type-Options'],'nosniff');assert.equal(r.headers['Permissions-Policy'],'geolocation=(), microphone=()');});

test('share POST redirects explicitly switch to GET without changing other redirects',()=>{for(const expected of [302,303] as const){let status=0;let headers:Record<string,string>={};const res={writeHead:(code:number,values:Record<string,string>)=>{status=code;headers=values},end:()=>{}} as unknown as ServerResponse;if(expected===302)redirect(res,'/social/create');else redirect(res,'/social/create',303);assert.equal(status,expected);assert.equal(headers.Location,'/social/create');assert.equal(headers['Cache-Control'],'no-store')}});
