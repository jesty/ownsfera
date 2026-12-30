import type {Post} from '../feed/types.js';
import {clean,validMedia} from '../feed/parser.js';
import {validateStoryDesign} from '../../shared/publication-design.js';
import {sameVisibility} from '../../shared/circles.js';
import {isPublic,validateVisibility} from '../circles/repository.js';
import {rehomePublicationMedia} from '../../social-media.js';
import {hasMaskedMedia} from './masked-variants.js';

/** Only authored fields are editable. Ownership is enforced by the caller's account-scoped mutation. */
export function applyPublicationEdit(current:Post,input:unknown,now=new Date().toISOString()):Post{
 if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Invalid publication edit');
 const patch=input as Record<string,unknown>;
 if(patch.title!==undefined&&typeof patch.title!=='string'||patch.text!==undefined&&typeof patch.text!=='string'||patch.link!==undefined&&patch.link!==null&&typeof patch.link!=='string')throw Error('Invalid publication edit');
 const title=patch.title===undefined?current.title:clean(patch.title,200);
 const text=patch.text===undefined?current.text:clean(patch.text,5000);
 const link=patch.link===undefined?current.link:patch.link===null||patch.link===''?null:validMedia(patch.link);
 if(patch.link!==undefined&&patch.link!==null&&patch.link!==''&&!link)throw Error('Invalid publication link');
 let storyDesign=current.storyDesign;
 if(patch.storyDesign!==undefined){
  if(current.type!=='story')throw Error('Only stories support a story design');
  storyDesign=validateStoryDesign(patch.storyDesign);
  // A published face mask is rasterized. Never accept new mask geometry or
  // a replacement unmasked source via the text/design edit endpoint.
  if(storyDesign.faceMask)throw Error('Published face masks cannot be changed');
 }
 if(!title&&!text&&!current.image&&!link&&!storyDesign?.layers.length)throw Error('Post cannot be empty');
 if(title===current.title&&text===current.text&&link===current.link&&JSON.stringify(storyDesign)===JSON.stringify(current.storyDesign))return current;
 Object.assign(current,{title,text,link,storyDesign,updatedAt:now,editedAt:now});
 return current;
}

/** Called inside the authenticated owner's serialized mutation, with the feature enabled. */
export async function applyPublicationVisibility(owner:string,post:Post,input:unknown):Promise<Post>{
 if(hasMaskedMedia(post))throw Error(post.type==='story'?'Masked stories must remain public':'Masked publications must remain public');
 const visibility=validateVisibility(owner,input);
 if(sameVisibility(post.visibility,visibility))return post;
 const restricted=visibility.kind!=='public';
 if(isPublic(post)===restricted)Object.assign(post,await rehomePublicationMedia(owner,post,restricted));
 // Revalidate after asynchronous media preparation, before committing.
 validateVisibility(owner,visibility);
 post.visibility=restricted?visibility:undefined;
 if(restricted)post.adProviderId=undefined;
 post.updatedAt=post.editedAt=new Date().toISOString();
 return post;
}
