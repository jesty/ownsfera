import {assertPublicUrl} from './safe-http.js';
import {chromium, type Browser, type APIRequestContext} from 'playwright';
import type {Item} from './model.js';
import {itemIdFromUrl, catalogUrlForScan} from './urls.js';
import {publicationFromText} from './publication.js';
import {throttledStatus} from './modules/searches/marketplace-backoff.js';
import {marketplacePageContextOptions} from './modules/searches/browser-context-options.js';
import {marketplaceHttpError} from './modules/searches/marketplace-http-error.js';
import type {Page, BrowserContext} from 'playwright';

type ScrapedAnchor = {url:string; title:string; imageUrl?:string; price?:string};

// Gli script browser sono sorgente JavaScript puro, non funzioni trasformate da tsx.
// Anche i callback interni (map, find, Promise) restano privi di helper __name.
const SCROLL_CARDS_SCRIPT = String.raw`(async () => {
  const cards = Array.from(document.querySelectorAll('[data-testid^="product-item-id-"]'))
    .filter(el => /^product-item-id-\d+$/.test(el.getAttribute('data-testid') || ''))
    .slice(0, 100);
  for (let i = 0; i < cards.length; i += 10) {
    cards[i]?.scrollIntoView({block: 'center'});
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  window.scrollTo(0, 0);
})()`;

// Real Vinted catalog markup (Nov 2026): image and item link are SIBLINGS
// within [data-testid="product-item-id-<number>"]. Never search only inside <a>.
// Scripts stay raw strings to avoid tsx injecting __name into Playwright's VM.
const EXTRACT_CARDS_SCRIPT = String.raw`(() => {
  const cards = Array.from(document.querySelectorAll('[data-testid^="product-item-id-"]'))
    .filter(el => /^product-item-id-\d+$/.test(el.getAttribute('data-testid') || ''));
  const rows = [];
  const seen = new Set();
  for (const card of cards) {
    const id = (card.getAttribute('data-testid') || '').replace('product-item-id-', '');
    const link = Array.from(card.querySelectorAll('a[href*="/items/"]'))
      .find(a => /^\/items\/\d+/.test(new URL(a.href,document.baseURI).pathname));
    if (!link || seen.has(id)) continue;
    seen.add(id);
    const img = card.querySelector('[data-testid$="--image--img"]') || card.querySelector('img');
    const srcset = value => value?.split(',').map(s => s.trim().split(/\s+/)[0]).filter(Boolean).pop();
    const candidates = [img?.currentSrc, img?.getAttribute('src'), img?.getAttribute('data-src'),
      img?.getAttribute('data-original'), srcset(img?.getAttribute('srcset')),
      srcset(img?.getAttribute('data-srcset'))];
    let imageUrl;
    for (const value of candidates) {
      if (!value || value.startsWith('data:') || value.startsWith('blob:')) continue;
      try {
        const parsed = new URL(value,document.baseURI);
        if (parsed.protocol === 'https:' && /(^|\.)vinted\.(net|com)$/.test(parsed.hostname)) {
          imageUrl = parsed.href; break;
        }
      } catch {}
    }
    const title = card.querySelector('[data-testid$="--description-title"]')?.textContent?.trim()
      || img?.getAttribute('alt') || link.getAttribute('aria-label') || link.textContent?.trim() || '';
    const price = card.querySelector('[data-testid$="--price-text"]')?.textContent?.trim()
      || card.querySelector('[data-testid$="--total-price"]')?.textContent?.trim();
    rows.push({url: link.href, title: title.replace(/\s+/g,' ').slice(0,160), imageUrl, price});
  }
  return rows;
})()`;

const EMPTY_CATALOG_SCRIPT = String.raw`(() => {
 const title = document.title || '';
 const main = document.querySelector('main') || document.body;
 if (!main || !/^\/catalog\/?$/.test(location.pathname)) return false;
 const visible = el => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
 const text = (main.innerText || '').slice(0,60000);
 if (/captcha|verify (?:that )?you are human|access denied|request blocked|too many requests|just a moment|verifica di essere umano|accesso negato|richiesta bloccata|vérifiez que vous êtes humain/i.test(title+' '+text)) return false;
 const emptyMessage = /^(?:nessun (?:articolo|risultato)(?: trovato)?|non (?:abbiamo trovato|ci sono) (?:articoli|risultati)|non abbiamo trovato (?:nessun articolo|alcun articolo|nulla)|non è stato trovato alcun articolo|non ci sono articoli (?:che corrispondono|corrispondenti)|0 (?:articoli|risultati)|no (?:items|results)(?: found)?|we (?:couldn.t|could not|didn.t|did not) find any (?:items|results)|aucun (?:article|résultat)(?: trouvé)?|nous n.avons trouvé aucun (?:article|résultat)|keine (?:artikel|ergebnisse)(?: gefunden)?|no (?:hay|se encontraron) (?:artículos|resultados)|nenhum (?:artigo|resultado)(?: encontrado)?)(?:[.!…]|\s*$|\s+(?:per|che|corrispondenti|for|matching|pour|correspondant|para|que)\b)/i;
 const nodes = main.querySelectorAll('h1,h2,h3,p,[role="status"],[data-testid*="empty-state"],[data-testid*="no-results"],[data-testid*="no-items"],div');
 const alternate = /^(?:non (?:è stato possibile trovare|abbiamo trovato) (?:articoli|risultati|nessun risultato|alcun risultato)|non (?:abbiamo trovato|ci sono) (?:articoli|risultati) (?:per|che)|la tua ricerca non ha (?:prodotto|dato) (?:alcun|nessun) risultato|non ci sono (?:ancora )?articoli|nessun articolo corrisponde alla tua ricerca|spiacenti,? non abbiamo trovato (?:articoli|risultati|nulla)|nessun risultato per la tua ricerca)(?:[.!…]|\s*$|\s+(?:per|che|corrispondenti|alla|con)\b)/i;
 return Array.from(nodes).some(el => {
  if(!visible(el))return false;
  const message=(el.innerText||'').trim();
  if(message.length>400)return false;
  return message.split(/\n+/).some(line=>emptyMessage.test(line.trim())||alternate.test(line.trim()));
 });
})()`;

// Restrict browser requests to marketplace and CDN hosts. This is defense in
// depth, not a network namespace: an OS egress policy is still recommended.
export function allowedBrowserURL(value:string):boolean{
 try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&(!u.port||u.port==='443')&&/(^|\.)vinted\.(net|com|it|fr|co\.uk|de|es|nl|be|pt|pl|at|cz|lt|se|dk|fi|ro|hu|sk)$/.test(u.hostname)}catch{return false}
}
async function restrictContext(context:BrowserContext){
 const checked=new Map<string,Promise<void>>();
 await context.route('**/*',async route=>{
  const value=route.request().url();
  if(!allowedBrowserURL(value)){await route.abort('blockedbyclient');return}
  try{
   const origin=new URL(value).origin;
   if(!checked.has(origin))checked.set(origin,assertPublicUrl(origin));
   await checked.get(origin);
   await route.continue();
  }catch{await route.abort('blockedbyclient').catch(()=>{})}
 });
 await context.routeWebSocket('**/*',ws=>ws.close());
}
export class VintedBrowser {
 private browser?: Browser;
 async fetch(url: string, _seenIds: string[] = []): Promise<{items: Item[]; request: APIRequestContext}> {
  if(!this.browser?.isConnected()){
   const setting=process.env.CHROMIUM_SANDBOX??'true';
   if(setting!=='true'&&setting!=='false')throw Error('CHROMIUM_SANDBOX must be true or false');
   const sandbox=setting==='true';
   if(!sandbox)console.warn('SECURITY: Chromium sandbox explicitly disabled by CHROMIUM_SANDBOX=false; browser isolation is reduced');
   this.browser=await chromium.launch({headless:true,chromiumSandbox:sandbox,args:['--disable-quic','--disable-background-networking']});
   console.info('Chromium started with sandbox '+(sandbox?'enabled':'disabled (explicit compatibility mode)'));
  }
  const context = await this.browser.newContext(marketplacePageContextOptions());
  await restrictContext(context);
  const page = await context.newPage();
  try {
   const response = await page.goto(catalogUrlForScan(url),{waitUntil:'domcontentloaded',timeout:45_000});
   if(!response)throw Error('HTTP ? from Vinted');
   if(!response.ok())throw await marketplaceHttpError(response,page);
   await page.waitForFunction(`(() => Boolean(document.querySelector('[data-testid^="product-item-id-"] a[href*="/items/"]')) || ${EMPTY_CATALOG_SCRIPT})()`,undefined,{timeout:18_000}).catch(()=>{});
   // Le foto possono essere lazy-loaded e il tag img puo' avere un src placeholder.
   // Passiamo il sorgente come stringa: tsx/esbuild può introdurre helper Node
   // (__name) nelle callback annidate, non disponibili nella pagina Playwright.
   await page.evaluate(SCROLL_CARDS_SCRIPT);
   await page.waitForTimeout(350);
   const title = await page.title();
   const result: unknown = await page.evaluate(EXTRACT_CARDS_SCRIPT);
   if (!Array.isArray(result)) throw new Error('Invalid listing extraction result (expected an array)');
   const anchors = result as ScrapedAnchor[];
   const items: Item[] = [], ids = new Set<string>();
   for (const a of anchors) {
    const id = itemIdFromUrl(a.url);
    if (!id || ids.has(id)) continue;
    const linkUrl = new URL(a.url);
    if (linkUrl.hostname !== new URL(url).hostname) continue;
    ids.add(id);
    // Anche gli articoli gia' noti vanno riletti per ricostruire immagini mancanti.
    items.push({id,title:a.title || `Listing #${id}`,url:linkUrl.toString(),firstSeen:new Date().toISOString(),imageUrl:a.imageUrl,price:a.price});
   }
   if (items.length === 0 && (anchors.length > 0 || !await page.evaluate(EMPTY_CATALOG_SCRIPT))) {
    const diagnostic=await page.evaluate(`(() => ({path:location.pathname, cards:document.querySelectorAll('[data-testid^="product-item-id-"]').length, itemLinks:document.querySelectorAll('a[href*="/items/"]').length, emptyMarkers:document.querySelectorAll('[data-testid*="empty"],[data-testid*="no-results"],[data-testid*="no-items"]').length, textLength:(document.querySelector('main')?.innerText||document.body?.innerText||'').length, ready:document.readyState}))()`).catch(()=>null);
    console.warn('Vinted catalog diagnostics',JSON.stringify(diagnostic));
    throw new Error(`No readable listings (${title}). Vinted may be blocking access or may have changed its layout.`);
   }
   // Il download deve usare la sessione del browser, per mantenere cookie e user agent.
   // Creiamo una request separata: il context della pagina verra' chiuso in finally.
   const request = await this.browser.newContext({locale:'it-IT', serviceWorkers:'block',acceptDownloads:false, userAgent:await page.evaluate('navigator.userAgent')});
   const requestContext = request.request;
   // Il chiamante deve chiudere il contesto dopo il download.
   this.pendingContexts.set(requestContext, {requestContext: request, pageContext: context, page});
   return {items: items.slice(0,96), request:requestContext};
  } catch (error) { await context.close(); throw error; }
 }
 private pendingContexts = new Map<APIRequestContext, {requestContext:BrowserContext;pageContext:BrowserContext;page:Page}>();

 // Vinted's catalog does not reliably include upload dates. Fetch bounded item
 // details sequentially; do not treat scan time or item ID as a publication date.
 async publicationTime(request:APIRequestContext,itemUrl:string):Promise<{publishedAt:string;publicationPrecision:'exact'|'approximate'}|null>{
  const entry=this.pendingContexts.get(request);if(!entry)return null;
  let page:Page|undefined;
  try {
   const url=new URL(itemUrl);
   if(!/^(?:www\.)?vinted\.(it|fr|com|co\.uk|de|es|nl|be|pt|pl|at|cz|lt|se|dk|fi|ro|hu|sk)$/.test(url.hostname)||!/^\/items\/\d+/.test(url.pathname))return null;
   page=await entry.pageContext.newPage();
   const response=await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:15000});
   if(response&&(response.status()===403||response.status()===429))throw await marketplaceHttpError(response,page);
   if(!response?.ok())return null;
   const data=await page.evaluate(`(() => {
    let exact = null;
    // Use explicitly publication-labeled machine-readable fields only.
    for(const node of document.querySelectorAll('script[type="application/ld+json"]')){
     try{
      const data=JSON.parse(node.textContent||'null');
      const nodes=Array.isArray(data)?data:[data];
      for(const row of nodes){if(row && typeof row.datePublished==='string'){exact=row.datePublished;break}}
     }catch{}
     if(exact)break;
    }
    const meta=document.querySelector('meta[property="article:published_time"]');
    if(!exact && meta)exact=meta.getAttribute('content');
    const text=(document.body?.innerText||'').slice(0,50000);
    const lines=text.split(/\\n+/).map(s=>s.trim()).filter(Boolean);
    const targets=lines.filter(line=>/uploaded|published|listed|posted|caricat|pubblicat|inserit|mis en ligne|ajout|publication|il y a /i.test(line));
    return {exact, text:targets.slice(0,25).join(' | ')};
   })()`) as {exact:string|null;text:string};
   if(data.exact){const parsed=Date.parse(data.exact);if(Number.isFinite(parsed)&&parsed<=Date.now()+60_000&&parsed>=Date.UTC(2010,0,1))return {publishedAt:new Date(parsed).toISOString(),publicationPrecision:'exact'};}
   const estimated=publicationFromText(data.text);
   return estimated?{publishedAt:estimated,publicationPrecision:'approximate'}:null;
  }catch(error){if(throttledStatus(error))throw error;return null}finally{await page?.close().catch(()=>{})}
 }

 /** Image CDN requests sometimes return 403. Capture the actual loaded image as PNG from the browser. */
 async screenshotImage(request:APIRequestContext, itemId:string):Promise<Buffer|undefined> {
  const entry=this.pendingContexts.get(request);
  if(!entry|| !/^\d+$/.test(itemId))return;
  const image=entry.page.locator(`[data-testid="product-item-id-${itemId}"] img`).first();
  try {
   if (!await image.count()) return undefined;
   await image.scrollIntoViewIfNeeded({timeout:4000});
   await image.evaluate(`async el => {
      if (!(el instanceof HTMLImageElement)) return;
      if (el.complete && el.naturalWidth > 80) return;
      await Promise.race([
        new Promise(resolve => { el.addEventListener('load', resolve, {once:true}); el.addEventListener('error', resolve, {once:true}); }),
        new Promise(resolve => setTimeout(resolve, 3500))
      ]);
   }`);
   if (await image.evaluate('el => el instanceof HTMLImageElement && el.naturalWidth > 80')) {
    return await image.screenshot({type:'png',timeout:5000,animations:'disabled'});
   }
  }catch{}
  return undefined;
 }
 async release(request: APIRequestContext) {
  const entry=this.pendingContexts.get(request);if(!entry)return;
  this.pendingContexts.delete(request);
  await Promise.all([entry.requestContext.close().catch(()=>{}), entry.pageContext.close().catch(()=>{})]);
 }
 async close() {
  await Promise.all([...this.pendingContexts.keys()].map(req=>this.release(req)));
  await this.browser?.close(); this.browser=undefined;
 }
}
