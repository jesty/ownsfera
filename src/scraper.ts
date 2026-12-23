import type {APIRequestContext} from 'playwright';
import type {Item} from './model.js';

// Retired marketplace adapter. Preserve the interface for cached watches.
export function allowedBrowserURL(_value:string):boolean{return false}
export class RetiredMarketplaceBrowser {
 async fetch(_url:string,_seenIds:string[]=[]):Promise<{items:Item[];request:APIRequestContext}>{throw new Error('Marketplace collection is disabled')}
 async publicationTime(_request:APIRequestContext,_itemUrl:string):Promise<{publishedAt:string;publicationPrecision:'exact'|'approximate'}|null>{return null}
 async screenshotImage(_request:APIRequestContext,_itemId:string):Promise<Buffer|undefined>{return undefined}
 async release(_request:APIRequestContext):Promise<void>{}
 async close():Promise<void>{}
}
