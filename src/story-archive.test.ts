import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import type {Post} from './modules/feed/types.js';
import {STORY_LIFETIME,storyExpired,storyExpiry,storyItems} from './shared/publication-placement.js';

test('48-hour boundary, explicit deadlines and external feed placement',()=>{
 const now=Date.now(),story={id:'s',type:'story' as const,publishedAt:new Date(now-STORY_LIFETIME).toISOString()};
 assert.equal(storyExpiry(story),now);assert.equal(storyExpired(story,now-1),false);assert.equal(storyExpired(story,now),true);
 assert.equal(storyItems('user',[story]).length,0);assert.equal(storyItems('rss',[story]).length,1);
 assert.equal(storyExpiry({...story,expiresAt:new Date(now+10000).toISOString()}),now);
 assert.equal(storyExpiry({...story,expiresAt:new Date(now-10000).toISOString()}),now-10000);
});

test('static snapshots expire closed and worker archives without losing media or public posts',async()=>{
 const root=await mkdtemp(join(tmpdir(),'ownsfera-story-'));process.env.WATCH_DATA_DIR=root;process.env.PUBLIC_URL='https://owner.example';
 const {openStorage,closeStorage,database,writeSocial,readSocial}=await import('./sqlite-store.js');
 await openStorage(root);
 try{
  const {blank}=await import('./modules/profiles/repository.js');
  const {createCircle}=await import('./modules/circles/repository.js');
  const {baseUrl}=await import('./modules/feed/public-urls.js');
  const {generatePublicFiles,postItems}=await import('./modules/publications/render.js');
  const {generatePrivateFiles,readPrivateFile}=await import('./modules/circles/static-feeds.js');
  const {publicFile}=await import('./modules/publications/public-files.js');
  const {archivePage,archivedMediaReferenced,deleteArchivedStory,dueStoryOwners,expiredPublication}=await import('./modules/publications/story-archive.js');
  const {expireStories}=await import('./modules/publications/story-worker.js');
  const {mediaPublished}=await import('./social-media.js');
  const {canReadPrivateMedia}=await import('./modules/circles/media-access.js');
  const owner='u_'+'a'.repeat(40),viewer='u_'+'b'.repeat(40),member=baseUrl(viewer),circle=createCircle(owner,'Friends');
  database().prepare('INSERT INTO trusted_circle_members VALUES(?,?)').run(circle,member);
  const user=blank({id:owner,name:'Owner',provider:'passkey'});
  const publicPath='/social/media/'+owner.slice(2)+'/'+'a'.repeat(64)+'.webp';
  const privatePath='/social/private-media/'+owner.slice(2)+'/'+'b'.repeat(64)+'.webp';
  const publicUrl=new URL(publicPath,baseUrl(owner)).href,privateUrl=new URL(privatePath,baseUrl(owner)).href;
  const make=(type:Post['type'],text:string,image:string|null,visibility?:Post['visibility']):Post=>({id:randomUUID(),type,title:text,text,image,link:null,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),visibility});
  const normal=make('post','POST',null),story=make('story','PUBLIC STORY',publicUrl),secret=make('story','PRIVATE STORY',privateUrl,{kind:'circles',circleIds:[circle]});
  user.posts=[normal,story,secret];writeSocial(owner,user);
  await generatePublicFiles(owner,user);await generatePrivateFiles(owner,user);
  const profile='/social/u/'+owner.slice(2)+'/';
  assert.match((await publicFile(profile+'rss.xml'))!.content.toString(),/ownsfera:expiresAt/);
  assert.ok(await readPrivateFile(owner,circle,member));assert.equal(mediaPublished(publicPath),true);assert.equal(canReadPrivateMedia(privatePath,member),true);
  // Simulate the deadline passing while both static snapshots still exist.
  for(const p of [story,secret])p.createdAt=new Date(Date.now()-STORY_LIFETIME-1000).toISOString();
  writeSocial(owner,user);
  database().prepare('UPDATE story_snapshot_deadlines SET deadline=? WHERE owner=?').run(Date.now()-1,owner);
  assert.equal(await publicFile(profile+'rss.xml'),null);assert.equal(await publicFile(profile+'post/'+story.id),null);
  assert.equal(await readPrivateFile(owner,circle,member),null);assert.equal(await readPrivateFile(owner,'post-'+secret.id,member),null);
  assert.equal(mediaPublished(publicPath),false);assert.equal(canReadPrivateMedia(privatePath,member),false);
  assert.ok(archivedMediaReferenced(owner,publicUrl));assert.ok(dueStoryOwners().includes(owner));
  await expireStories();
  assert.equal(postItems(owner,readSocial<typeof user>(owner)!).length,1);
  assert.equal(readSocial<typeof user>(owner)!.posts.length,1);
  assert.equal(dueStoryOwners().length,0);
  assert.equal(expiredPublication(owner,story.id),true);
  const rss=(await publicFile(profile+'rss.xml'))!.content.toString();assert.match(rss,/POST/);assert.doesNotMatch(rss,/PUBLIC STORY|PRIVATE STORY/);
  assert.equal(JSON.parse((await readPrivateFile(owner,circle,member))!.toString()).items.length,0);
  const page=archivePage(owner,null,1);assert.equal(page.posts.length,1);assert.ok(page.next);
  const second=archivePage(owner,page.next,1);assert.equal(second.posts.length,1);assert.notEqual(page.posts[0].id,second.posts[0].id);assert.equal(second.next,null);
  assert.equal(archivePage(viewer,null).posts.length,0);assert.throws(()=>archivePage(owner,'bad'),/Invalid archive cursor/);
  assert.ok(archivedMediaReferenced(owner,privateUrl));assert.ok(canReadPrivateMedia(privatePath,baseUrl(owner)));
  assert.equal(deleteArchivedStory(viewer,story.id),false);assert.equal(deleteArchivedStory(owner,story.id),true);
  assert.equal(archivedMediaReferenced(owner,publicUrl),false);
 }finally{closeStorage();await rm(root,{recursive:true,force:true})}
});
