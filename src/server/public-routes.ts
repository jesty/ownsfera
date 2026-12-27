import type {IncomingMessage,ServerResponse} from 'node:http';
import {createHash} from 'node:crypto';
import {localIdentity,session} from '../auth.js';
import {profileAllowed} from '../family-store.js';
import {serveMedia} from '../social-media.js';
import {federationMessages} from '../messaging.js';
import {publicFile,publicComments,recordFeedRead,adSenseAdsTxt} from '../social.js';
import {applyPublicPageTheme} from './public-page-theme.js';
import {json} from './http.js';
import {privateFederation} from '../modules/circles/federation.js';

const defaults={localIdentity,session,profileAllowed,serveMedia,federationMessages,publicFile,publicComments,recordFeedRead,adSenseAdsTxt};
export async function handlePublicRoutes(req:IncomingMessage,res:ServerResponse,url:URL,GUEST:boolean,DEMO:boolean,dependencies:typeof defaults=defaults):Promise<boolean>{
 const {localIdentity,session,profileAllowed,serveMedia,federationMessages,publicFile,publicComments,recordFeedRead,adSenseAdsTxt}=dependencies;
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
   const asset=await publicFile(url.pathname);
   if(!asset){json(res,404,{error:'Profile not found'});return true;}
   const content=asset.type==='text/html'?Buffer.from(applyPublicPageTheme(asset.content.toString('utf8'))):asset.content;
   const etag='"'+createHash('sha256').update(content).digest('hex')+'"';
   if(req.headers['if-none-match']===etag){res.writeHead(304,{ETag:etag,'Cache-Control':DEMO?'no-store':'public, max-age=60, stale-while-revalidate=300'});res.end();return true;}
   res.writeHead(200,{'Content-Type':asset.type+'; charset=utf-8','Cache-Control':'public, max-age=60, stale-while-revalidate=300',ETag:etag,'X-Content-Type-Options':'nosniff'});
   if(['application/rss+xml','application/atom+xml','application/feed+json'].includes(asset.type)){const target=/^\/social\/u\/([a-f0-9]{40})/.exec(url.pathname);if(target)res.once('finish',()=>recordFeedRead('u_'+target[1]))}
   res.end(content);return true;
  }
 return false;
}
