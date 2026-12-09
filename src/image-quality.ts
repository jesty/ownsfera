import {getRecord,putRecord,storageReady} from './sqlite-store.js';
import {defaultImageQuality,validateImageQuality,type ImageQuality} from './shared/image-quality.js';
export function imageQuality():ImageQuality{return storageReady()?getRecord<ImageQuality>('instance','image-quality')??{...defaultImageQuality}:{...defaultImageQuality}}
export function saveImageQuality(value:unknown):ImageQuality{const settings=validateImageQuality(value);putRecord('instance','image-quality',settings);return settings}
