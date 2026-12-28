/** Only native ownsfera profile URLs have the three known feed endpoints. */
export function nativeProfileUrl(value:string):string|null{
 try{
  const url=new URL(value);
  const match=/^\/social\/u\/([a-f0-9]{40})(?:\/(?:rss\.xml|atom\.xml|feed\.json|index\.html)?)?$/.exec(url.pathname);
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password||!match)return null;
  return new URL('/social/u/'+match[1]+'/',url.origin).href;
 }catch{return null}
}
export function profileFeedLinks(value:string){
 const profile=nativeProfileUrl(value);
 return profile?[{label:'RSS',href:new URL('rss.xml',profile).href},{label:'Atom',href:new URL('atom.xml',profile).href},{label:'JSON Feed',href:new URL('feed.json',profile).href}]:[];
}
