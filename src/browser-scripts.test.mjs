import {test} from 'node:test';
import assert from 'node:assert/strict';
import {RetiredMarketplaceBrowser,allowedBrowserURL} from './scraper.ts';

test('retired marketplace adapter rejects all scans and never enriches cached items',async()=>{
 const adapter=new RetiredMarketplaceBrowser();
 const url='https://www.vinted.it/catalog?search_text=coat';
 assert.equal(allowedBrowserURL(url),false);
 assert.equal(allowedBrowserURL('https://example.org/feed.xml'),false);
 await assert.rejects(adapter.fetch(url,['123']),/collection is disabled/);
 assert.equal(await adapter.publicationTime(null,url),null);
 assert.equal(await adapter.screenshotImage(null,'123'),undefined);
 await adapter.release(null);
 await adapter.close();
});

test('successful empty scan clears previous error and preserves listing history',async()=>{
 const {integrate}=await import('./merge.ts');
 const item={id:'123',title:'Previous listing',url:'https://www.vinted.it/items/123',firstSeen:'2026-11-30T00:00:00Z'};
 const watch={id:'watch',url:'https://www.vinted.it/catalog',name:'Search',initialized:true,seenIds:['123'],latest:[item],error:'No readable listings'};
 const checkedAt='2026-12-02T09:00:00Z';
 const result=integrate(watch,[],checkedAt);
 assert.equal(result.watch.error,undefined);
 assert.equal(result.watch.lastChecked,checkedAt);
 assert.deepEqual(result.watch.latest,[item]);
 assert.deepEqual(result.newItems,[]);
});
