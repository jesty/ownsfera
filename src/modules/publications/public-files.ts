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
/** Public comments are the same ledger for both variants of a masked story. Never call for a fully private post. */
export async function publicPostComments(id:string,pid:string,publicNotice=false){
 const post=new URL('post/'+pid,baseUrl(id)).href;
 const items=await listComments(post);
 const detail='/social/post/'+id+'/'+pid;
 return '<div class="sw-comments-inline"><section class="sw-comments-panel" aria-label="Comments"><header><h2>Comments · '+items.length+'</h2></header>'+(publicNotice?'<p class="sw-comment-public-notice">Comments are public.</p>':'')+'<div class="sw-comments-list">'+(items.length?items.map(c=>'<article><div class="sw-comment-meta"><strong>'+escapeHtml(c.author?.name||'Anonymous')+'</strong><time datetime="'+escapeHtml(c.createdAt)+'">'+escapeHtml(new Date(c.createdAt).toLocaleString('en-GB'))+'</time></div><p>'+escapeHtml(c.text)+'</p></article>').join(''):'<p>No comments yet</p>')+'</div><a href="'+escapeHtml(detail)+'">Open in ownsfera to comment</a></section></div>';
}
export function insertPublicComments(html:string,comments:string){
 const marker=/<!-- publication-comments -->[\s\S]*?<!-- \/publication-comments -->/;
 return marker.test(html)?html.replace(marker,()=>comments):html.replace('</main>',()=>comments+'</main>');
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
  if(name==='index.html'){
   const stats=socialStats(id);
   const controls='<div class="sw-feed-profile-stats" aria-label="Profile statistics"><span><strong>'+stats.followers+'</strong> Followers</span><span><strong>'+stats.following+'</strong> Following</span><span><strong>'+stats.reads24h+'</strong> Feed reads / 24h</span></div>';
   const html=content.toString('utf8');
   content=Buffer.from(html.includes('<!-- profile-statistics -->')?html.replace('<!-- profile-statistics -->',()=>controls):html.replace('</header>',()=>controls+'</header>'));
  }

  if(name.startsWith('post/')){const canonical=new URL(name,baseUrl(id)).href;content=Buffer.from(content.toString('utf8').replace('</head>','<link rel="alternate" type="application/json+oembed" href="'+escapeHtml(canonical+'/oembed')+'"></head>'))}
  if(name==='index.html'||name.startsWith('post/')){const markup=publicAdMarkup(id,name==='index.html'?undefined:name.slice(5));const comments=name.startsWith('post/')?await publicPostComments(id,name.slice(5)):'';let html=content.toString('utf8');if(markup)html=html.includes('<!-- publication-comments -->')?html.replace('<!-- publication-comments -->',()=>markup+'<!-- publication-comments -->'):html.replace('</main>',()=>markup+'</main>');if(comments)html=insertPublicComments(html,comments);content=Buffer.from(html)}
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
