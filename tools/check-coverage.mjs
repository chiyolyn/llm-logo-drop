// Check collider coverage vs visual alpha mask for given asset ids.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const colliders = JSON.parse(await readFile(path.join(ROOT, 'public/colliders.json'), 'utf8'));

const ids = process.argv.slice(2);
const assets = colliders.assets.filter(a => ids.length ? ids.includes(a.id) : true);

function pointInPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function polysOverlap(a, b) {
  // sample points of a inside b + b inside a (vertex test)
  const test = (poly, other) => poly.filter(([x, y]) => pointInPoly(x, y, other)).length;
  return test(a, b) + test(b, a);
}

function polyArea(p) {
  let area = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length];
    area += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(area / 2);
}

for (const asset of assets) {
  const { data, info } = await sharp(path.join(ROOT, 'public', `logos/${asset.id}.png`))
    .ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height;
  // unit -> pixel transform
  const sx = W / asset.image.width;
  const sy = H / asset.image.height;
  const parts = asset.parts.map(part => part.map(([px, py]) => [(px - asset.image.x) * sx, (py - asset.image.y) * sy]));

  // self-overlap between parts (in unit space)
  let selfOverlap = 0;
  for (let i = 0; i < asset.parts.length; i++)
    for (let j = i + 1; j < asset.parts.length; j++)
      selfOverlap += polysOverlap(asset.parts[i], asset.parts[j]);

  // coverage
  let opaque = 0, uncovered = 0, overhang = 0, covered = 0;
  const uncoveredMask = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const idx = y * W + x;
      const isOpaque = data[idx * info.channels + 3] >= 128;
      // pixel center in unit coords
      let inside = false;
      for (const part of parts) { if (pointInPoly(x + 0.5, y + 0.5, part)) { inside = true; break; } }
      if (isOpaque) {
        opaque++;
        if (!inside) { uncovered++; uncoveredMask[idx] = 1; }
      } else if (inside) overhang++;
      if (inside) covered++;
    }
  }

  // find bounding box of uncovered pixels (where the collider misses the visual)
  let minX = W, minY = H, maxX = -1, maxY = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!uncoveredMask[y * W + x]) continue;
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }

  console.log(`${asset.id}: parts=${asset.parts.length} selfOverlap=${selfOverlap} uncovered=${(100 * uncovered / Math.max(1, opaque)).toFixed(1)}% overhang=${(100 * overhang / Math.max(1, covered)).toFixed(1)}% uncoveredBBox=(${minX},${minY})-(${maxX},${maxY})`);
}
