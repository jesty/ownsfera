/** Treat explicit marketplace protection responses as a refusal, never as a successful catalog.
 * This module makes no requests, performs no challenge solving and holds no browser session. */
export type MarketplaceAccessReason='available'|'verification_required'|'access_denied'|'rate_limited'|'http_error';
export type MarketplaceAccessDecision={reason:MarketplaceAccessReason;cooldownStatus?:403|429};

export function classifyMarketplaceAccess(status:number,challengeHeader:boolean):MarketplaceAccessDecision{
 if(challengeHeader)return {reason:'verification_required',cooldownStatus:status===429?429:403};
 if(status===403)return {reason:'access_denied',cooldownStatus:403};
 if(status===429)return {reason:'rate_limited',cooldownStatus:429};
 return {reason:status>=200&&status<300?'available':'http_error'};
}
