import {MAX_LATEST, MAX_SEEN, type Item, type Watch} from './model.js';
import {compareByPublication} from '../../modules/publications/publication.js';
export function mergeSearchItems(watch:Watch,items:Item[],checkedAt:string):Item[]{
 const previous = new Map(watch.latest.map(item => [item.id, item]));
 // Keep firstSeen only for notification history; feed order follows publication metadata.
 const combined = [...items.map(item => {
  const old=previous.get(item.id);
  return {...old,...item, imageUrl:item.imageUrl||old?.imageUrl, imagePath:item.imagePath||old?.imagePath,price:item.price||old?.price, firstSeen:old?.firstSeen||item.firstSeen, scanId:old?.scanId||(old?undefined:checkedAt), publishedAt:item.publishedAt||old?.publishedAt,publicationPrecision:item.publicationPrecision||old?.publicationPrecision,publicationCheckedAt:item.publicationCheckedAt||old?.publicationCheckedAt};
 }), ...watch.latest];
 const ids = new Set<string>();
 return combined.filter(item => {if (ids.has(item.id)) return false; ids.add(item.id); return true;});
}
export function integrate(watch: Watch, items: Item[], checkedAt: string): {watch: Watch; newItems: Item[]} {
 const seen=new Set(watch.seenIds);
 const newItems=items.filter(item=>!seen.has(item.id));
 const deduped=mergeSearchItems(watch,items,checkedAt);
 return {
  watch: {...watch, seenIds: [...new Set([...items.map(i => i.id), ...watch.seenIds])].slice(0, MAX_SEEN),
   latest: deduped.sort(compareByPublication).slice(0, MAX_LATEST), initialized: true, lastChecked: checkedAt, error: undefined},
  newItems: watch.initialized ? newItems : []
 };
}
