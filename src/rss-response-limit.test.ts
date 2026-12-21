import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readHttp,rssMaxResponseBytes} from './modules/feed/http-client.js';

test('RSS response limit accepts large feeds and bounds configuration',()=>{
 const key='RSS_MAX_RESPONSE_BYTES';
 const previous=process.env[key];
 try{
  delete process.env[key];
  assert.equal(rssMaxResponseBytes(),10_485_760);
  assert.ok(rssMaxResponseBytes()>2_780_000);
  process.env[key]='5000000';
  assert.equal(rssMaxResponseBytes(),5_000_000);
  for(const invalid of ['0','NaN','5000000.5','999999999']){
   process.env[key]=invalid;
   assert.equal(rssMaxResponseBytes(),10_485_760);
  }
 }finally{
  if(previous===undefined)delete process.env[key];
  else process.env[key]=previous;
 }
});

test('feed HTTP reader rejects private destinations',async()=>{
 await assert.rejects(readHttp('http://127.0.0.1/feed'),/Private network address/);
});
