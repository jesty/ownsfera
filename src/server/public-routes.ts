import type {IncomingMessage,ServerResponse} from 'node:http';
import {createHash} from 'node:crypto';
import {localIdentity,session} from '../auth.js';
import {defaultProfile,profileAllowed} from '../family-store.js';
import {serveMedia,servePrivateMedia} from '../social-media.js';
import {federationMessages} from '../messaging.js';
import {publicFile,publicComments,recordFeedRead,adSenseAdsTxt} from '../social.js';
import {applyPublicPageTheme} from './public-page-theme.js';
import {json} from './http.js';
import {baseUrl} from '../modules/feed/public-urls.js';
import {circlesEnabled} from '../modules/circles/routes.js';
import {canReadPrivatePost,readPrivateFile,restrictedPost} from '../modules/circles/static-feeds.js';
import {serveRemoteAsset} from '../modules/circles/remote-assets.js';
import {publicPostComments,insertPublicComments} from '../modules/publications/public-files.js';
import {privateMediaPattern} from '../modules/circles/media-access.js';
import {escapeHtml} from '../modules/publications/render.js';
import {hasMaskedMedia} from '../modules/publications/masked-variants.js';
import {load} from '../modules/profiles/repository.js';
import {followActionMarker,profileFollowControl} from './profile-follow-control.js';
import {privateFederation} from '../modules/circles/federation.js';

const defaults={localIdentity,session,profileAllowed,serveMedia,federationMessages,publicFile,publicComments,recordFeedRead,adSenseAdsTxt,loadSources:async(id:string)=>(await load(id)).sources};
export async function handlePublicRoutes(req:IncomingMessage,res:ServerResponse,url:URL,GUEST:boolean,DEMO:boolean,dependencies:typeof defaults=defaults):Promise<boolean>{
 const {localIdentity,session,profileAllowed,serveMedia,federationMessages,publicFile,publicComments,recordFeedRead,adSenseAdsTxt,loadSources}=dependencies;
  if(req.method==='GET'&&(url.pathname.startsWith('/social/private-media/')||url.pathname.startsWith('/social/private-remote/'))){
   const viewer=!GUEST&&circlesEnabled()?session(req,res):null;
   if(viewer&&viewer.provider!=='anonymous'){const profile=url.searchParams.get('profile')||defaultProfile(viewer.id,viewer.profileScope);if(profileAllowed(viewer.id,profile,viewer.profileScope)&&await (url.pathname.startsWith('/social/private-remote/')?serveRemoteAsset(req,res,url.pathname,profile):servePrivateMedia(req,res,url.pathname,baseUrl(profile))))return true}
   json(res,404,{error:'Media not found'});return true;
  }
  // Static user media is public, bounded and cached independently of the Actions image cache.
  if(req.method==='GET'&&url.pathname.startsWith('/social/media/')){
   const owner='u_'+url.pathname.split('/')[3];const viewer=GUEST?localIdentity():session(req,res);const own=!!viewer&&(GUEST?viewer.id===owner:profileAllowed(viewer.id,owner,viewer.profileScope));
   if(await serveMedia(req,res,url.pathname,own))return true;
   json(res,404,{error:'Media not found'});return true;
  }
  if(req.method==='GET'&&url.pathname==='/ads.txt'){const content=adSenseAdsTxt();res.writeHead(content?200:404,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(content);return true;}
  if(await privateFederation(req,res,url))return true;
  if(await federationMessages(req,res,url))return true;
  if(await publicComments(req,res,url))return true;
  // Public social profiles and RSS/Atom/JSON feeds are independent of login.
  if(req.method==='GET'&&/^\/social\/u\/([a-f0-9]{40})(?:\/|$)/.test(url.pathname)){
   const post=/^\/social\/u\/([a-f0-9]{40})\/post\/([a-f0-9-]{36})\/?$/.exec(url.pathname);
   const privatePost=post?restrictedPost('u_'+post[1],post[2],true):undefined;
   if(post&&privatePost){
    const viewer=!GUEST&&circlesEnabled()?session(req,res):null;
    if(viewer&&viewer.provider!=='anonymous'){
     const profile=url.searchParams.get('profile')||defaultProfile(viewer.id,viewer.profileScope);
     const owner='u_'+post[1],pid=post[2],ownerUrl=baseUrl(owner);
     if(profileAllowed(viewer.id,profile,viewer.profileScope)&&canReadPrivatePost(owner,pid,baseUrl(profile))){
      const comments=hasMaskedMedia(privatePost)?await publicPostComments(owner,pid,true):'';
      const bytes=await readPrivateFile(owner,'post-'+pid,baseUrl(profile));
      if(bytes){
       // The static federated HTML stays untouched; only bind this browser's authorized profile to its links.
       let html=bytes.toString('utf8');
       if(comments)html=insertPublicComments(html,comments);
       html=html.replace(/\b(src|href)="([^"]+)"/g,(match,attribute,value)=>{
        try{const u=new URL(value,ownerUrl);if(u.origin!==new URL(ownerUrl).origin)return match;
         if(privateMediaPattern.test(u.pathname)||u.pathname==='/social/post/'+owner+'/'+pid){u.searchParams.set('profile',profile);return attribute+'="'+escapeHtml(u.href)+'"'}
        }catch{}return match;
       });
       res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','Vary':'Cookie','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow, noarchive'});res.end(Buffer.from(applyPublicPageTheme(html)));return true;
      }
     }
    }
    // A masked story has a safe public fallback, unlike an entirely private publication.
    if(!hasMaskedMedia(privatePost)){json(res,404,{error:'Profile not found'});return true}
   }
   const asset=await publicFile(url.pathname);
   if(!asset){json(res,404,{error:'Profile not found'});return true;}
   let content=asset.type==='text/html'?Buffer.from(applyPublicPageTheme(asset.content.toString('utf8'))):asset.content;
   const ownerMatch=/^\/social\/u\/([a-f0-9]{40})(?:\/index\.html)?\/?$/.exec(url.pathname);
   const personalized=!!ownerMatch&&asset.type==='text/html'&&followActionMarker.test(content.toString('utf8'));
   if(personalized&&ownerMatch){
    const viewer=GUEST?localIdentity():session(req,res);
    if(viewer){
     const owner='u_'+ownerMatch[1];
     const profile=GUEST?viewer.id:url.searchParams.get('profile')||defaultProfile(viewer.id,viewer.profileScope);
     const allowed=GUEST||profileAllowed(viewer.id,profile,viewer.profileScope);
     const sources=allowed&&profile!==owner?await loadSources(profile):[];
     content=Buffer.from(profileFollowControl(content.toString('utf8'),owner,baseUrl(owner),allowed?profile:null,sources));
    }
   }
   const cache=personalized?'private, no-store':DEMO?'no-store':post?'public, max-age=0, must-revalidate':asset.deadline===undefined?'public, max-age=60, must-revalidate':'public, max-age='+Math.max(0,Math.min(60,Math.floor((asset.deadline-Date.now())/1000)))+', must-revalidate';
   const vary=personalized||privatePost?{'Vary':'Cookie'}:{};
   const etag='"'+createHash('sha256').update(content).digest('hex')+'"';
   if(!personalized&&req.headers['if-none-match']===etag){res.writeHead(304,{ETag:etag,'Cache-Control':cache,...vary});res.end();return true;}
   res.writeHead(200,{'Content-Type':asset.type+'; charset=utf-8','Cache-Control':cache,ETag:etag,'X-Content-Type-Options':'nosniff',...vary});
   if(['application/rss+xml','application/atom+xml','application/feed+json'].includes(asset.type)){const target=/^\/social\/u\/([a-f0-9]{40})/.exec(url.pathname);if(target)res.once('finish',()=>recordFeedRead('u_'+target[1]))}
   res.end(content);return true;
  }
 return false;
}
