import {dueStoryOwners} from './story-archive.js';
import {mutate} from '../profiles/mutations.js';
import {storageReady} from '../../sqlite-store.js';
let running=false;
/** Single indexed background job; no feed generation on reads. */
export async function expireStories(){
 if(running||!storageReady())return;
 running=true;
 try{
  for(const owner of dueStoryOwners()){
   try{await mutate(owner,{id:owner,name:'ownsfera user',provider:'local'},()=>{})}
   catch(error){console.error('Story archive regeneration failed',owner,error)}
  }
 }finally{running=false}
}
