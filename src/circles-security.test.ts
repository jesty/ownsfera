import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,writeFile,rename} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {Readable,Writable} from 'node:stream';
import type {IncomingMessage,ServerResponse} from 'node:http';
import type {Identity} from './auth.js';
import type {SocialMutate} from './modules/profiles/mutations.js';
import type {Post} from './modules/feed/types.js';

test('circle snapshots, membership isolation, revocation and signed requests',async()=>{
 const root=await mkdtemp(join(tmpdir(),'ownsfera-circles-'));
 process.env.WATCH_DATA_DIR=root;process.env.PUBLIC_URL='https://owner.example';
 const {openStorage,closeStorage,writeSocial,database}=await import('./sqlite-store.js');
 await openStorage(root);
 try{
  const {createCircle,changeCircle,deleteCircle,validateVisibility}=await import('./modules/circles/repository.js');
  const {generatePrivateFiles,privateItems,readPrivateFile,recoverPrivateSnapshot}=await import('./modules/circles/static-feeds.js');
  const {postItems,generatePublicFiles}=await import('./modules/publications/render.js');
  const {blank}=await import('./modules/profiles/repository.js');
  const {baseUrl}=await import('./modules/feed/public-urls.js');
  const {createProfileKey,certifyProfileKey}=await import('./profile-federation.js');
  const {signPrivateGet,parsePrivateGet,verifyPrivateGet}=await import('./modules/circles/http-signatures.js');
  const owner='u_'+'a'.repeat(40),local=baseUrl('u_'+'b'.repeat(40)),remote='https://remote.example/social/u/'+'c'.repeat(40)+'/',outsider=baseUrl('u_'+'d'.repeat(40));
  const a=createCircle(owner,'Friends'),b=createCircle(owner,'Family'),c=createCircle(owner,'Work');
  assert.throws(()=>createCircle(owner,'Fourth'));
  assert.throws(()=>validateVisibility('u_'+'d'.repeat(40),{kind:'circles',circleIds:[a]}));
  const {syncEdges}=await import('./modules/profiles/stats.js');
  syncEdges('u_'+'b'.repeat(40),new Set([owner]));
  assert.throws(()=>changeCircle(owner,a,'Friends',[outsider]),/Only followers/);
  assert.throws(()=>changeCircle(owner,a,'Friends',[remote]),/Only followers/);
  changeCircle(owner,a,'Friends',[local]);
  // Existing federation grants created before the follower-only rule are retained.
  database().prepare('INSERT INTO trusted_circle_members VALUES(?,?)').run(a,remote);
  changeCircle(owner,a,'Friends',[local,remote]);changeCircle(owner,b,'Family',[local]);changeCircle(owner,c,'Work',[]);
  syncEdges('u_'+'b'.repeat(40),new Set());assert.throws(()=>changeCircle(owner,c,'Work',[local]),/Only followers/);
  changeCircle(owner,b,'Family',[local]);syncEdges('u_'+'b'.repeat(40),new Set([owner]));
  const user=blank({id:owner,name:'Owner',provider:'passkey'});
  function post(text:string,visibility?:Post['visibility']):Post{return {id:randomUUID(),type:'post',title:text,text,image:null,link:null,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),visibility}}
  const secret=post('SECRET CIRCLE',{kind:'circles',circleIds:[a,b]});
  user.posts=[post('PUBLIC'),secret,post('OWNER ONLY',{kind:'private'})];
  writeSocial(owner,user);
  assert.equal(await readPrivateFile(owner,a,local),null,'missing snapshot fails closed');
  assert.equal(postItems(owner,user).length,1);
  await generatePublicFiles(owner,user);
  const publicDir=join(root,'social','public',owner.slice(2));
  for(const name of ['rss.xml','atom.xml','feed.json','index.html']){
   const content=await readFile(join(publicDir,name),'utf8');
   assert.ok(content.includes('PUBLIC'));
   assert.ok(!content.includes('SECRET CIRCLE')&&!content.includes('OWNER ONLY')&&!content.includes(secret.id));
  }
  await assert.rejects(readFile(join(publicDir,'post',secret.id+'.html')),/ENOENT/);
  await generatePrivateFiles(owner,user);
  assert.equal((await privateItems(owner,local)).length,1);
  const restrictedHtml=(await readPrivateFile(owner,'post-'+secret.id,local))!.toString();
  assert.match(restrictedHtml,/SECRET CIRCLE/);assert.match(restrictedHtml,/data-icon="circles"/);assert.match(restrictedHtml,/sw-card sw-post-detail/);assert.match(restrictedHtml,/Comments disabled/);assert.doesNotMatch(restrictedHtml,/Open in ownsfera to comment/);assert.doesNotMatch(restrictedHtml,/🔒|&#128274;/);
  const ownerItems=await privateItems(owner,baseUrl(owner));assert.equal(ownerItems.find(i=>i.id===secret.id)?.restrictedAudience,'circles');assert.equal(ownerItems.find(i=>i.title==='OWNER ONLY')?.restrictedAudience,'private');
  assert.match((await readPrivateFile(owner,'post-'+ownerItems.find(i=>i.title==='OWNER ONLY')!.id,baseUrl(owner)))!.toString(),/data-icon="private"/);
  assert.equal(await readPrivateFile(owner,'post-'+secret.id,outsider),null);
  const beforeUpgrade=JSON.parse((await readPrivateFile(owner,'personal',baseUrl(owner)))!.toString());
  const oldPrivate=join(root,'social','private',owner,beforeUpgrade.revision,'personal.json');
  delete beforeUpgrade.permalinkVersion;await writeFile(oldPrivate,JSON.stringify(beforeUpgrade));
  assert.equal(JSON.parse((await readPrivateFile(owner,'personal',baseUrl(owner)))!.toString()).permalinkVersion,undefined,'read never repairs');
  await recoverPrivateSnapshot(owner,user);
  const repaired=JSON.parse((await readPrivateFile(owner,'personal',baseUrl(owner)))!.toString());
  assert.equal(repaired.permalinkVersion,1);assert.notEqual(repaired.revision,beforeUpgrade.revision);

  const {publicFile,repairPublicFiles}=await import('./modules/publications/public-files.js');
  assert.equal(await publicFile('/social/u/'+owner.slice(2)+'/post/'+secret.id),null);
  await rm(join(publicDir,'rss.xml'));
  assert.equal(await publicFile('/social/u/'+owner.slice(2)+'/rss.xml'),null,'read does not repair');
  await repairPublicFiles(owner,user);
  assert.ok(await publicFile('/social/u/'+owner.slice(2)+'/rss.xml'));
  const indexPath=join(publicDir,'index.html'),postPath=join(publicDir,'post',user.posts[0].id+'.html');
  await writeFile(indexPath,(await readFile(indexPath,'utf8')).replace('public-profile-stories-v10','public-profile-stories-v9'));
  await writeFile(postPath,'<html><head></head><body><main>Old permalink</main></body></html>');
  const oldPage=await publicFile('/social/u/'+owner.slice(2)+'/post/'+user.posts[0].id);
  assert.match(oldPage!.content.toString(),/Old permalink/);
  await repairPublicFiles(owner,user);
  assert.match(await readFile(postPath,'utf8'),/sw-card sw-post-detail/);

  assert.equal((await privateItems(owner,remote)).length,1);
  assert.equal((await privateItems(owner,baseUrl(owner))).length,2);
  assert.equal(await readPrivateFile(owner,a,outsider),null);
  assert.equal(await readPrivateFile(owner,'manifest',outsider),null);
  assert.equal(await readPrivateFile(owner,'personal',remote),null);
  assert.deepEqual(JSON.parse((await readPrivateFile(owner,'manifest',local))!.toString()).feeds.sort(),[a,b].sort());
  assert.equal(await readPrivateFile(owner,'../../secret',local),null);
  const target='https://owner.example/federation/private/'+owner+'/'+a,key=createProfileKey(),now=1700000000;
  const signed=signPrivateGet(target,remote,key,now);
  assert.throws(()=>verifyPrivateGet(parsePrivateGet(target+'/other',signed,now),key.publicKey,now));
  assert.throws(()=>verifyPrivateGet(parsePrivateGet(target,{...signed,'x-ownsfera-actor':outsider},now),key.publicKey,now));
  assert.throws(()=>parsePrivateGet(target,signed,now+61));
  assert.equal(verifyPrivateGet(parsePrivateGet(target,signed,now),key.publicKey,now),remote);
  assert.throws(()=>verifyPrivateGet(parsePrivateGet(target,signed,now),key.publicKey,now),/Replayed/);
  const {uploadMedia,serveMedia,servePrivateMedia,mediaPublished}=await import('./social-media.js');
  const {privateMediaReferenced,isPrivateMediaUrl,displayPrivateMedia}=await import('./modules/circles/media-access.js');
  const upload=request('POST',{}, {'content-type':'text/plain'});
  await uploadMedia(upload.req,upload.res,owner,true);
  assert.equal(upload.status(),201);
  const privateUrl=JSON.parse(upload.body()!).url as string,path=new URL(privateUrl).pathname;
  assert.ok(isPrivateMediaUrl(privateUrl,owner));
  assert.equal(await serveMedia(upload.req,upload.res,path,false),false);
  assert.equal(mediaPublished(path),false);
  assert.equal(privateMediaReferenced(path),false);
  secret.image=privateUrl;secret.mediaKind='file';writeSocial(owner,user);await generatePrivateFiles(owner,user);
  assert.ok(privateMediaReferenced(path,local));
  assert.equal(privateMediaReferenced(path,outsider),false);
  const denied=request('GET');await servePrivateMedia(denied.req,denied.res,path,outsider);assert.equal(denied.status(),404);
  const chunks:Buffer[]=[];let mediaStatus=0,mediaHeaders:Record<string,string>={};
  const stream=Object.assign(new Writable({write(chunk,_encoding,callback){chunks.push(Buffer.from(chunk));callback()}}),{writeHead(code:number,h:Record<string,string>){mediaStatus=code;mediaHeaders=h}});
  await servePrivateMedia(denied.req,stream as unknown as ServerResponse,path,local);
  assert.equal(mediaStatus,200);assert.equal(mediaHeaders['Cache-Control'],'private, no-store');assert.equal(Buffer.concat(chunks).toString(),'{}');
  assert.match(displayPrivateMedia(secret,'u_'+'b'.repeat(40)).image!,/profile=u_b/);
  const {handleCircles}=await import('./modules/circles/routes.js');
  const {privateFederation}=await import('./modules/circles/federation.js');
  const principal:Identity={id:owner,name:'Owner',provider:'passkey'};
  const mutate:SocialMutate=async(_owner,_identity,fn)=>{const result=await fn(user);writeSocial(owner,user);await generatePrivateFiles(owner,user);return result};
  function request(method:string,data:unknown={},headers:Record<string,string>={}){
   let status=0,body:Buffer|undefined,returnedHeaders:Record<string,string>={};
   const req=Object.assign(Readable.from([Buffer.isBuffer(data)?data:Buffer.from(JSON.stringify(data))]),{method,headers}) as unknown as IncomingMessage;
   const res={writeHead:(code:number,h:Record<string,string>)=>{status=code;returnedHeaders=h},end:(value?:Buffer|string)=>{if(value)body=Buffer.from(value)}} as unknown as ServerResponse;
   return {req,res,status:()=>status,body:()=>body?.toString(),headers:()=>returnedHeaders};
  }
  async function localRequest(method:string,path:string,identity=principal,data:unknown={}){
   const f=request(method,data);assert.equal(await handleCircles(f.req,f.res,path,method,identity,mutate),true);return f;
  }
  delete process.env.OWNSFERA_EXPERIMENTAL_CIRCLES;
  assert.equal((await localRequest('GET','circles')).status(),200);
  process.env.OWNSFERA_EXPERIMENTAL_CIRCLES='invalid';
  assert.equal((await localRequest('GET','circles')).status(),404);
  process.env.OWNSFERA_EXPERIMENTAL_CIRCLES='0';
  assert.equal((await localRequest('GET','circles')).status(),404);
  process.env.OWNSFERA_EXPERIMENTAL_CIRCLES='1';
  const {handlePublicationWrites}=await import('./modules/publications/routes.js');
  const writePost=async(data:unknown)=>{const f=request('POST',data);await handlePublicationWrites(f.req,f.res,new URL('https://owner.example/api/social/posts'),'posts','POST',principal,mutate);return f};
  await assert.rejects(writePost({text:'bad',visibility:{kind:'circles',circleIds:[a]},image:privateUrl.replace('/private-media/','/media/')}),/Invalid media visibility/);
  await assert.rejects(writePost({text:'bad',image:privateUrl}),/Invalid media visibility/);
  const added=await writePost({text:'private attachment',visibility:{kind:'circles',circleIds:[a,b]},image:privateUrl,mediaKind:'file'});
  assert.equal(added.status(),201);const addedPost=JSON.parse(added.body()!).post;
  const deletion=request('DELETE');await handlePublicationWrites(deletion.req,deletion.res,new URL('https://owner.example/api/social/posts/'+addedPost.id),'posts/'+addedPost.id,'DELETE',principal,mutate);
  assert.equal(deletion.status(),200);
  const {handlePublicRoutes}=await import('./server/public-routes.js');
  type Deps=NonNullable<Parameters<typeof handlePublicRoutes>[5]>;
  const deps:Deps={localIdentity:()=>({...principal,provider:'local'}),session:()=>null,profileAllowed:()=>false,serveMedia:async()=>false,federationMessages:async()=>false,publicComments:async()=>false,publicFile:async()=>{throw Error('Private URL must not fall through')},recordFeedRead:()=>{},adSenseAdsTxt:()=>'',loadSources:async()=>[]};
  const pageUrl=new URL('post/'+secret.id,baseUrl(owner));
  const noSession=request('GET');await handlePublicRoutes(noSession.req,noSession.res,pageUrl,false,false,deps);assert.equal(noSession.status(),404);
  const member=request('GET');await handlePublicRoutes(member.req,member.res,pageUrl,false,false,{...deps,session:()=>({...principal,id:'u_'+'b'.repeat(40)}),profileAllowed:()=>true});assert.equal(member.status(),200);assert.equal(member.headers()['Cache-Control'],'private, no-store');assert.match(member.body()!,/SECRET CIRCLE/);
  const stranger=request('GET');await handlePublicRoutes(stranger.req,stranger.res,pageUrl,false,false,{...deps,session:()=>({...principal,id:'u_'+'d'.repeat(40)}),profileAllowed:()=>true});assert.equal(stranger.status(),404);
  const list=await localRequest('GET','circles');
  assert.equal(JSON.parse(list.body()!).circles.length,3);
  assert.equal((await localRequest('GET','circles',{...principal,provider:'anonymous'})).status(),404);
  const localFeed=await localRequest('GET','private-feed/'+owner+'/'+a,{...principal,id:'u_'+'b'.repeat(40)});
  assert.equal(localFeed.status(),200);assert.equal(localFeed.headers()['Cache-Control'],'private, no-store');assert.ok(localFeed.body()?.includes('SECRET CIRCLE'));
  assert.equal((await localRequest('GET','private-feed/'+owner+'/'+a,{...principal,id:'u_'+'d'.repeat(40)})).status(),404);
  assert.equal((await localRequest('GET','circles/invalid')).status(),404);
  assert.equal((await localRequest('DELETE','circles/'+c)).status(),200);
  assert.equal((await localRequest('POST','circles',principal,{name:'Replacement'})).status(),201);
  await assert.rejects(localRequest('PUT','circles/'+b,principal,{name:'Forged',members:[outsider]}),/Only followers/);
  assert.equal((await localRequest('PUT','circles/'+b,principal,{name:'Family updated',members:[local]})).status(),200);
  const instance=createProfileKey(),certificate=certifyProfileKey(remote,'https://remote.example',key,instance.privateKey);
  let discoveryCalls=0;
  const remoteFetch=async(url:string)=>{discoveryCalls++;if(url.endsWith('/.well-known/ownsfera.json'))return {origin:'https://remote.example',version:1,profileKeys:true,publicKey:instance.publicKey};if(url===remote+'federation-key.json')return certificate;throw Error('Unexpected request')};
  async function federationRequest(headers:Record<string,string>,method='GET'){
   const f=request(method,{},headers);assert.equal(await privateFederation(f.req,f.res,new URL(target),remoteFetch),true);return f;
  }
  assert.equal((await federationRequest({},'POST')).status(),404);
  assert.equal((await federationRequest({})).status(),404);
  assert.equal(discoveryCalls,0);
  const signedLive=signPrivateGet(target,remote,key);
  const response=await federationRequest(signedLive);
  assert.equal(response.status(),200);assert.equal(response.headers()['Cache-Control'],'private, no-store');assert.ok(response.body()?.includes('SECRET CIRCLE'));
  assert.equal((await federationRequest(signedLive)).status(),404);
  const forged=signPrivateGet(target,remote,createProfileKey());
  assert.equal((await federationRequest(forged)).status(),404);
  const {remoteAuthor,syncRemotePrivate,readRemotePrivate,remoteDisplayItem,followedRemoteAuthor,pollRemotePrivate,signedRemoteGet}=await import('./modules/circles/remote-sync.js');
  const localId='u_'+'b'.repeat(40),remoteSource={slug:'remote',name:'Remote',handle:'Remote',bio:'',url:remote+'rss.xml',type:'rss' as const};
  const follower=blank();follower.sources=[remoteSource];writeSocial(localId,follower);
  const author=remoteAuthor(remoteSource)!;assert.ok(author);assert.equal(remoteAuthor({...remoteSource,url:'http://remote.example/social/u/'+'c'.repeat(40)+'/rss.xml'}),null);
  const rev=randomUUID(),remotePost=randomUUID(),item={id:remotePost,link:remote+'post/'+remotePost,restricted:true,maskedStory:true,title:'Private remote',description:'remote text',image:remote.replace('/social/u/','/social/private-media/')+'a'.repeat(64)+'.webp',publishedAt:new Date().toISOString(),type:'post'};
  const manifest={version:1,revision:rev,owner:remote,recipient:local,feeds:[a,b]};
  const fetchSnapshot=async(_viewer:string,_author:typeof author,kind:string,_maxBytes?:number)=>({contentType:'application/json',body:Buffer.from(JSON.stringify(kind==='manifest'?manifest:{version:1,revision:rev,owner:remote,items:[item]}))});
  await syncRemotePrivate(localId,author,fetchSnapshot);
  const cached=await readRemotePrivate(localId,author);assert.equal(cached.length,1);assert.equal(cached[0].maskedStory,true);assert.equal(cached[0].restrictedAudience,'circles');
  const projected=remoteDisplayItem(localId,author,cached[0]);assert.match(projected.image!,/private-remote/);assert.match(projected.privateDetailUrl!,/post-/);
  const hash=new URL(projected.privateDetailUrl!).pathname.split('/')[3];assert.equal(followedRemoteAuthor(localId,hash)?.url,remote);
  assert.deepEqual(await readRemotePrivate(owner,author),[]);
  const {serveRemoteAsset}=await import('./modules/circles/remote-assets.js');
  const mediaPath=new URL(projected.image!).pathname,htmlPath=new URL(projected.privateDetailUrl!).pathname;
  const fetchAsset:typeof signedRemoteGet=async(_viewer,_author,kind)=>({contentType:kind.startsWith('media/')?'image/webp':'text/html',body:Buffer.from('protected asset'),url:remote});
  const proxy=request('GET');assert.equal(await serveRemoteAsset(proxy.req,proxy.res,mediaPath,localId,fetchAsset),true);assert.equal(proxy.status(),200);assert.equal(proxy.headers()['Cache-Control'],'private, no-store');
  const proxyHtml=request('GET');await serveRemoteAsset(proxyHtml.req,proxyHtml.res,htmlPath,localId,fetchAsset);assert.equal(proxyHtml.status(),200);assert.match(proxyHtml.headers()['Content-Security-Policy'],/sandbox/);
  const proxyDenied=request('GET');await serveRemoteAsset(proxyDenied.req,proxyDenied.res,mediaPath,owner,fetchAsset);assert.equal(proxyDenied.status(),404);
  const invalidAsset=request('GET');await serveRemoteAsset(invalidAsset.req,invalidAsset.res,mediaPath,localId,async()=>({contentType:'text/html',body:Buffer.from('bad'),url:remote}));assert.equal(invalidAsset.status(),404);
  const transport:Parameters<typeof signedRemoteGet>[4]=async(url,options)=>{assert.equal(url,'https://remote.example/federation/private/'+author.id+'/manifest');assert.equal(options?.redirects,0);assert.ok(options?.headers?.signature);return {body:Buffer.from('{}'),contentType:'application/json',url}};
  await signedRemoteGet(localId,author,'manifest',1000,transport);
  await pollRemotePrivate(async(viewer,target)=>{assert.equal(viewer,localId);return syncRemotePrivate(viewer,target,fetchSnapshot)});
  assert.equal((await readRemotePrivate(localId,author)).length,1);
  // Mixed public/private image slots survive signed federation sync without being all proxied.
  const remotePublic=remote.replace('/social/u/','/social/media/')+'b'.repeat(64)+'.webp';
  const mixed={...item,maskedMedia:true,maskedStory:undefined,mediaKind:'image',images:[item.image,remotePublic]};
  const mixedFetch:typeof fetchSnapshot=async(_v,_a,kind)=>({contentType:'application/json',body:Buffer.from(JSON.stringify(kind==='manifest'?manifest:{version:1,revision:rev,owner:remote,items:[mixed]}))});
  await syncRemotePrivate(localId,author,mixedFetch);
  const remoteMixed=(await readRemotePrivate(localId,author))[0];assert.equal(remoteMixed.maskedMedia,true);
  const mixedDisplay=remoteDisplayItem(localId,author,remoteMixed);
  assert.match(mixedDisplay.images![0],/private-remote/);assert.equal(mixedDisplay.images![1],remotePublic);
  const foreignPublic={...mixed,images:[item.image,remotePublic.replace('remote.example','stranger.example')]};
  await syncRemotePrivate(localId,author,async(_v,_a,kind)=>({contentType:'application/json',body:Buffer.from(JSON.stringify(kind==='manifest'?manifest:{version:1,revision:rev,owner:remote,items:[foreignPublic]}))}));
  assert.deepEqual(await readRemotePrivate(localId,author),[]);
  await syncRemotePrivate(localId,author,fetchSnapshot);
  // Mismatched revisions or a denied manifest discard the previously authorized cache.
  await syncRemotePrivate(localId,author,async(...args)=>{const r=await fetchSnapshot(...args);if(args[2]!== 'manifest')return {...r,body:Buffer.from(JSON.stringify({version:1,revision:randomUUID(),owner:remote,items:[item]}))};return r});
  assert.deepEqual(await readRemotePrivate(localId,author),[]);
  await syncRemotePrivate(localId,author,fetchSnapshot);assert.equal((await readRemotePrivate(localId,author)).length,1);
  await syncRemotePrivate(localId,author,async()=>{throw Error('revoked')});assert.deepEqual(await readRemotePrivate(localId,author),[]);
  changeCircle(owner,a,'Friends',[]);
  const before=discoveryCalls;
  assert.equal((await federationRequest(signPrivateGet(target,remote,key))).status(),404);
  assert.equal(discoveryCalls,before,'revoked remote member cannot trigger discovery');

  assert.equal(await readPrivateFile(owner,a,remote),null);
  assert.equal(privateMediaReferenced(path,remote),false);
  assert.equal(await readPrivateFile(owner,'post-'+secret.id,remote),null);
  assert.deepEqual(await privateItems(owner,local),[],'stale generation fails closed');
  await generatePrivateFiles(owner,user);
  assert.equal((await privateItems(owner,local)).length,1,'other membership still grants access');
  deleteCircle(owner,b);await generatePrivateFiles(owner,user);
  assert.deepEqual(await privateItems(owner,local),[]);
  assert.equal(privateMediaReferenced(path,local),false);
  assert.equal(await readPrivateFile(owner,'manifest',local),null);
  // Exercise the real serialized persistence path for visibility edits, with static
  // public feeds and media in both directions.
  const realMutate=(await import('./modules/profiles/mutations.js')).mutate;
  const editor='u_'+'e'.repeat(40),reader='u_'+'f'.repeat(40);
  const editorIdentity:Identity={id:editor,name:'Editor',provider:'passkey'};
  const readerActor=baseUrl(reader);
  const group1=createCircle(editor,'First'),group2=createCircle(editor,'Second');
  syncEdges(reader,new Set([editor]));
  changeCircle(editor,group1,'First',[readerActor]);changeCircle(editor,group2,'Second',[readerActor]);
  const publicUpload=request('POST',{attachment:'visibility'}, {'content-type':'text/plain'});
  await uploadMedia(publicUpload.req,publicUpload.res,editor,false);
  const publicAttachment=JSON.parse(publicUpload.body()!).url as string;
  const publicAttachmentPath=new URL(publicAttachment).pathname;
  const publication=post('VISIBILITY TRANSITION');
  publication.image=publicAttachment;publication.mediaKind='file';
  const external=post('EXTERNAL');external.image='https://extern.example/image.webp';
  await realMutate(editor,editorIdentity,u=>{u.posts=[publication,external]});
  const editPath='posts/'+publication.id+'/visibility';
  async function edit(visibility:unknown,who=editorIdentity,route=editPath,method='PUT'){
   const f=request(method,visibility===undefined?{}:{visibility});
   const handled=await handlePublicationWrites(f.req,f.res,new URL('https://owner.example/api/social/'+route),route,method,who,realMutate);
   return {handled,...f};
  }
  const prefix='/social/u/'+editor.slice(2)+'/';
  const permalink=prefix+'post/'+publication.id;
  const aggregates=['rss.xml','atom.xml','feed.json','index.html'];
  for(const name of aggregates)assert.match((await publicFile(prefix+name))!.content.toString(),/VISIBILITY TRANSITION/);
  assert.ok(mediaPublished(publicAttachmentPath));
  assert.equal((await edit(undefined,editorIdentity,editPath,'GET')).handled,false);
  await assert.rejects(edit(undefined),/Invalid visibility/);
  await assert.rejects(edit({kind:'circles',circleIds:[a]}),/Invalid circle ownership/);
  await assert.rejects(edit({kind:'private'},{...editorIdentity,id:reader}),/Post not found/);
  await assert.rejects(edit({kind:'private'},{...editorIdentity,provider:'anonymous'}),/unavailable/);
  await assert.rejects(edit({kind:'private'},editorIdentity,'posts/'+external.id+'/visibility'),/External media/);
  const restricted=await edit({kind:'circles',circleIds:[group1,group2]});
  assert.equal(restricted.status(),200);
  const moved=JSON.parse(restricted.body()!).post as Post;
  assert.ok(isPrivateMediaUrl(moved.image!,editor));
  const movedPath=new URL(moved.image!).pathname;
  assert.equal(moved.id,publication.id);assert.equal(moved.createdAt,publication.createdAt);
  for(const name of aggregates)assert.doesNotMatch((await publicFile(prefix+name))!.content.toString(),/VISIBILITY TRANSITION/);
  assert.equal(await publicFile(permalink),null);
  assert.equal(mediaPublished(publicAttachmentPath),false);
  assert.equal(privateMediaReferenced(movedPath,readerActor),true);
  assert.equal(privateMediaReferenced(movedPath,outsider),false);
  assert.equal((await privateItems(editor,readerActor)).filter(v=>v.id===publication.id).length,1);
  assert.match((await readPrivateFile(editor,'post-'+publication.id,readerActor))!.toString(),/VISIBILITY TRANSITION/);
  assert.equal((await edit({kind:'private'})).status(),200);
  assert.equal(privateMediaReferenced(movedPath,readerActor),false);
  assert.equal(await readPrivateFile(editor,'post-'+publication.id,readerActor),null);
  assert.equal((await privateItems(editor,baseUrl(editor))).filter(v=>v.id===publication.id).length,1);
  const republished=await edit({kind:'public'},editorIdentity,'posts/'+publication.id);
  assert.equal(republished.status(),200);
  const updated=JSON.parse(republished.body()!).post as Post;
  assert.equal(updated.createdAt,publication.createdAt);
  assert.equal(updated.id,publication.id);
  assert.ok(updated.editedAt);
  assert.ok(mediaPublished(publicAttachmentPath));
  assert.equal(privateMediaReferenced(movedPath,readerActor),false);
  assert.equal(await readPrivateFile(editor,'post-'+publication.id,readerActor),null);
  for(const name of aggregates)assert.match((await publicFile(prefix+name))!.content.toString(),/VISIBILITY TRANSITION/);
  assert.ok(await publicFile(permalink));

  // A genuinely private upload has no public file until the owner publishes it
  // from the full edit route (not the older /visibility endpoint).
  const privateUpload=request('POST',{attachment:'initially private edit'}, {'content-type':'text/plain'});
  await uploadMedia(privateUpload.req,privateUpload.res,editor,true);
  assert.equal(privateUpload.status(),201);
  const privateAttachment=JSON.parse(privateUpload.body()!).url as string;
  const privateAttachmentPath=new URL(privateAttachment).pathname;
  const publicCopyPath=privateAttachmentPath.replace('/private-media/','/media/');
  const privatePost=post('FIRST PUBLIC EDIT',{kind:'circles',circleIds:[group1,group2]});
  privatePost.image=privateAttachment;privatePost.mediaKind='file';
  await realMutate(editor,editorIdentity,u=>{u.posts.push(privatePost)});
  const fullEditPath='posts/'+privatePost.id;
  const unchanged=await edit({kind:'circles',circleIds:[group2,group1]},editorIdentity,fullEditPath);
  assert.equal(JSON.parse(unchanged.body()!).post.editedAt,undefined);
  assert.equal(mediaPublished(publicCopyPath),false);
  assert.equal(await publicFile(prefix+'post/'+privatePost.id),null);
  await assert.rejects(readFile(join(root,'social','media',editor.slice(2),new URL(privateAttachment).pathname.split('/').at(-1)!)),/ENOENT/);
  await assert.rejects(edit({kind:'public'},{...editorIdentity,id:reader},fullEditPath),/Post not found/);
  assert.equal(privateMediaReferenced(privateAttachmentPath,readerActor),true);
  const published=await edit({kind:'public'},editorIdentity,fullEditPath);
  assert.equal(published.status(),200);
  const firstPublic=JSON.parse(published.body()!).post as Post;
  assert.equal(firstPublic.id,privatePost.id);
  assert.equal(firstPublic.createdAt,privatePost.createdAt);
  assert.ok(firstPublic.editedAt);
  assert.equal(firstPublic.visibility,undefined);
  assert.equal(new URL(firstPublic.image!).pathname,publicCopyPath);
  assert.equal(mediaPublished(publicCopyPath),true);
  assert.equal(privateMediaReferenced(privateAttachmentPath,readerActor),false);
  assert.equal((await privateItems(editor,readerActor)).some(v=>v.id===privatePost.id),false);
  assert.equal(await readPrivateFile(editor,'post-'+privatePost.id,readerActor),null);
  for(const name of aggregates){
   const content=(await publicFile(prefix+name))!.content.toString();
   assert.match(content,/FIRST PUBLIC EDIT/);
   assert.ok(!content.includes(privateAttachmentPath));
  }
  const editedPage=(await publicFile(prefix+'post/'+privatePost.id))!.content.toString();
  assert.ok(editedPage.includes('datetime="'+privatePost.createdAt+'"'));
  assert.ok(editedPage.includes('</time> <span>(edited)</span>'));
  assert.equal(JSON.parse((await edit({kind:'public'},editorIdentity,fullEditPath)).body()!).post.editedAt,firstPublic.editedAt);

  // Masked photo story: upload original to private storage, generate two immutable rasters,
  // keep the same publication ID, leak neither source nor protected URL in public files.
  const sharp=(await import('sharp')).default;
  const rawPhoto=await sharp({create:{width:720,height:1280,channels:3,background:'#ff0000'}}).jpeg().toBuffer();
  const original=request('POST',rawPhoto,{'content-type':'image/jpeg'});
  await uploadMedia(original.req,original.res,editor,true);assert.equal(original.status(),201);
  const originalUrl=JSON.parse(original.body()!).url as string;
  const design={background:'#000000',layers:[],faceMask:{circleId:group1,stickers:[{id:'one',x:50,y:50,size:30},{id:'two',x:20,y:25,size:20}]}};
  const maskedInput={type:'story',text:'MASKED PHOTO',mediaKind:'image',image:originalUrl,storyDesign:design};
  const writeMasked=async(data:unknown,who=editorIdentity)=>{const f=request('POST',data);await handlePublicationWrites(f.req,f.res,new URL('https://owner.example/api/social/posts'),'posts','POST',who,realMutate);return f};
  await assert.rejects(writeMasked({...maskedInput,storyDesign:{...design,faceMask:{...design.faceMask,circleId:a}}}),/circle ownership/);
  await assert.rejects(writeMasked({...maskedInput,image:originalUrl.replace('/private-media/','/media/')}),/Invalid masked story photo/);
  await assert.rejects(writeMasked({...maskedInput,mediaKind:'video'}),/public photo story/);
  await assert.rejects(writeMasked({...maskedInput,visibility:{kind:'private'}}),/public photo story/);
  await assert.rejects(writeMasked({...maskedInput,storyDesign:{...design,faceMask:{...design.faceMask,stickers:[{id:'x',x:50,y:50,size:101}]}}}),/Invalid face sticker/);
  await assert.rejects(writeMasked({...maskedInput,storyDesign:{...design,faceMask:{...design.faceMask,stickers:[]}}}),/Invalid face mask/);
  const maskedResponse=await writeMasked(maskedInput);assert.equal(maskedResponse.status(),201);
  const maskedPost=JSON.parse(maskedResponse.body()!).post as Post;assert.ok(maskedPost.maskedVariant);
  const variant=maskedPost.maskedVariant!, publicMaskPath=new URL(maskedPost.image!).pathname, privateMaskPath=new URL(variant.image).pathname;
  assert.notEqual(maskedPost.image,variant.image);
  assert.equal(maskedPost.storyDesign?.faceMask,undefined);
  assert.ok(mediaPublished(publicMaskPath));
  assert.equal(mediaPublished(privateMaskPath),false);
  assert.equal(privateMediaReferenced(new URL(originalUrl).pathname,readerActor),false);
  assert.ok(privateMediaReferenced(privateMaskPath,readerActor));
  assert.equal(privateMediaReferenced(privateMaskPath,outsider),false);
  for(const name of [...aggregates,'post/'+maskedPost.id]){
   const content=(await publicFile(prefix+name))!.content.toString();
   assert.ok(content.includes(maskedPost.image!));
   assert.ok(!content.includes(variant.image)&&!content.includes(originalUrl)&&!content.includes(group1)&&!content.includes('faceMask'));
  }
  const rss=(await publicFile(prefix+'rss.xml'))!.content.toString();
  const {parseFeed}=await import('./modules/feed/parser.js');
  assert.equal(parseFeed(rss,baseUrl(editor)+'rss.xml').find(i=>i.link.endsWith(maskedPost.id))?.maskedStory,true);
  const pubJson=JSON.parse((await publicFile(prefix+'feed.json'))!.content.toString());assert.equal(pubJson.items.find((i:any)=>i.url.endsWith(maskedPost.id))._ownsfera_masked_story,true);
  const pixel=async(path:string,x:number,y:number)=>{
   const m=new URL(path).pathname.split('/');const file=join(root,'social','media',(m[2]==='private-media'?'private-':'')+m[3],m[4]);
   const {data,info}=await sharp(await readFile(file)).removeAlpha().raw().toBuffer({resolveWithObject:true});
   assert.equal(info.width,720);assert.equal(info.height,1280);return [...data.subarray((y*720+x)*3,(y*720+x)*3+3)];
  };
  assert.notDeepEqual(await pixel(maskedPost.image!,360,640),await pixel(variant.image,360,640));
  assert.deepEqual(await pixel(maskedPost.image!,260,540),await pixel(variant.image,260,540),'transparent corner must preserve the photo');
  assert.ok((await pixel(variant.image,360,640))[0]>240);
  assert.ok((await pixel(maskedPost.image!,10,10))[0]>240);
  const entries=await privateItems(editor,readerActor);
  assert.equal(entries.filter(i=>i.id===maskedPost.id).length,1);
  assert.equal(entries.find(i=>i.id===maskedPost.id)?.maskedStory,true);assert.equal(entries.find(i=>i.id===maskedPost.id)?.restrictedAudience,'circles');
  assert.ok(entries.find(i=>i.id===maskedPost.id)?.image?.startsWith(variant.image));
  assert.equal((await privateItems(editor,outsider)).some(i=>i.id===maskedPost.id),false);
  const {feedsFor}=await import('./modules/feed/service.js');
  const followerLocal=blank();followerLocal.sources=[{slug:'masked-owner',type:'user',name:'Editor',url:baseUrl(editor),handle:'Editor',bio:''}];
  const localEntries=(await feedsFor(followerLocal,reader))[0].items.filter(i=>i.id===maskedPost.id);
  assert.equal(localEntries.length,1);assert.equal(localEntries[0].restricted,true);
  assert.ok(localEntries[0].image?.startsWith(variant.image));
  const publicEntries=(await feedsFor(followerLocal,'u_'+'d'.repeat(40)))[0].items.filter(i=>i.id===maskedPost.id);
  assert.equal(publicEntries.length,1);assert.equal(publicEntries[0].image,maskedPost.image);

  const maskedHtml=await readPrivateFile(editor,'post-'+maskedPost.id,readerActor);assert.ok(maskedHtml?.toString().includes(variant.image));
  assert.equal(await readPrivateFile(editor,'post-'+maskedPost.id,outsider),null);
  const maskedPage=new URL('post/'+maskedPost.id,baseUrl(editor));
  const {changeComments}=await import('./comment-federation.js');
  await changeComments(maskedPage.href,baseUrl(editor),'add','Public masked-story comment','',null);
  const maskDeps={...deps,publicFile};
  const publicView=request('GET');await handlePublicRoutes(publicView.req,publicView.res,maskedPage,false,false,maskDeps);
  assert.equal(publicView.status(),200);assert.ok(publicView.body()?.includes(maskedPost.image!));assert.ok(!publicView.body()?.includes(variant.image));assert.match(publicView.body()!,/Public masked-story comment/);assert.equal(publicView.headers()['Vary'],'Cookie');
  const authorizedView=request('GET');await handlePublicRoutes(authorizedView.req,authorizedView.res,maskedPage,false,false,{...maskDeps,session:()=>({...editorIdentity,id:reader}),profileAllowed:()=>true});
  assert.equal(authorizedView.status(),200);assert.equal(authorizedView.headers()['Cache-Control'],'private, no-store');assert.ok(authorizedView.body()?.includes(variant.image));assert.match(authorizedView.body()!,/Public masked-story comment/);assert.match(authorizedView.body()!,/Comments are public/);assert.match(authorizedView.body()!,/public-page-theme-v1/);assert.match(authorizedView.body()!,/data-icon="circles"/);assert.doesNotMatch(authorizedView.body()!,/<h1>/);assert.ok(authorizedView.body()?.includes('?profile='+reader));

  const {handlePublicationDetail}=await import('./modules/publications/routes.js');
  for(const [member,expected] of [[reader,variant.image],['u_'+'d'.repeat(40),maskedPost.image!]]){
   const f=request('GET');const route='publication/'+editor+'/'+maskedPost.id;
   await handlePublicationDetail(f.req,f.res,new URL('https://owner.example/api/social/'+route),route,'GET',{...editorIdentity,id:member},realMutate);
   assert.equal(f.status(),200);assert.ok(JSON.parse(f.body()!).item.image.startsWith(expected));assert.equal(JSON.parse(f.body()!).item.title,'');
  }
  await assert.rejects(edit({kind:'private'},editorIdentity,'posts/'+maskedPost.id+'/visibility'),/Masked stories must remain public/);
  // A federated member gets the same static entry through signed requests, and loses it immediately on revocation.
  database().prepare('INSERT INTO trusted_circle_members VALUES(?,?)').run(group1,remote);
  await realMutate(editor,editorIdentity,()=>{});
  const maskTarget='https://owner.example/federation/private/'+editor+'/'+group1;
  const signedMask=request('GET',{},signPrivateGet(maskTarget,remote,key));
  await privateFederation(signedMask.req,signedMask.res,new URL(maskTarget),remoteFetch);
  assert.equal(signedMask.status(),200);assert.ok(signedMask.body()?.includes(variant.image));assert.ok(!signedMask.body()?.includes(originalUrl));
  // Photo galleries preserve the original aspect ratio and use per-photo grants.
  const uploadPhoto=async(color:string,restricted:boolean)=>{
   const bytes=await sharp({create:{width:320,height:180,channels:3,background:color}}).jpeg().toBuffer();
   const f=request('POST',bytes,{'content-type':'image/jpeg'});await uploadMedia(f.req,f.res,editor,restricted);assert.equal(f.status(),201);return JSON.parse(f.body()!).url as string;
  };
  const rawA=await uploadPhoto('#12ab34',true),rawB=await uploadPhoto('#9b1a96',true),plain=await uploadPhoto('#123456',false);
  const galleryInput={type:'post',text:'MASKED GALLERY',mediaKind:'image',image:rawA,images:[rawA,rawB,plain],photoMasks:[{index:0,mask:design.faceMask},{index:1,mask:{...design.faceMask,circleId:group2}}]};
  await assert.rejects(writeMasked({...galleryInput,images:[rawA,rawB,plain],photoMasks:[galleryInput.photoMasks[0],galleryInput.photoMasks[0]]}),/Invalid photo mask index/);
  await assert.rejects(writeMasked({...galleryInput,photoMasks:[{index:0,mask:{...design.faceMask,circleId:a}}]}),/circle ownership|Invalid gallery image/);
  await assert.rejects(writeMasked({...galleryInput,images:[plain,rawB,plain]}),/Invalid gallery image/);
  await assert.rejects(writeMasked({...galleryInput,visibility:{kind:'private'}}),/public photo post/);
  const galleryResponse=await writeMasked(galleryInput);assert.equal(galleryResponse.status(),201);
  const gallery=JSON.parse(galleryResponse.body()!).post as Post;
  const [va,vb]=gallery.maskedImages!,[pa,pb,pc]=gallery.images!;
  assert.equal(pc,plain);assert.notEqual(pa,rawA);assert.notEqual(pb,rawB);
  const galleryMediaPath=(v:string)=>new URL(v).pathname;
  const dims=await sharp(await readFile(join(root,'social','media',editor.slice(2),galleryMediaPath(pa).split('/').pop()!))).metadata();
  assert.equal(dims.width,320);assert.equal(dims.height,180);
  for(const name of [...aggregates,'post/'+gallery.id]){
   const html=(await publicFile(prefix+name))!.content.toString();
   assert.ok(html.includes(pa));assert.ok(!html.includes(va.image)&&!html.includes(vb.image)&&!html.includes(rawA)&&!html.includes(rawB)&&!html.includes(group1)&&!html.includes(group2));
  }
  for(const name of ['rss.xml','atom.xml']){
   const parsed=parseFeed((await publicFile(prefix+name))!.content.toString(),baseUrl(editor)+name).find(i=>i.link.endsWith(gallery.id))!;
   assert.equal(parsed.maskedMedia,true);assert.deepEqual(parsed.images,gallery.images);
  }
  const both=(await privateItems(editor,readerActor)).filter(i=>i.id===gallery.id);
  assert.equal(both.length,1);assert.ok(both[0].images![0].startsWith(va.image));assert.ok(both[0].images![1].startsWith(vb.image));assert.equal(both[0].images![2],plain);
  const one=(await privateItems(editor,remote)).find(i=>i.id===gallery.id)!;
  assert.deepEqual(one.images,[va.image,pb,plain]);assert.equal(one.maskedMedia,true);
  assert.equal(privateMediaReferenced(galleryMediaPath(va.image),remote),true);assert.equal(privateMediaReferenced(galleryMediaPath(vb.image),remote),false);
  assert.equal(privateMediaReferenced(galleryMediaPath(va.image),outsider),false);
  const oneHtml=(await readPrivateFile(editor,'post-'+gallery.id,remote))!.toString();assert.ok(oneHtml.includes(va.image));assert.ok(!oneHtml.includes(vb.image));assert.ok(oneHtml.includes(pb));
  const signedGallery=request('GET',{},signPrivateGet(maskTarget,remote,key));await privateFederation(signedGallery.req,signedGallery.res,new URL(maskTarget),remoteFetch);
  assert.equal(signedGallery.status(),200);assert.ok(signedGallery.body()?.includes(va.image));assert.ok(!signedGallery.body()?.includes(vb.image));
  await assert.rejects(edit({kind:'private'},editorIdentity,'posts/'+gallery.id+'/visibility'),/Masked publications must remain public/);
  changeCircle(editor,group1,'First',[]);
  assert.equal(privateMediaReferenced(privateMaskPath,readerActor),false);
  assert.equal(privateMediaReferenced(privateMaskPath,remote),false);
  assert.equal(await readPrivateFile(editor,group1,remote),null);
  const revokedMask=request('GET',{},signPrivateGet(maskTarget,remote,key));
  await privateFederation(revokedMask.req,revokedMask.res,new URL(maskTarget),remoteFetch);
  assert.equal(revokedMask.status(),404);
  await realMutate(editor,editorIdentity,()=>{});
  assert.ok(await publicFile(prefix+'post/'+maskedPost.id));
  assert.equal((await privateItems(editor,readerActor)).some(i=>i.id===maskedPost.id),false);
  const remaining=(await privateItems(editor,readerActor)).find(i=>i.id===gallery.id)!;
  assert.equal(remaining.images![0],pa);assert.ok(remaining.images![1].startsWith(vb.image));assert.equal(privateMediaReferenced(galleryMediaPath(va.image),readerActor),false);
  assert.equal(privateMediaReferenced(galleryMediaPath(vb.image),readerActor),true);assert.equal(await readPrivateFile(editor,'post-'+gallery.id,remote),null);
  assert.ok((await privateItems(editor,baseUrl(editor))).some(i=>i.id===maskedPost.id));

  // An owner can explicitly publish the existing unmasked raster(s), including
  // a gallery with different circles per slot. The regular edit and visibility
  // endpoints must never expose an unmasked version as a side effect.
  const editContent=async(pid:string,data:unknown,who=editorIdentity)=>{
   const route='posts/'+pid,f=request('PUT',data);
   await handlePublicationWrites(f.req,f.res,new URL('https://owner.example/api/social/'+route),route,'PUT',who,realMutate);
   return f;
  };
  const publishPath=(value:string)=>value.replace('/private-media/','/media/');
  const diskPath=(value:string)=>{const u=new URL(value).pathname.split('/');return join(root,'social','media',(u[2]==='private-media'?'private-':'')+u[3],u[4])};
  const storyPublic=publishPath(variant.image),galleryPublic=[publishPath(va.image),publishPath(vb.image),plain];
  const textEditResponse=await editContent(maskedPost.id,{text:'MASKED PHOTO (edited text)'});
  const editedMasked=JSON.parse(textEditResponse.body()!).post as Post;
  assert.equal(editedMasked.image,maskedPost.image);assert.deepEqual(editedMasked.maskedVariant,variant);
  assert.equal(mediaPublished(new URL(storyPublic).pathname),false);
  await assert.rejects(editContent(maskedPost.id,{visibility:{kind:'public'}}),/Masked stories must remain public/);
  await assert.rejects(editContent(maskedPost.id,{publishUnmasked:true},{...editorIdentity,id:reader}),/Post not found/);
  await assert.rejects(editContent(maskedPost.id,{publishUnmasked:true},{...editorIdentity,provider:'anonymous'}),/unavailable/);
  // A missing second variant must not publish the first or commit an incomplete gallery.
  const missing=diskPath(vb.image);
  await rename(missing,missing+'.test');
  try{
   await assert.rejects(editContent(gallery.id,{publishUnmasked:true}),/ENOENT/);
   assert.equal(mediaPublished(new URL(galleryPublic[0]).pathname),false);
   const stillMasked=(await feedsFor(followerLocal,reader))[0].items.find(i=>i.id===gallery.id)!;
   assert.equal(stillMasked.maskedMedia,true);
  }finally{await rename(missing+'.test',missing)}
  for(const [original,expected] of [[maskedPost,[storyPublic]],[gallery,galleryPublic]] as const){
   const f=await editContent(original.id,{publishUnmasked:true,image:'https://not-author.example/other.webp'});
   assert.equal(f.status(),200);
   const result=JSON.parse(f.body()!).post as Post;
   assert.equal(result.id,original.id);assert.equal(result.createdAt,original.createdAt);
   assert.equal(result.expiresAt,original.expiresAt);
   assert.ok(result.editedAt);assert.equal(result.updatedAt,result.editedAt);
   assert.equal(result.maskedVariant,undefined);assert.equal(result.maskedImages,undefined);assert.equal(result.visibility,undefined);
   assert.equal(result.image,expected[0]);
   assert.deepEqual(result.images,original.images?expected:undefined);
   for(const url of expected){assert.ok(mediaPublished(new URL(url).pathname))}
   const originalVariants=original.maskedImages?.map(v=>v.image)||[original.maskedVariant!.image];
   for(const url of originalVariants){
    assert.deepEqual(await readFile(diskPath(publishPath(url))),await readFile(diskPath(url)));
    assert.equal(privateMediaReferenced(new URL(url).pathname,readerActor),false);
   }
   assert.equal((await privateItems(editor,readerActor)).some(i=>i.id===original.id),false);
   assert.equal(await readPrivateFile(editor,'post-'+original.id,readerActor),null);
   const article=(await publicFile(prefix+'post/'+original.id))!.content.toString();
   assert.ok(article.includes('</time> <span>(edited)</span>'));
   assert.ok(article.includes('datetime="'+original.createdAt+'"'));
   assert.ok(!article.includes('/private-media/'));
   for(const name of ['rss.xml','atom.xml']){
    const publicFeed=(await publicFile(prefix+name))!.content.toString();
    const item=parseFeed(publicFeed,baseUrl(editor)+name).find(i=>i.link.endsWith(original.id))!;
    assert.equal(item.image,expected[0]);assert.equal(item.maskedMedia,undefined);assert.equal(item.maskedStory,undefined);
    assert.equal(item.editedAt,result.editedAt);
    assert.equal(Math.floor(Date.parse(item.publishedAt)/1000),Math.floor(Date.parse(original.createdAt)/1000));
    if(original.images)assert.deepEqual(item.images,expected);
    assert.ok(!publicFeed.includes('/private-media/'));
   }
   const json=JSON.parse((await publicFile(prefix+'feed.json'))!.content.toString()).items.find((i:any)=>i.url.endsWith(original.id));
   assert.equal(json.image,expected[0]);assert.equal(json.date_modified,result.editedAt);assert.equal(json.date_published,original.createdAt);
   assert.equal(json._ownsfera_masked_story,undefined);assert.equal(json._ownsfera_masked_media,undefined);
   if(original.images)assert.deepEqual(json.attachments.map((a:any)=>a.url),expected);
   const repeat=await editContent(original.id,{publishUnmasked:true});
   assert.equal(JSON.parse(repeat.body()!).post.editedAt,result.editedAt);
  }
  const after=(await feedsFor(followerLocal,reader))[0].items.filter(i=>i.id===maskedPost.id||i.id===gallery.id);
  assert.equal(after.length,2);assert.ok(after.every(i=>!i.restricted&&!i.maskedStory&&!i.maskedMedia));
  assert.deepEqual(after.find(i=>i.id===gallery.id)?.images,galleryPublic);
  const afterView=request('GET');await handlePublicRoutes(afterView.req,afterView.res,maskedPage,false,false,maskDeps);
  assert.equal(afterView.status(),200);assert.ok(afterView.body()?.includes(storyPublic));assert.match(afterView.body()!,/Public masked-story comment/);
 }finally{closeStorage();await rm(root,{recursive:true,force:true})}
});
