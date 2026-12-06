export const imageQualityFields=[
 ['listingWidth','Listing image width (px)',360,1080],
 ['listingHeight','Listing image height (px)',480,1440],
 ['listingQuality','Listing WebP quality',50,85],
 ['publicationSize','Publication maximum dimension (px)',640,2048],
 ['publicationQuality','Publication WebP quality',50,88],
 ['clientQuality','Photo JPEG quality',60,92]
] as const;
export type ImageQuality=Record<typeof imageQualityFields[number][0],number>;
export const defaultImageQuality:ImageQuality={listingWidth:1080,listingHeight:1440,listingQuality:85,publicationSize:2048,publicationQuality:88,clientQuality:92};
export function validateImageQuality(value:unknown):ImageQuality{
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid image quality settings');
 const result={...defaultImageQuality},input=value as Partial<ImageQuality>;
 for(const [key,,min,max] of imageQualityFields){const n=input[key];if(typeof n!=='number'||!Number.isInteger(n)||n<min||n>max)throw Error('Invalid image quality settings');result[key]=n}
 return result;
}
