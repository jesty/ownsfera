import type {RestrictedAudience} from '../../shared/flat-icons.js';
import type {Visibility} from '../circles/repository.js';
import type {FeedAlgorithm} from '../../shared/feed-algorithm.js';
import type {StoryDesign} from '../../shared/publication-design.js';
import type {CommentPolicy} from '../../shared/comment-policy.js';

export type Source={ownsfera?:boolean;customName?:boolean;slug:string;name:string;url:string;bio:string;handle:string;type:'rss'|'user'|'bluesky'};
export type AdProvider={id:string;name:string}&({type:'adsense';publisherId:string;slotId:string}|{type:'affiliate';url:string;bannerText:string});
export type AgeRating=13|16|18;
export type Post={archivedAt?:string;expiresAt?:string;maskedVariant?:{circleId:string;image:string};maskedImages?:import('../../shared/publication-design.js').MaskedImage[];visibility?:Visibility;ageRating?:AgeRating;aiGenerated?:boolean;adProviderId?:string;adv?:boolean;commentPolicy?:CommentPolicy;images?:string[];storyDesign?:StoryDesign;id:string;type:'post'|'story';title:string;text:string;image:string|null;link:string|null;mediaKind?:'image'|'video'|'file';createdAt:string;updatedAt:string;editedAt?:string};
export type Profile={nick:string;bio:string;link:string;displayName:string;avatar?:string};
export type SocialUser={profileAdProviderId?:string;adProviders?:AdProvider[];commentPolicy?:CommentPolicy;version:1;profile:Profile;posts:Post[];sources:Source[];seen:string[];read:string[];algorithm:FeedAlgorithm};
export type Item={restrictedAudience?:RestrictedAudience;expiresAt?:string;maskedStory?:boolean;maskedMedia?:boolean;restricted?:boolean;privateDetailUrl?:string;reactionsUrl?:string;embedUrl?:string;ageRating?:AgeRating;aiGenerated?:boolean;adProvider?:AdProvider;adv?:boolean;commentPolicy?:CommentPolicy;commentsUrl?:string;commentCount?:number;commentFeed?:string;images?:string[];storyDesign?:StoryDesign;id:string;title:string;description:string;image:string|null;link:string;externalUrl?:string;publishedAt:string;editedAt?:string;author?:string;type?:'post'|'story';mediaKind?:'image'|'video'|'file'};
export type Feed={ownsfera?:boolean;authorProfile?:{nick:string;displayName:string;link:string;avatar?:string;followers:number;following:number};slug:string;name:string;handle:string;bio:string;url:string;type:'rss'|'user'|'bluesky';items:Item[];avatar?:string;error?:string};
