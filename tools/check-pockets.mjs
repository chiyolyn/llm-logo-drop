// Detect open pockets: transparent-in-visual AND uncovered-by-collider pixels reachable from border.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const colliders = JSON.parse(await readFile(path.join(ROOT, 'public/colliders.json'), 'utf8'));

function pointInPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

for (const asset of colliders.assets) {
  const { data, info } = await sharp(path.join(ROOT, 'public', `logos/${asset.id}.png`))
    .ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height;
  const sx = W / asset.image.width, sy = H / asset.image.height;
  const parts = asset.parts.map(part => part.map(([px, py]) => [(px - asset.image.x) * sx, (py - asset.image.y) * sy]));

  // state: 0=unknown, 1=covered or opaque (wall), 2=open (reached from border), 3=enclosed
  const state = new Uint8Array(W * H);
  const queue = [];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const idx = y * W + x;
      const opaque = data[idx * info.channels + 3] >= 128;
      let inside = false;
      for (const part of parts) { if (pointInPoly(x + 0.5, y + 0.5, part)) { inside = true; break; } }
      if (opaque || inside) { state[idx] = 1; continue; }
      if (x === 0 || y === 0 || x === W - 1 || y === H - 1) { state[idx] = 2; queue.push(idx); }
    }
  }
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (let c = 0; c < queue.length; c++) {
    const idx = queue[c];
    const x = idx % W, y = Math.floor(idx / W);
    for (const [dx, dy] of dirs) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const n = ny * W + nx;
      if (state[n] === 0) { state[n] = 2; queue.push(n); }
    }
  }
  // 未被覆盖且对外不可达的空洞（state==0）= 封闭孔洞，理应已被 cleanMask 填实；
  // 若存在说明管线有缺口。对外可达的窄缝不是口袋（任何东西都能自由进出，不会卡死），只报告数量供参考。
  const enclosed = [];
  const seen = new Uint8Array(W * H);
  let openCount = 0;
  for (let idx = 0; idx < W * H; idx++) {
    if (state[idx] === 2) openCount++;
    if (state[idx] !== 0 || seen[idx]) continue;
    const comp = [];
    const q2 = [idx];
    seen[idx] = 1;
    for (let c = 0; c < q2.length; c++) {
      const i2 = q2[c];
      comp.push(i2);
      const x = i2 % W, y = Math.floor(i2 / W);
      for (const [dx, dy] of dirs) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const n = ny * W + nx;
        if (state[n] === 0 && !seen[n]) { seen[n] = 1; q2.push(n); }
      }
    }
    if (comp.length > 3) {
      const xs = comp.map(i => i % W), ys = comp.map(i => Math.floor(i / W));
      enclosed.push({ size: comp.length, bbox: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] });
    }
  }
  console.log(`${asset.id}: enclosed uncovered voids=${enclosed.length ? JSON.stringify(enclosed) : 'none'}, open uncovered px=${openCount}`);
}
