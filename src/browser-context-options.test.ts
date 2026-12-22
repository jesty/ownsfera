import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {marketplacePageContextOptions} from './modules/searches/browser-context-options.js';

test('marketplace page context keeps the native Chromium identity and existing preferences',()=>{
 const first=marketplacePageContextOptions(),next=marketplacePageContextOptions();
 assert.deepEqual(first,{locale:'it-IT',viewport:{width:1365,height:900},serviceWorkers:'block',acceptDownloads:false});
 assert.ok(!Object.hasOwn(first,'userAgent'));
 assert.ok(!Object.hasOwn(first,'extraHTTPHeaders'));
 assert.notEqual(first,next);
 assert.notEqual(first.viewport,next.viewport);
 assert.deepEqual(first,next);
});

test('pinned Playwright package matches the container browser distribution',()=>{
 const pkg=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8'));
 const docker=readFileSync(new URL('../Dockerfile',import.meta.url),'utf8');
 const pinned=pkg.dependencies.playwright;
 assert.match(pinned,/^\d+\.\d+\.\d+$/);
 assert.equal(/^FROM mcr\.microsoft\.com\/playwright:v(\d+\.\d+\.\d+)-\S+$/m.exec(docker)?.[1],pinned);
});
