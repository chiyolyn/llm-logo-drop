import type { ColliderAsset, LoadedAssets } from './types';
import { t } from './i18n';

/** Loads every collider, and the logo images for `imageIds` (all of them when omitted). */
export async function loadAssets(imageIds?: string[]): Promise<LoadedAssets> {
  const response = await fetch('colliders.json');
  if (!response.ok) throw new Error(t('colliderLoadError', { status: response.status }));
  const payload = await response.json() as { assets: ColliderAsset[] };
  const colliders = new Map(payload.assets.map(asset => [asset.id, asset]));
  const images = new Map<string, HTMLImageElement>();
  const wanted = imageIds ? payload.assets.filter(asset => imageIds.includes(asset.id)) : payload.assets;
  await Promise.all(wanted.map(asset => new Promise<void>((resolve, reject) => {
    const image = new Image();
    const timeout = window.setTimeout(() => reject(new Error(t('logoLoadTimeout', { name: asset.name }))), 15000);
    image.addEventListener('load', () => {
      window.clearTimeout(timeout);
      images.set(asset.id, image);
      resolve();
    }, { once: true });
    image.addEventListener('error', () => {
      window.clearTimeout(timeout);
      reject(new Error(t('logoLoadFailed', { name: asset.name })));
    }, { once: true });
    image.src = asset.visual;
  })));
  return { colliders, images };
}
