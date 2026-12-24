import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test('historical image inventory and health status are read-only',async()=>{
 const root=await mkdtemp(join(tmpdir(),'ownsfera-history-'));
 const previous=process.env.WATCH_DATA_DIR;process.env.WATCH_DATA_DIR=root;
 const {openStorage,closeStorage}=await import('./sqlite-store.js');
 try{
  const {IMAGE_DIR,inventoryHistoricalImages,imageCacheStats,readCachedImage,cachedImageMime}=await import('./images.js');
  const a='a'.repeat(64),b='b'.repeat(64),ignored='c'.repeat(64);
  await inventoryHistoricalImages();assert.equal(imageCacheStats().entries,0);
  await mkdir(IMAGE_DIR,{recursive:true});
  const png=Buffer.from([0x89,0x50,0x4e,0x47]),webp=Buffer.from('RIFF');
  await writeFile(join(IMAGE_DIR,a),png);await writeFile(join(IMAGE_DIR,b),webp);
  await writeFile(join(IMAGE_DIR,'not-a-key'),Buffer.from('untouched'));
  await mkdir(join(IMAGE_DIR,ignored));
  const names=(await readdir(IMAGE_DIR)).sort();
  await inventoryHistoricalImages();
  assert.equal(imageCacheStats().entries,2);assert.equal(imageCacheStats().bytes,png.length+webp.length);
  assert.deepEqual(await readCachedImage(a),png);assert.deepEqual(await readCachedImage(b),webp);
  assert.equal(await readCachedImage('../state.json'),null);assert.equal(await readCachedImage('d'.repeat(64)),null);
  assert.equal(cachedImageMime(png),'image/png');assert.equal(cachedImageMime(webp),'image/webp');
  assert.equal(cachedImageMime(Buffer.from('GIF89a')),'image/gif');
  assert.equal(cachedImageMime(Buffer.from('1234ftypavif')),'image/avif');assert.equal(cachedImageMime(Buffer.from([0xff,0xd8])),'image/jpeg');
  await openStorage(root);
  const {setStatus,status}=await import('./scan-queue.js');
  setStatus({scanning:true,message:'Old scanner status',nextCheck:'2026-01-01T00:00:00Z',currentUrl:null});
  const recorded=status();
  const {healthReport}=await import('./server/health.js');
  const health=await healthReport(2);
  assert.equal(health.searches,2);assert.deepEqual(health.scraper,{alive:false,scanning:false,nextCheck:null,paused:true,sandbox:null});
  assert.equal(health.imageCache.entries,2);assert.deepEqual(status(),recorded);
  assert.deepEqual((await readdir(IMAGE_DIR)).sort(),names);
  assert.equal((await readFile(join(IMAGE_DIR,'not-a-key'))).toString(),'untouched');
 }finally{closeStorage();if(previous===undefined)delete process.env.WATCH_DATA_DIR;else process.env.WATCH_DATA_DIR=previous;await rm(root,{recursive:true,force:true})}
});
