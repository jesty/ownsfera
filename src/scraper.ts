// Retired marketplace adapter. Preserve the interface for cached watches.
export function allowedBrowserURL(_value:string):boolean{return false}
export class RetiredMarketplaceBrowser {
 async fetch(_url:string,_seenIds:string[]=[]):Promise<never>{throw new Error('Marketplace collection is disabled')}
 async publicationTime(_request:unknown,_itemUrl:string):Promise<{publishedAt:string;publicationPrecision:'exact'|'approximate'}|null>{return null}
 async screenshotImage(_request:unknown,_itemId:string):Promise<Buffer|undefined>{return undefined}
 async release(_request:unknown):Promise<void>{}
 async close():Promise<void>{}
}
