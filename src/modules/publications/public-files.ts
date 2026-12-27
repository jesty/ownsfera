import {expiredPublication,snapshotFresh,snapshotDeadline,snapshotTracked} from './story-archive.js';
import {storyExpired} from '../../shared/publication-placement.js';
import {readFile,stat} from 'node:fs/promises';
import {join} from 'node:path';
import {ROOT} from '../../multi-store.js';
import {baseUrl} from '../feed/public-urls.js';
import type {SocialUser} from '../feed/types.js';
import {restrictedPost} from '../circles/static-feeds.js';
import {isPublic} from '../circles/repository.js';
import {socialStats} from '../profiles/stats.js';
import {publicAdMarkup} from '../advertising/service.js';
import {listComments} from '../../comment-federation.js';
import {escapeHtml,publicProfileVersion,generatePublicFiles} from './render.js';
const PUBLIC=join(ROOT,'social','public');
async function publicPostComments(id:string,pid:string){
 const post=new URL('post/'+pid,baseUrl(id)).href;
 const items=await listComments(post);
 const detail='/social/post/'+id+'/'+pid;
 return '<section aria-label="Comments" style="border-top:1px solid #dfd6ed;padding:16px 0;margin-top:16px"><h2>Comments · '+items.length+'</h2>'+(items.length?items.map(c=>'<div style="border-bottom:1px solid #dfd6ed;padding:8px 0"><strong>'+escapeHtml(c.author?.name||'Anonymous')+'</strong> <small>'+escapeHtml(new Date(c.createdAt).toLocaleString('en-GB'))+'</small><p style="white-space:pre-wrap;overflow-wrap:anywhere">'+escapeHtml(c.text)+'</p></div>').join(''):'<p>No comments yet</p>')+'<p><a href="'+escapeHtml(detail)+'">Open in ownsfera to comment</a></p></section>';
}
export async function publicFile(pathname:string):Promise<{content:Buffer,type:string,deadline?:number}|null>{
 const match=/^\/social\/u\/([a-f0-9]{40})(?:\/(rss\.xml|atom\.xml|feed\.json|index\.html|post\/[a-f0-9-]{36})?)?\/?$/.exec(pathname);
 if(!match)return null;
 const id='u_'+match[1];const name=match[2]||'index.html';
 if(name.startsWith('post/')?(expiredPublication(id,name.slice(5))||restrictedPost(id,name.slice(5))):!snapshotFresh(id,'public'))return null;
 const before=snapshotDeadline(id,'public');
 const file=join(PUBLIC,match[1],name.startsWith('post/')?name+'.html':name);
 try{
  let content=await readFile(file);
  if(name==='index.html'){const stats=socialStats(id);const controls='<p aria-label="Profile statistics">'+stats.followers+' Followers · '+stats.following+' Following · '+stats.reads24h+' Feed reads / 24h</p><p><a href="/social/follow?add='+encodeURIComponent(baseUrl(id))+'">Follow on ownsfera</a></p>';content=Buffer.from(content.toString('utf8').replace('</header>',controls+'</header>'))}

  if(name.startsWith('post/')){const canonical=new URL(name,baseUrl(id)).href;content=Buffer.from(content.toString('utf8').replace('</head>','<link rel="alternate" type="application/json+oembed" href="'+escapeHtml(canonical+'/oembed')+'"></head>'))}
  if(name==='index.html'||name.startsWith('post/')){const markup=publicAdMarkup(id,name==='index.html'?undefined:name.slice(5));const comments=name.startsWith('post/')?await publicPostComments(id,name.slice(5)):'';if(markup||comments)content=Buffer.from(content.toString('utf8').replace('</main>',markup+comments+'</main>'))}
  if(name.startsWith('post/')?(expiredPublication(id,name.slice(5))||restrictedPost(id,name.slice(5))):!snapshotFresh(id,'public'))return null;
  if(!name.startsWith('post/')&&before!==null&&before<=Date.now())return null;
  const type=name==='rss.xml'?'application/rss+xml':name==='atom.xml'?'application/atom+xml':name==='feed.json'?'application/feed+json':'text/html';
  return {content,type,deadline:snapshotDeadline(id,'public')??undefined};
 }catch(error){
  if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;
  return null;
 }
}

/** Startup repair only: a normal HTTP read must never trigger generation. */
export async function repairPublicFiles(id:string,user:SocialUser){
 const dir=join(PUBLIC,id.slice(2));
 const html=await readFile(join(dir,'index.html'),'utf8').catch(()=>null);
 const names=['rss.xml','atom.xml','feed.json',...user.posts.filter(p=>isPublic(p)&&!storyExpired(p)).map(p=>'post/'+p.id+'.html')];
 if(!snapshotTracked(id,'public')||!snapshotFresh(id,'public')||!html?.includes(publicProfileVersion)||(await Promise.all(names.map(name=>stat(join(dir,name)).then(s=>s.isFile()).catch(()=>false)))).some(ok=>!ok))await generatePublicFiles(id,user);
}
