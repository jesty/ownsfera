import type {IncomingMessage,ServerResponse} from 'node:http';
import {correctOrigin,localIdentity,session} from '../auth.js';
import {defaultProfile} from '../family-store.js';
import {uploadGate} from '../performance.js';
import {classifyFollowLink,sharedPostText} from '../share.js';
import {parseAndroidShare,stashSharedFile} from '../share-upload.js';
import {redirect} from './http.js';
const defaults={correctOrigin,localIdentity,session,defaultProfile,parseShare:(req:IncomingMessage)=>uploadGate.run(()=>parseAndroidShare(req)),stashSharedFile};
export async function handleShareTarget(req:IncomingMessage,res:ServerResponse,url:URL,GUEST:boolean,dependencies:typeof defaults=defaults):Promise<boolean>{
 if(req.method!=='POST'||url.pathname!=='/share-target')return false;
 const {correctOrigin,localIdentity,session,defaultProfile,parseShare,stashSharedFile}=dependencies;
 if(!correctOrigin(req)){redirect(res,'/?shareError='+encodeURIComponent('Share origin not allowed'),303);return true}
 const identity=GUEST?localIdentity():session(req,res);
 if(!identity){redirect(res,'/',303);return true}
 let shared:Awaited<ReturnType<typeof parseAndroidShare>>;
 try{shared=await parseShare(req)}catch(e){redirect(res,'/?shareError='+encodeURIComponent((e as Error).message),303);return true}
 const target=classifyFollowLink(shared.params);
 const link=target?.url;
 const note=sharedPostText(shared.params);
 if(!shared.file&&link){redirect(res,'/social/follow?'+new URLSearchParams({add:link,...(note?{note}:{})}).toString(),303);return true}
 if(shared.file){
  const selected=defaultProfile(identity.id,identity.profileScope);
  const token=stashSharedFile(selected,shared.file);
  redirect(res,'/social/create?'+new URLSearchParams({upload:token,profile:selected,...(link?{url:link}:{}),...(note?{text:note}:{})}).toString(),303);return true;
 }
 redirect(res,'/social/create?'+new URLSearchParams({text:note}).toString(),303);return true;
}
