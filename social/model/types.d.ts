import type {RestrictedAudience} from '../../src/shared/flat-icons';
import type {Circle,Visibility} from '../../src/shared/circles';
import type {CommentPolicy} from '../../src/shared/comment-policy';
import type {StoryDesign} from '../../src/shared/publication-design';
import type {FeedAlgorithm} from '../../src/shared/feed-algorithm';
export type AdProvider={id:string;name:string}&({type:'adsense';publisherId:string;slotId:string}|{type:'affiliate';url:string;bannerText:string});
export type AgeRating=13|16|18;
export type Entry={restrictedAudience?:RestrictedAudience;expiresAt?:string;maskedStory?:boolean;maskedMedia?:boolean;restricted?:boolean;privateDetailUrl?:string;reactionsUrl?:string;embedUrl?:string;ageRating?:AgeRating;aiGenerated?:boolean;adProvider?:AdProvider;adv?:boolean;commentsUrl?:string;commentCount?:number;commentFeed?:string;commentPolicy?:CommentPolicy;images?:string[];storyDesign?:StoryDesign;slides?:Entry[];id:string;title:string;description:string;image:string|null;link:string;externalUrl?:string;publishedAt:string;editedAt?:string;author?:string;type?:'post'|'story';mediaKind?:'image'|'video'|'file'};
export type Feed={ownsfera?:boolean;authorProfile?:{nick:string;displayName:string;link:string;avatar?:string;followers:number;following:number};watchId?:string;checkedAt?:string;expires?:number;slug:string;name:string;handle:string;bio:string;url:string;type:'rss'|'user'|'bluesky'|'auction';items:Entry[];avatar?:string;error?:string};
export type Post={archivedAt?:string;expiresAt?:string;maskedVariant?:{circleId:string;image:string};maskedImages?:import('../../src/shared/publication-design').MaskedImage[];visibility?:Visibility;ageRating?:AgeRating;aiGenerated?:boolean;adProviderId?:string;adv?:boolean;commentPolicy?:CommentPolicy;images?:string[];storyDesign?:StoryDesign;id:string;type:'post'|'story';title:string;text:string;image:string|null;link:string|null;mediaKind?:'image'|'video'|'file';createdAt:string;editedAt?:string};
export type Profile={nick:string;bio:string;link:string;displayName:string;avatar?:string};
export type Source={ownsfera?:boolean;slug:string;name:string;url:string;bio:string;handle:string;type:'rss'|'user'|'bluesky'};
export type FollowedWatch={id:string;name:string;url:string;lastChecked?:string;initialized?:boolean;retryAt?:number;estimatedNextFetchMinutes:number|null;error?:string};

export type AdSenseSettings={enabled:boolean;hostPublisherId:string;privacyUrl:string;googleCmpPublished:boolean;platformApproved:boolean};
export type TimelinePage={cursor:string|null;token:string;total:number};
export type SocialState={circles?:Circle[];updateKeys?:{key:string;at:string}[];notificationUnread?:number;timelinePage?:TimelinePage;canManageAds?:boolean;profileAdProviderId?:string|null;adProviders?:AdProvider[];adsEnabled?:boolean;stats?:Stats;commentPolicy?:CommentPolicy;profile:Profile;posts:Post[];sources:Source[];seen:string[];read?:string[];algorithm?:FeedAlgorithm;publicUrl:string;feeds:Feed[];timeline:{feedSlug:string;item:Entry}[]};
export type Stats={followers:number;following:number;reads24h:number};
export type SocialPerson={id:string;name:string;avatar?:string;url:string;isFollowing:boolean};
