import {readFile,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const web=new URL('../web/',import.meta.url);
const files=[
  "i18n/01-prologue.jsfrag",
  "i18n/02-base-catalogue.jsfrag",
  "i18n/03-language-metadata.jsfrag",
  "i18n/04-feed-help.jsfrag",
  "i18n/05-landing-and-tutorials.jsfrag",
  "i18n/06-algorithm-sharing-family.jsfrag",
  "i18n/07-publications.jsfrag",
  "i18n/08-deployment.jsfrag",
  "i18n/09-stories-account.jsfrag",
  "i18n/10-community-sharing.jsfrag",
  "i18n/11-messaging-notifications.jsfrag",
  "i18n/12-demo-sources-federation.jsfrag",
  "i18n/13-extended-help.jsfrag",
  "i18n/14-landing-copy.jsfrag",
  "i18n/15-translation-runtime.jsfrag",
  "i18n/16-dom-runtime.jsfrag"
];
export async function assembleI18n(){return (await Promise.all(files.map(file=>readFile(new URL(file,web),'utf8')))).join('')}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)await writeFile(new URL('i18n.js',web),await assembleI18n());
