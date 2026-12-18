import {DEMO,demoActive,requireDemoActive} from './demo.js';
import {validateBlacklist,blockedUrl} from './url-blacklist.js';
import {ageAt,validateBirthDate} from './age-rating.js';
import {randomBytes,randomUUID} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync,renameSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {ROOT} from './multi-store.js';
import {emptyFamilyState,bootstrap,authorizePrincipal,createFamily,addMember,leaveFamily,createProfile,canAccessProfile,type FamilyState} from './family-model.js';
const file=join(ROOT,'shared','families.json');
export type EnrollmentMethod='passkey'|'access-key';
type Registry=FamilyState & {enrollmentMethods?:Record<string,EnrollmentMethod>;names:Record<string,string>;pending:string[];birthDates?:Record<string,string>;blacklists?:Record<string,string[]>};
let current:Registry|undefined;
const id=()=> 'u_'+randomBytes(20).toString('hex');
const name=(value:unknown)=>{if(typeof value!=='string'||!value.trim()||value.trim().length>80)throw Error('Invalid name');return value.trim()};
function load():Registry{
 // The messaging worker is read-only and must observe registry changes made by web.
 if(current&&process.env.SERVICE_ROLE!=='messaging')return current;
 try{const x=JSON.parse(readFileSync(file,'utf8'));if(x.version!==1||!Array.isArray(x.principals)||!Array.isArray(x.profiles)||!Array.isArray(x.families)||!Array.isArray(x.pending)||!x.names)throw Error('Invalid family registry');current=x}
 catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;current={...emptyFamilyState(),names:{},pending:[]}}
 return current!;
}
function save(next:Registry){mkdirSync(dirname(file),{recursive:true,mode:0o700});const tmp=file+'.'+randomUUID()+'.tmp';writeFileSync(tmp,JSON.stringify(next),{mode:0o600,flag:'wx'});renameSync(tmp,file);current=next;return next}
export function initializeFamilies(existing:string[]){
 const state=load();const principals=[...new Set([...state.principals,...existing.filter(x=>/^u_[a-f0-9]{40}$/.test(x)&&!state.profiles.some(p=>p.id===x))])];
 const next={...state,principals};
 // The persisted account inventory, never login order, determines sole ownership.
 if(!state.instanceAdmin&&principals.length===1&&!state.pending.includes(principals[0]))save({...next,...bootstrap(next,principals[0])});
 else if(principals.length!==state.principals.length)save(next);
}
export function federationProfileIds(){const s=load();return [...new Set([...s.principals.filter(id=>!s.pending.includes(id)),...s.profiles.map(p=>p.id)])]}
export function isPrimaryAccount(principal:string){return !load().profiles.some(p=>p.id===principal)}
export function signupAllowed(){if(DEMO)return true;const s=load();return !s.instanceAdmin&&!s.principals.length}
export function claimFirstAccount(principal:string){if(DEMO)return;const s=load();if(!signupAllowed())throw Error('Registration requires administrator approval');save({...s,...bootstrap(s,principal)})}
export function profileAllowed(principal:string,profile:string,scope?:string[]){if(DEMO)return principal===profile&&demoActive(principal);return canAccessProfile(load(),principal,profile)&&(!scope||scope.includes(profile))}
export function allowedProfileScope(principal:string,value:unknown):string[]|undefined{if(value===undefined)return undefined;if(!Array.isArray(value)||!value.length||value.length>100||value.some(x=>typeof x!=='string'||!profileAllowed(principal,x)))throw Error('Invalid profile scope');return [...new Set(value as string[])].sort()}
export function defaultProfile(principal:string,scope?:string[]){const chosen=scope?scope.find(p=>profileAllowed(principal,p,scope)):principal;if(!chosen)throw Error('No authorized profile');return chosen}
export function profileName(principal:string,profile:string,fallback:string){return load().profiles.find(p=>p.id===profile&&p.principalId===principal)?.name||fallback}
export function familyView(principal:string,scope?:string[]){
 const s=load(),family=s.families.find(f=>f.members.some(m=>m.principalId===principal));
 const view={instanceAdmin:s.instanceAdmin===principal,profiles:[{id:principal,name:s.names[principal]||'Primary profile',birthDate:s.birthDates?.[principal]},...s.profiles.filter(p=>p.principalId===principal).map(p=>({id:p.id,name:p.name,birthDate:s.birthDates?.[p.id]}))],family:family?{id:family.id,name:family.name,role:family.members.find(m=>m.principalId===principal)!.role,members:family.members.map(m=>({id:m.principalId,name:s.names[m.principalId]||'Family member',role:m.role,pending:s.pending.includes(m.principalId),enrollmentMethod:s.pending.includes(m.principalId)?(s.enrollmentMethods?.[m.principalId]??'passkey'):undefined,birthDate:principal===s.instanceAdmin?s.birthDates?.[m.principalId]:undefined}))}:null};
 return scope?{...view,restricted:true,instanceAdmin:false,family:null,profiles:view.profiles.filter(p=>scope.includes(p.id))}:{...view,restricted:false};
}
export function addOwnProfile(principal:string,value:unknown,birthDate:unknown){const s=load(),profile=id(),dob=validateBirthDate(birthDate);if(profileAge(principal)<18)throw Error('Adult account required to create profiles');save({...s,...createProfile(s,principal,profile,name(value)),birthDates:{...s.birthDates,[profile]:dob}});return profile}
export function makeFamily(principal:string,value:unknown){const s=load();save({...s,...createFamily(s,principal,randomUUID(),name(value))})}
export function departFamily(principal:string){const s=load(),family=s.families.find(f=>f.members.some(m=>m.principalId===principal));if(!family)throw Error('Family not found');save({...s,...leaveFamily(s,principal,family.id)})}
export function inviteMember(actor:string,value:unknown,role:unknown,birthDate:unknown,method:unknown='passkey'){
 if(method!=='passkey'&&method!=='access-key')throw Error('Invalid authentication method');
 const dob=validateBirthDate(birthDate);role=ageAt(dob)<18?'minor':'adult';
 const s=load(),family=s.families.find(f=>f.members.some(m=>m.principalId===actor&&m.role==='admin'));
 if(!family||actor!==s.instanceAdmin)throw Error('Instance and family administrator required');
 if(role!=='adult'&&role!=='minor')throw Error('Invalid member role');
 const principal=id(),display=name(value),authorized=authorizePrincipal(s,actor,principal),next=addMember(authorized,actor,family.id,principal,role);
 save({...s,...next,names:{...s.names,[principal]:display},pending:[...s.pending,principal],enrollmentMethods:{...s.enrollmentMethods,[principal]:method},birthDates:{...s.birthDates,[principal]:dob}});return principal;
}
export function pairingPrincipal(actor:string,target:unknown):{id:string;name:string;enrollmentMethod?:EnrollmentMethod}{
 const s=load();if(target===undefined||target===actor)return {id:actor,name:s.names[actor]||'SecondWatch user'};
 if(typeof target!=='string'||actor!==s.instanceAdmin||!s.pending.includes(target)||!s.families.some(f=>f.members.some(m=>m.principalId===actor&&m.role==='admin')&&f.members.some(m=>m.principalId===target)))throw Error('Account pairing not authorized');
 return {id:target,name:s.names[target]||'Family member',enrollmentMethod:s.enrollmentMethods?.[target]??'passkey'};
}
export function finishFamilyPairing(principal:string){const s=load();if(s.pending.includes(principal)){const enrollmentMethods={...s.enrollmentMethods};delete enrollmentMethods[principal];save({...s,enrollmentMethods,pending:s.pending.filter(x=>x!==principal)})}}
export function isAuthorizedPrincipal(principal:string){const s=load();return s.principals.includes(principal)&&!s.pending.includes(principal)}
export function isPendingPrincipal(principal:string){return load().pending.includes(principal)}

export function profileAge(id:string){const s=load(),dob=s.birthDates?.[id];if(dob){try{return ageAt(validateBirthDate(dob))}catch{return 0}}return s.profiles.some(p=>p.id===id)||s.families.some(f=>f.members.some(m=>m.principalId===id&&m.role==='minor'))?0:18}
function editableEntry(s:Registry,actor:string,target:unknown,error='Profile change not authorized'){
 if(typeof target!=='string'||profileAge(actor)<18)throw Error(error);
 const own=s.profiles.some(p=>p.id===target&&p.principalId===actor);
 const member=actor===s.instanceAdmin&&s.families.some(f=>f.members.some(m=>m.principalId===actor&&m.role==='admin')&&f.members.some(m=>m.principalId===target&&m.role!=='admin'));
 if(!own&&!member)throw Error(error);
 return {id:target,own,member};
}
function changedBirthDate(s:Registry,target:string,dob:string){
 const families=s.families.map(f=>({...f,members:f.members.map(m=>m.principalId===target&&m.role!=='admin'?{...m,role:(ageAt(dob)<18?'minor':'adult') as 'minor'|'adult'}:m)}));
 return {families,birthDates:{...s.birthDates,[target]:dob}};
}
export function setProfileBirthDate(actor:string,target:unknown,value:unknown){
 const s=load(),entry=editableEntry(s,actor,target,'Birth date change not authorized'),dob=validateBirthDate(value);
 save({...s,...changedBirthDate(s,entry.id,dob)});
}
/** Only the invited member's pending enrollment method is editable. Account
 * credentials and stable IDs are never modified by this metadata operation. */
export function editFamilyEntry(actor:string,target:unknown,value:unknown,birthDate:unknown,method?:unknown){
 const s=load(),entry=editableEntry(s,actor,target),display=name(value),dob=validateBirthDate(birthDate);
 let enrollmentMethods=s.enrollmentMethods;
 if(method!==undefined){
  if(method!=='passkey'&&method!=='access-key')throw Error('Invalid authentication method');
  if(!entry.member||!s.pending.includes(entry.id))throw Error('Authentication method can only be changed before activation');
  enrollmentMethods={...s.enrollmentMethods,[entry.id]:method};
 }
 save({...s,...changedBirthDate(s,entry.id,dob),enrollmentMethods,
  profiles:entry.own?s.profiles.map(p=>p.id===entry.id?{...p,name:display}:p):s.profiles,
  names:entry.member?{...s.names,[entry.id]:display}:s.names});
}


export function blacklistFor(id:string){return load().blacklists?.[id]||[]}
export function urlBlocked(id:string,...urls:unknown[]){return blockedUrl(blacklistFor(id),...urls)}
export function managedMinors(actor:string){const s=load();if(actor!==s.instanceAdmin||profileAge(actor)<18)return [];const family=s.families.find(f=>f.members.some(m=>m.principalId===actor&&m.role==='admin'));const members=family?.members.filter(m=>m.principalId!==actor&&profileAge(m.principalId)<18)||[];return members.map(m=>({id:m.principalId,name:s.names[m.principalId]||'Family member'}))}
export function canManageBlacklist(actor:string,target:string){const s=load();return profileAge(target)>=18&&profileAllowed(actor,target)||actor===s.instanceAdmin&&profileAge(actor)>=18&&s.profiles.some(p=>p.principalId===actor&&p.id===target)||managedMinors(actor).some(p=>p.id===target)}
export function setBlacklist(actor:string,target:string,value:unknown){requireDemoActive(target);if(!canManageBlacklist(actor,target))throw Error('Blacklist management not authorized');const s=load(),rules=validateBlacklist(value);save({...s,blacklists:{...s.blacklists,[target]:rules}});return rules}

export function purgeDemoBlacklist(id:string){const s=load();if(s.blacklists&&Object.hasOwn(s.blacklists,id)){const blacklists={...s.blacklists};delete blacklists[id];save({...s,blacklists})}}

// Family membership is derived only from the authoritative local registry. Owned
// profiles inherit their principal's family; a standalone household is its own family.
export function sameMessagingFamily(a:string,b:string){const s=load();const principal=(id:string)=>s.profiles.find(p=>p.id===id)?.principalId||id;const x=principal(a),y=principal(b);if(!s.principals.includes(x)||!s.principals.includes(y)||s.pending.includes(x)||s.pending.includes(y))return false;if(x===y)return true;return s.families.some(f=>f.members.some(m=>m.principalId===x)&&f.members.some(m=>m.principalId===y))}
