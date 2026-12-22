import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {chromium} from 'playwright';
import {marketplacePageContextOptions} from '../src/modules/searches/browser-context-options.ts';

// This fixture is intentionally not a marketplace or challenge test. No public
// network target is accepted, and no browser identification setting is changed.
test('native Chromium User-Agent is stable across local navigations and context preferences',{timeout:60000},async()=>{
 const server=createServer((req,res)=>{
  res.setHeader('content-type','application/json');
  res.setHeader('cache-control','no-store');
  res.end(JSON.stringify({userAgent:req.headers['user-agent']||''}));
 });
 server.listen(0,'127.0.0.1');
 let browser;
 try {
  await once(server,'listening');
  const address=server.address();
  assert.ok(address&&typeof address!=='string');
  const origin='http://127.0.0.1:'+address.port;
  browser=await chromium.launch({headless:true,chromiumSandbox:true,args:['--disable-quic','--disable-background-networking']});
  assert.ok(browser.version());
  let baseline;
  const profiles=[marketplacePageContextOptions(),marketplacePageContextOptions(),{...marketplacePageContextOptions(),locale:'en-GB',viewport:{width:1024,height:768}}];
  for(const options of profiles){
   assert.ok(!Object.hasOwn(options,'userAgent'));
   const context=await browser.newContext(options);
   try {
    await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort('blockedbyclient'));
    await context.routeWebSocket('**/*',ws=>ws.close());
    const page=await context.newPage();
    for(let i=0;i<3;i++){
     const response=await page.goto(origin+'/probe?attempt='+i,{waitUntil:'domcontentloaded',timeout:10000});
     assert.ok(response?.ok());
     const {userAgent}=await response.json();
     const nativeAgent=await page.evaluate('navigator.userAgent');
     assert.equal(typeof nativeAgent,'string');
     assert.ok(nativeAgent.length>0);
     assert.equal(userAgent,nativeAgent);
     baseline??=nativeAgent;
     assert.equal(nativeAgent,baseline);
    }
   }finally{await context.close()}
  }
  console.info('Local native Chromium compatibility passed; version='+browser.version()+'; profiles='+profiles.length+'; navigations='+profiles.length*3);
 }finally{
  try{await browser?.close()}finally{
   server.closeAllConnections();
   if(server.listening)await new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
  }
 }
});
