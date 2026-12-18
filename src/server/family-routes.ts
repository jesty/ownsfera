import type {IncomingMessage,ServerResponse} from 'node:http';
import {correctOrigin,type Identity} from '../auth.js';
import {consumeSensitiveAction} from '../device-sessions.js';
import {loadUser,type UserData} from '../multi-store.js';
import {managedSources,removeManagedSource} from '../social.js';
import {familyView,addOwnProfile,makeFamily,departFamily,inviteMember,profileAge,setProfileBirthDate,editFamilyEntry,pairingPrincipal,blacklistFor,managedMinors,canManageBlacklist,setBlacklist} from '../family-store.js';
import {json,body} from './http.js';
import {lockFamilyCompletion,invalidateFamilyDeviceLinks} from '../device-link.js';
import {listPasskeyPrincipals} from '../passkeys.js';
import {credentials} from './access-key-routes.js';

type FamilyContext={principal:Identity|null;identity:Identity|null;instanceAdmin:boolean;GUEST:boolean;DEMO:boolean;accessKeyEnabled?:boolean;users:Map<string,UserData>;saveUserOrdered:(id:string)=>Promise<void>};
// Caller must resolve the principal, authorize the selected profile and enforce upstream sensitive-action guards first.
export async function handleFamilyRoutes(req:IncomingMessage,res:ServerResponse,url:URL,context:FamilyContext):Promise<boolean>{
 const {principal,identity,instanceAdmin,GUEST,DEMO,users,saveUserOrdered}=context;
  if(url.pathname==='/api/blacklist'||url.pathname==='/api/family/controls'){
   if(!principal||!identity){json(res,401,{error:'Sign in required'});return true;}
   const familyControl=url.pathname==='/api/family/controls';
   if(familyControl&&(principal.profileScope||!instanceAdmin)){json(res,403,{error:'Instance administrator required'});return true;}
   if(req.method==='GET'){
    if(familyControl){const minors=managedMinors(principal.id);json(res,200,{profiles:await Promise.all(minors.map(async p=>({...p,rules:blacklistFor(p.id),sources:[...await managedSources(p.id),...(users.get(p.id)||await loadUser(p.id)).subscriptions.map(s=>({...s,kind:'search'}))]})))});return true;}
    json(res,200,{rules:blacklistFor(identity.id),editable:!principal.profileScope&&canManageBlacklist(principal.id,identity.id)});return true;
   }
   if(req.method!=='PUT'&&req.method!=='DELETE'&&!(req.method==='POST'&&!familyControl)){json(res,405,{error:'Method not allowed'});return true;}
   if(!correctOrigin(req)||principal.profileScope||(!DEMO&&!GUEST&&!consumeSensitiveAction(principal.id,principal.sessionId))){json(res,403,{error:'Confirm this operation with your passkey first'});return true;}
   const input=await body(req,128000);const target=familyControl?String(input.profileId||''):identity.id;
   if(!canManageBlacklist(principal.id,target)||familyControl&&!managedMinors(principal.id).some(p=>p.id===target)){json(res,403,{error:'Blacklist management not authorized'});return true;}
   if(req.method==='PUT'){json(res,200,{rules:setBlacklist(principal.id,target,input.rules)});return true;}
   if(req.method==='POST'){if(typeof input.rule!=='string'){json(res,400,{error:'Invalid blacklist rule'});return true;}json(res,200,{rules:setBlacklist(principal.id,target,[...new Set([...blacklistFor(target),input.rule])])});return true;}
   if(!familyControl){json(res,405,{error:'Method not allowed'});return true;}
   if(input.kind==='feed')await removeManagedSource(target,String(input.id||''));
   else if(input.kind==='search'){const user=users.get(target)||await loadUser(target);users.set(target,user);user.subscriptions=user.subscriptions.filter(s=>s.id!==input.id);await saveUserOrdered(target)}
   else{json(res,400,{error:'Invalid source type'});return true;}
   json(res,200,{ok:true});return true;
  }
  if(!GUEST&&url.pathname.startsWith('/api/family')){
   if(!principal){json(res,401,{error:'Sign in required'});return true;}
   if(req.method!=='GET'&&!correctOrigin(req)){json(res,403,{error:'Request origin not allowed'});return true;}
   if(req.method==='GET'&&url.pathname==='/api/family'){json(res,200,familyView(principal.id,principal.profileScope));return true;}
   if(req.method==='POST'){
    if(principal.profileScope||profileAge(principal.id)<18){json(res,403,{error:'Adult unrestricted account required to manage accounts'});return true;}
    const input=await body(req);
    if(url.pathname==='/api/family/create')makeFamily(principal.id,input.name);
    else if(url.pathname==='/api/family/profile')addOwnProfile(principal.id,input.name,input.birthDate);
    else if(url.pathname==='/api/family/invite'){
     if(input.enrollmentMethod==='access-key'&&!context.accessKeyEnabled){json(res,403,{error:'Access key registration unavailable'});return true;}
     inviteMember(principal.id,input.name,input.role,input.birthDate,input.enrollmentMethod);
    }
    else if(url.pathname==='/api/family/edit'){
     const method=input.enrollmentMethod;
     if(method==='access-key'&&!context.accessKeyEnabled){json(res,403,{error:'Access key registration unavailable'});return true;}
     if(method===undefined)editFamilyEntry(principal.id,input.id,input.name,input.birthDate);
     else{
      const target=pairingPrincipal(principal.id,input.id);
      if(!target.enrollmentMethod||target.id===principal.id)throw Error('Authentication method can only be changed before activation');
      if(method!==target.enrollmentMethod){
       const release=lockFamilyCompletion(target.id);
       try{
        if(credentials().find(target.id)||(await listPasskeyPrincipals()).includes(target.id))throw Error('Authentication method cannot change after credential registration');
        // A pending invite with a changed method must use a new QR approval.
        editFamilyEntry(principal.id,target.id,input.name,input.birthDate,method);
        invalidateFamilyDeviceLinks(target.id);
       }finally{release()}
      }else editFamilyEntry(principal.id,target.id,input.name,input.birthDate,method);
     }
    }
    else if(url.pathname==='/api/family/birth-date')setProfileBirthDate(principal.id,input.id,input.birthDate);
    else if(url.pathname==='/api/family/leave')departFamily(principal.id);
    else{json(res,404,{error:'Family endpoint not found'});return true;}
    json(res,200,familyView(principal.id));return true;
   }
   json(res,404,{error:'Family endpoint not found'});return true;
  }
 return false;
}
