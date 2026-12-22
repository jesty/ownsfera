import type {BrowserContextOptions} from 'playwright';

/** Catalog and detail pages use Chromium's own default browser identity.
 * Keep context preferences separate from the transport and security guards. */
export function marketplacePageContextOptions():BrowserContextOptions {
 return {
  locale:'it-IT',
  viewport:{width:1365,height:900},
  serviceWorkers:'block',
  acceptDownloads:false
 };
}
