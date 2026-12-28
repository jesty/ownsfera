import type {Post} from '../feed/types.js';
import type {MaskedImage} from '../../shared/publication-design.js';

export function maskedImages(post:Pick<Post,'maskedVariant'|'maskedImages'>):MaskedImage[]{
 return post.maskedImages??(post.maskedVariant?[{index:0,...post.maskedVariant}]:[]);
}
export function hasMaskedMedia(post:Pick<Post,'maskedVariant'|'maskedImages'>){return maskedImages(post).length>0}
/** Only the explicitly authorized image slots are replaced. No private metadata is serialized into an Item. */
export function maskedProjection(post:Post,allowed?:ReadonlySet<string>):Post|undefined{
 const variants=maskedImages(post).filter(v=>!allowed||allowed.has(v.circleId));
 if(!variants.length)return undefined;
 const images=post.images?[...post.images]:post.image?[post.image]:[];
 for(const variant of variants)images[variant.index]=variant.image;
 return {...post,image:images[0]??null,images:post.images?images:undefined,visibility:{kind:'circles',circleIds:[...new Set(variants.map(v=>v.circleId))]}};
}
