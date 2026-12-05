import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import decomp from 'poly-decomp';
import { contours as marchingContours } from 'd3-contour';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const selectionPath = path.join(ROOT, 'asset-selection.json');
const selection = JSON.parse(await readFile(selectionPath, 'utf8'));
const sourceRoot = path.resolve(ROOT, selection.asset_library);
const publicRoot = path.join(ROOT, 'public');
const transparent = { r: 0, g: 0, b: 0, alpha: 0 };
const COLLISION_PADDING = 8;
const BACKUP_REFERENCE_RADIUS = 41.9;

await Promise.all([
  rm(path.join(publicRoot, 'logos'), { recursive: true, force: true }),
  rm(path.join(publicRoot, 'debug'), { recursive: true, force: true }),
]);
await mkdir(path.join(publicRoot, 'logos'), { recursive: true });
await mkdir(path.join(publicRoot, 'debug'), { recursive: true });

function pointKey(point) {
  return `${point[0]},${point[1]}`;
}

function polygonArea(polygon) {
  let area = 0;
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    area += a[0] * b[1] - b[0] * a[1];
  }
  return area / 2;
}

function polygonPerimeter(polygon) {
  return polygon.reduce((sum, point, index) => {
    const next = polygon[(index + 1) % polygon.length];
    return sum + Math.hypot(next[0] - point[0], next[1] - point[1]);
  }, 0);
}

function pointOnSegment(point, a, b) {
  const cross = (point[0] - a[0]) * (b[1] - a[1]) - (point[1] - a[1]) * (b[0] - a[0]);
  if (Math.abs(cross) > 0.01) return false;
  return point[0] >= Math.min(a[0], b[0]) - 0.01 && point[0] <= Math.max(a[0], b[0]) + 0.01
    && point[1] >= Math.min(a[1], b[1]) - 0.01 && point[1] <= Math.max(a[1], b[1]) + 0.01;
}

function isOuterEdge(a, b, outer) {
  return outer.some((point, index) => {
    const next = outer[(index + 1) % outer.length];
    return pointOnSegment(a, point, next) && pointOnSegment(b, point, next);
  });
}

function polygonCentroid(polygon) {
  const area = polygonArea(polygon);
  if (Math.abs(area) < 0.00001) return [0, 0];
  let x = 0;
  let y = 0;
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    const cross = a[0] * b[1] - b[0] * a[1];
    x += (a[0] + b[0]) * cross;
    y += (a[1] + b[1]) * cross;
  }
  return [x / (6 * area), y / (6 * area)];
}

function convexHull(points, epsilon = 0) {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (sorted.length <= 3) return sorted;
  const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const lower = [];
  for (const point of sorted) {
    while (lower.length >= 2 && cross(lower.at(-2), lower.at(-1), point) <= epsilon) lower.pop();
    lower.push(point);
  }
  const upper = [];
  for (let i = sorted.length - 1; i >= 0; i -= 1) {
    const point = sorted[i];
    while (upper.length >= 2 && cross(upper.at(-2), upper.at(-1), point) <= epsilon) upper.pop();
    upper.push(point);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

function isConvex(polygon) {
  let sign = 0;
  for (let index = 0; index < polygon.length; index += 1) {
    const a = polygon[index];
    const b = polygon[(index + 1) % polygon.length];
    const c = polygon[(index + 2) % polygon.length];
    const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(cross) < 0.00000001) continue;
    const nextSign = Math.sign(cross);
    if (sign && nextSign !== sign) return false;
    sign = nextSign;
  }
  return sign !== 0;
}

function rdp(points, epsilon) {
  if (points.length <= 3) return points;
  function recurse(start, end, keep) {
    const a = points[start];
    const b = points[end];
    let maxDistance = 0;
    let index = -1;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const lengthSquared = dx * dx + dy * dy || 1;
    for (let i = start + 1; i < end; i += 1) {
      const p = points[i];
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lengthSquared));
      const distance = Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
      if (distance > maxDistance) {
        maxDistance = distance;
        index = i;
      }
    }
    if (maxDistance > epsilon && index !== -1) {
      keep.add(start);
      keep.add(index);
      keep.add(end);
      recurse(start, index, keep);
      recurse(index, end, keep);
    }
  }
  const keep = new Set();
  recurse(0, points.length - 1, keep);
  return points.filter((_, index) => keep.has(index));
}

function simplifyLoop(points, epsilon = 1.1) {
  if (points.length < 8) return points;
  const first = points[0];
  const source = [first, ...points.slice(1, -1), first];
  const extremes = new Set();
  for (const axis of [0, 1]) {
    const values = source.map(point => point[axis]);
    const minimum = Math.min(...values);
    const maximum = Math.max(...values);
    source.forEach((point, index) => {
      if (point[axis] === minimum || point[axis] === maximum) extremes.add(index);
    });
  }
  const simplified = new Set(rdp(source, epsilon));
  const result = source.filter((point, index) => simplified.has(point) || extremes.has(index));
  if (result.length >= 4 && pointKey(result.at(-1)) === pointKey(first)) result.pop();
  if (result.length < 4) return convexHull(points);
  if (!decomp.isSimple(result)) return convexHull(points);
  if (Math.abs(polygonArea(result)) < 1) return convexHull(points);
  return result;
}

function componentsOf(mask, width, height) {
  const seen = new Uint8Array(mask.length);
  const components = [];
  const directions = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];
  for (let start = 0; start < mask.length; start += 1) {
    if (!mask[start] || seen[start]) continue;
    const queue = [start];
    const pixels = [];
    seen[start] = 1;
    for (let cursor = 0; cursor < queue.length; cursor += 1) {
      const index = queue[cursor];
      pixels.push(index);
      const x = index % width;
      const y = Math.floor(index / width);
      for (const [dx, dy] of directions) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
        const next = ny * width + nx;
        if (mask[next] && !seen[next]) {
          seen[next] = 1;
          queue.push(next);
        }
      }
    }
    components.push(pixels);
  }
  return components;
}

function cleanMask(mask, width, height) {
  const components = componentsOf(mask, width, height);
  const opaqueCount = components.reduce((sum, component) => sum + component.length, 0);
  const minimumArea = Math.max(3, Math.floor(opaqueCount * 0.0004));
  for (const component of components) {
    if (component.length < minimumArea) {
      for (const index of component) mask[index] = 0;
    }
  }

  const outside = new Uint8Array(mask.length);
  const queue = [];
  for (let x = 0; x < width; x += 1) {
    for (const y of [0, height - 1]) {
      const index = y * width + x;
      if (!mask[index] && !outside[index]) {
        outside[index] = 1;
        queue.push(index);
      }
    }
  }
  for (let y = 0; y < height; y += 1) {
    for (const x of [0, width - 1]) {
      const index = y * width + x;
      if (!mask[index] && !outside[index]) {
        outside[index] = 1;
        queue.push(index);
      }
    }
  }
  const directions = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const index = queue[cursor];
    const x = index % width;
    const y = Math.floor(index / width);
    for (const [dx, dy] of directions) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
      const next = ny * width + nx;
      if (!mask[next] && !outside[next]) {
        outside[next] = 1;
        queue.push(next);
      }
    }
  }
  for (let index = 0; index < mask.length; index += 1) {
    if (!mask[index] && !outside[index]) mask[index] = 1;
  }
  return mask;
}

function contoursOf(mask, width, height) {
  const values = Array.from(mask);
  const multiPolygons = marchingContours().size([width, height]).smooth(true).thresholds([0.5])(values);
  const contours = [];
  for (const multiPolygon of multiPolygons) {
    for (const polygon of multiPolygon.coordinates) {
      const outer = polygon[0];
      if (outer.length >= 4 && Math.abs(polygonArea(outer)) > 1) contours.push(outer);
    }
  }
  return contours;
}

function decompose(contour, optimal = false) {
  const polygon = contour.map(point => [...point]);
  decomp.removeDuplicatePoints(polygon, 0.01);
  decomp.removeCollinearPoints(polygon, 0.01);
  if (polygon.length < 3) return null;
  decomp.makeCCW(polygon);
  if (!decomp.isSimple(polygon)) return { outer: convexHull(polygon), parts: [convexHull(polygon)] };
  let parts;
  if (optimal) {
    let bestScore = Infinity;
    const outerPerimeter = polygonPerimeter(polygon);
    for (let shift = 0; shift < polygon.length; shift += 1) {
      const rotated = [...polygon.slice(shift), ...polygon.slice(0, shift)];
      const candidate = decomp.quickDecomp(rotated).filter(part => part.length >= 3 && Math.abs(polygonArea(part)) > 0.1);
      if (!candidate.length) continue;
      const internalCuts = (candidate.reduce((sum, part) => sum + polygonPerimeter(part), 0) - outerPerimeter) / 2;
      let longestCut = 0;
      for (const part of candidate) {
        for (let index = 0; index < part.length; index += 1) {
          const a = part[index];
          const b = part[(index + 1) % part.length];
          if (!isOuterEdge(a, b, polygon)) longestCut = Math.max(longestCut, Math.hypot(b[0] - a[0], b[1] - a[1]));
        }
      }
      const score = longestCut + internalCuts * 0.05 + candidate.length * 1.5;
      if (score < bestScore) {
        bestScore = score;
        parts = candidate;
      }
    }
  } else parts = decomp.quickDecomp(polygon);
  if (!parts?.length) parts = [convexHull(polygon)];
  parts = parts.filter(part => part.length >= 3 && Math.abs(polygonArea(part)) > 0.1);
  return { outer: polygon, parts };
}

function smoothLoop(points, iterations = 1) {
  const smoothed = points.map(point => [...point]);
  if (smoothed.length > 1 && pointKey(smoothed[0]) === pointKey(smoothed.at(-1))) smoothed.pop();
  if (smoothed.length < 4) return smoothed;
  const anchors = new Set();
  for (const axis of [0, 1]) {
    const values = smoothed.map(point => point[axis]);
    const minimum = Math.min(...values);
    const maximum = Math.max(...values);
    smoothed.forEach(point => {
      if (point[axis] === minimum || point[axis] === maximum) anchors.add(pointKey(point));
    });
  }
  for (let iteration = 0; iteration < iterations; iteration += 1) {
    const output = [];
    for (let index = 0; index < smoothed.length; index += 1) {
      const a = smoothed[index];
      const b = smoothed[(index + 1) % smoothed.length];
      output.push(
        anchors.has(pointKey(a)) ? [...a] : [a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25],
        anchors.has(pointKey(b)) ? [...b] : [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75],
      );
    }
    smoothed.splice(0, smoothed.length, ...output);
  }
  const deduplicated = smoothed.filter((point, index) => index === 0 || pointKey(point) !== pointKey(smoothed[index - 1]));
  if (deduplicated.length > 1 && pointKey(deduplicated[0]) === pointKey(deduplicated.at(-1))) deduplicated.pop();
  return deduplicated;
}

function smoothConvex(points) {
  const smoothed = smoothLoop(points);
  return isConvex(smoothed) ? smoothed : convexHull(smoothed);
}

function dilateMask(mask, width, height, radius) {
  const output = new Uint8Array(mask);
  const limit = Math.ceil(radius);
  const radiusSquared = radius * radius;
  for (let index = 0; index < mask.length; index += 1) {
    if (!mask[index]) continue;
    const centreX = index % width;
    const centreY = Math.floor(index / width);
    for (let dy = -limit; dy <= limit; dy += 1) {
      const y = centreY + dy;
      if (y < 0 || y >= height) continue;
      for (let dx = -limit; dx <= limit; dx += 1) {
        const x = centreX + dx;
        if (x < 0 || x >= width || dx * dx + dy * dy > radiusSquared) continue;
        output[y * width + x] = 1;
      }
    }
  }
  return output;
}

function fitContours(contours, assetId, mode = 'decompose') {
  let shapes;
  let simplification = 0;
  for (const epsilon of [1.1, 1.5, 2, 2.75, 3.5, 4.5, 6, 8]) {
    const candidate = contours.map(contour => {
      const simplified = simplifyLoop(contour, epsilon);
      const shape = mode === 'convex'
        ? { outer: smoothLoop(simplified), parts: [smoothConvex(convexHull(simplified))] }
        : decompose(simplified, mode === 'optimal');
      if (!shape) return null;
      if (epsilon === 8 && shape.parts.length > 1) return { outer: shape.outer, parts: [smoothConvex(convexHull(shape.outer))] };
      return { outer: smoothLoop(shape.outer), parts: shape.parts.map(part => smoothConvex(part)) };
    }).filter(Boolean);
    const partCount = candidate.reduce((sum, shape) => sum + shape.parts.length, 0);
    const vertexCount = candidate.reduce((sum, shape) => sum + shape.parts.reduce((count, part) => count + part.length, 0), 0);
    shapes = candidate;
    simplification = epsilon;
    if (partCount <= 16 && vertexCount <= 160) break;
  }
  if (!shapes.length) throw new Error(`${assetId}: no usable contour`);
  const partCount = shapes.reduce((sum, shape) => sum + shape.parts.length, 0);
  const vertexCount = shapes.reduce((sum, shape) => sum + shape.parts.reduce((count, part) => count + part.length, 0), 0);
  if (partCount > 16 || vertexCount > 160) throw new Error(`${assetId}: collider budget exceeded (${partCount} parts, ${vertexCount} vertices)`);
  return { shapes, simplification };
}

async function alphaCrop(sourcePath) {
  const rendered = await sharp(sourcePath, { density: 1024 })
    .ensureAlpha()
    .resize({ width: 512, height: 512, fit: 'contain', background: transparent, kernel: sharp.kernel.lanczos3 })
    .png()
    .toBuffer();
  const { data, info } = await sharp(rendered).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let minX = info.width;
  let minY = info.height;
  let maxX = -1;
  let maxY = -1;
  for (let index = 0; index < info.width * info.height; index += 1) {
    if (data[index * info.channels + 3] < 128) continue;
    const x = index % info.width;
    const y = Math.floor(index / info.width);
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  const left = Math.max(0, minX - 2);
  const top = Math.max(0, minY - 2);
  const right = Math.min(info.width, maxX + 3);
  const bottom = Math.min(info.height, maxY + 3);
  return { left, top, width: right - left, height: bottom - top };
}

async function renderVisual(sourcePath, crop) {
  if (!crop) {
    return sharp(sourcePath, { density: 1024 })
      .ensureAlpha()
      .resize({ width: 512, height: 512, fit: 'contain', background: transparent, kernel: sharp.kernel.lanczos3 })
      .trim({ threshold: 8 })
      .resize({ width: 416, height: 416, fit: 'contain', background: transparent, kernel: sharp.kernel.lanczos3 })
      .extend({ top: 48, bottom: 48, left: 48, right: 48, background: transparent })
      .png()
      .toBuffer();
  }
  const rendered = await sharp(sourcePath, { density: 1024 })
    .ensureAlpha()
    .resize({ width: 512, height: 512, fit: 'contain', background: transparent, kernel: sharp.kernel.lanczos3 })
    .png()
    .toBuffer();
  return sharp(rendered)
    .extract(crop)
    .resize({ width: 416, height: 416, fit: 'contain', background: transparent, kernel: sharp.kernel.lanczos3 })
    .extend({ top: 48, bottom: 48, left: 48, right: 48, background: transparent })
    .png()
    .toBuffer();
}

async function buildAsset(item) {
  const startedAt = Date.now();
  console.log(`START ${item.provider_id}`);
  const sourcePath = item.clean_asset ? path.join(ROOT, item.clean_asset) : path.join(sourceRoot, item.asset);
  const sourceBytes = await readFile(sourcePath);
  const crop = item.collision_asset ? await alphaCrop(sourcePath) : undefined;
  const visual = await renderVisual(sourcePath, crop);
  const collisionVisual = item.collision_asset ? await renderVisual(path.join(ROOT, item.collision_asset), crop) : visual;
  await writeFile(path.join(publicRoot, 'logos', `${item.provider_id}.png`), visual);

  const { data, info } = await sharp(collisionVisual)
    .resize({ width: 256, height: 256, fit: 'contain', background: transparent, kernel: sharp.kernel.lanczos3 })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const physicsMask = new Uint8Array(info.width * info.height);
  for (let index = 0; index < physicsMask.length; index += 1) physicsMask[index] = data[index * info.channels + 3] >= 128 ? 1 : 0;
  cleanMask(physicsMask, info.width, info.height);
  console.log(`  mask ${Date.now() - startedAt}ms`);
  const contours = contoursOf(physicsMask, info.width, info.height);
  console.log(`  contours ${contours.length} ${Date.now() - startedAt}ms`);
  const base = fitContours(contours, item.provider_id, item.decomposition);
  const hull = convexHull(base.shapes.flatMap(shape => shape.outer));
  const hullArea = Math.abs(polygonArea(hull));
  const scale = 1 / Math.sqrt(hullArea / Math.PI);
  const rawPartsArea = base.shapes.flatMap(shape => shape.parts).reduce((sum, part) => sum + Math.abs(polygonArea(part)), 0);

  const referenceRadius = item.radius ?? BACKUP_REFERENCE_RADIUS;
  const maskPadding = COLLISION_PADDING / (referenceRadius * scale);
  const paddedMask = dilateMask(physicsMask, info.width, info.height, maskPadding);
  const collision = fitContours(contoursOf(paddedMask, info.width, info.height), item.provider_id, item.decomposition);
  console.log(`  base epsilon ${base.simplification}, collision epsilon ${collision.simplification}, padding ${maskPadding.toFixed(2)} mask px`);
  console.log(`    hull ${hullArea.toFixed(2)} scale ${scale.toFixed(6)} normalized area ${(rawPartsArea * scale * scale).toFixed(4)}`);

  let totalArea = 0;
  let centerX = 0;
  let centerY = 0;
  for (const shape of collision.shapes) {
    for (const part of shape.parts) {
      const area = Math.abs(polygonArea(part));
      const centroid = polygonCentroid(part);
      totalArea += area;
      centerX += centroid[0] * area;
      centerY += centroid[1] * area;
    }
  }
  centerX /= totalArea;
  centerY /= totalArea;

  const parts = collision.shapes.flatMap(shape => shape.parts).map(part => {
    const rounded = part.map(point => [
      Number(((point[0] - centerX) * scale).toFixed(5)),
      Number(((point[1] - centerY) * scale).toFixed(5)),
    ]);
    return isConvex(rounded) ? rounded : convexHull(rounded, 0.00001);
  });
  const flat = parts.flat();
  const outlines = collision.shapes.map(shape => shape.outer.map(point => [
    Number(((point[0] - centerX) * scale).toFixed(5)),
    Number(((point[1] - centerY) * scale).toFixed(5)),
  ]));
  const image = {
    x: Number((-centerX * scale).toFixed(5)),
    y: Number((-centerY * scale).toFixed(5)),
    width: Number((info.width * scale).toFixed(5)),
    height: Number((info.height * scale).toFixed(5)),
  };

  const debugPolygons = parts.map(part => part.map(point => [
    (point[0] / scale + centerX) * 2,
    (point[1] / scale + centerY) * 2,
  ]));
  const debugSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512"><rect width="512" height="512" fill="#f4f6f7"/><image width="512" height="512" href="data:image/png;base64,${visual.toString('base64')}"/>${debugPolygons.map(part => `<polygon points="${part.map(point => point.join(',')).join(' ')}" fill="rgba(45,140,255,.09)" stroke="#ff3b6b" stroke-width="1.2"/>`).join('')}</svg>`;
  await writeFile(path.join(publicRoot, 'debug', `${item.provider_id}.svg`), debugSvg);

  return {
    id: item.provider_id,
    name: item.name,
    source: item.clean_asset ?? item.asset,
    sha256: createHash('sha256').update(sourceBytes).digest('hex'),
    reviewKey: createHash('sha256').update(JSON.stringify({ image, parts })).digest('hex'),
    visual: `/logos/${item.provider_id}.png`,
    debug: `/debug/${item.provider_id}.svg`,
    image,
    parts,
    outlines,
    halfWidth: Math.max(...flat.map(point => Math.abs(point[0]))),
    vertexCount: flat.length,
    padding: COLLISION_PADDING,
    simplification: collision.simplification,
    fillOpenGaps: item.fill_open_gaps === true,
  };
}

const results = [];
for (const item of selection.selection) {
  const result = await buildAsset(item);
  results.push(result);
  console.log(`${result.id.padEnd(20)} parts=${String(result.parts.length).padStart(2)} vertices=${String(result.vertexCount).padStart(3)}`);
}

await writeFile(path.join(publicRoot, 'colliders.json'), JSON.stringify({ generatedAt: selection.updated_at, assets: results }, null, 2));
console.log(`Generated ${results.length} transparent logos and collider sets.`);
