// Full headless game sim: random drops + merges + releaseTrappedContacts, log embedding/bounce events.
import pkg from '../node_modules/matter-js/build/matter.js';
import decompPkg from '../node_modules/poly-decomp/build/decomp.js';
const { Bodies, Body, Common, Composite, Engine, Events, Vertices } = pkg;
Common.setDecomp(decompPkg);
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const colliders = JSON.parse(await readFile(path.join(ROOT, 'public/colliders.json'), 'utf8'));

const WIDTH = 330, HEIGHT = 480, WALL_INSET = 9, STEP = 1000 / 60, SUBSTEPS = 2;
const RADII = [12.2, 16.1, 22.4, 26.3, 33.2, 41.9, 48.3, 59.1, 66.2, 81, 96, 112];
const CHAIN = ['tencent', 'ant-ling', 'minimax', 'alibaba-qwen', 'meta', 'xai', 'deepseek', 'zai', 'moonshot', 'openai', 'google-deepmind', 'anthropic'];
const assets = new Map(colliders.assets.map(a => [a.id, a]));

const engine = Engine.create({ positionIterations: 10, velocityIterations: 8 });
engine.gravity.y = 1;
engine.enableSleeping = false;
const wallOptions = { isStatic: true, friction: 0.2 * FRIC, frictionStatic: 0, restitution: 0 };
Composite.add(engine.world, [
  Bodies.rectangle(WIDTH / 2, HEIGHT - WALL_INSET + 100, WIDTH + 400, 200, wallOptions),
  Bodies.rectangle(WALL_INSET - 100, HEIGHT / 2 - HEIGHT, 200, HEIGHT * 4, wallOptions),
  Bodies.rectangle(WIDTH - WALL_INSET + 100, HEIGHT / 2 - HEIGHT, 200, HEIGHT * 4, wallOptions),
]);

const pieces = new Set();
const pendingMerges = [];
const trappedContacts = new Map();
let gameTime = 0;

function setBodyMass(body, mass) {
  if (body.parts.length <= 1) { Body.setMass(body, mass); return; }
  const parts = body.parts.slice(1);
  const totalMass = parts.reduce((s, p) => s + p.mass, 0);
  const inertia = parts.reduce((s, p) => s + p.inertia + p.mass * ((p.position.x - body.position.x) ** 2 + (p.position.y - body.position.y) ** 2), 0);
  Body.setMass(body, mass);
  Body.setInertia(body, inertia * mass / totalMass);
}

function createPiece(level, x, y) {
  const asset = assets.get(CHAIN[level]);
  const radius = RADII[level];
  const FRIC = Number(process.env.FRIC ?? 1) / 6;
  const options = { restitution: 0, friction: 0.12 * FRIC, frictionStatic: 0.6 * FRIC, frictionAir: 0.004 * FRIC };
  const vertices = asset.parts.map(part => part.map(([px, py]) => ({ x: px * radius, y: py * radius })));
  let body;
  if (vertices.length === 1) body = Bodies.fromVertices(x, y, vertices, options, true);
  else {
    const parts = vertices.map(part => { const c = Vertices.centre(part); return Bodies.fromVertices(x + c.x, y + c.y, [part], options, true); }).filter(p => p && Number.isFinite(p.position.x) && Number.isFinite(p.position.y));
    body = parts.length ? Body.create({ parts, ...options }) : Bodies.fromVertices(x, y, vertices, options, true);
  }
  setBodyMass(body, 2);
  body.game = { level, assetId: CHAIN[level], merged: false };
  pieces.add(body);
  Composite.add(engine.world, body);
  return body;
}

const handleCollisions = (event, initial) => {
  for (const pair of event.pairs) {
    const a = pair.bodyA.parent, b = pair.bodyB.parent;
    if (!a.game || !b.game) continue;
    if (initial) pair.restitution = 0.1;
    if (a.game.level === b.game.level && !a.game.merged && !b.game.merged) {
      a.game.merged = b.game.merged = true;
      pendingMerges.push([a, b]);
    }
  }
};
Events.on(engine, 'collisionStart', e => handleCollisions(e, true));
Events.on(engine, 'collisionActive', e => handleCollisions(e, false));

function removePiece(p) { pieces.delete(p); Composite.remove(engine.world, p); }

function processMerges() {
  for (const [a, b] of pendingMerges) {
    if (!pieces.has(a) || !pieces.has(b)) continue;
    const level = a.game.level;
    const x = (a.position.x + b.position.x) / 2, y = (a.position.y + b.position.y) / 2;
    removePiece(a); removePiece(b);
    if (level < CHAIN.length - 1) {
      const piece = createPiece(level + 1, x, y);
      Body.setVelocity(piece, { x: (a.velocity.x + b.velocity.x) / 2, y: Math.min(0, (a.velocity.y + b.velocity.y) / 2) });
      // measure spawn overlap of the new piece
      let maxDepth = 0;
      for (const pair of engine.pairs.list) {
        if (!pair.isActive) continue;
        const ab = [pair.bodyA.parent, pair.bodyB.parent];
        if (ab.includes(piece)) maxDepth = Math.max(maxDepth, pair.collision.depth);
      }
      spawnEvents.push({ t: gameTime, id: CHAIN[level + 1], depth: maxDepth });
    }
  }
  pendingMerges.length = 0;
}

const spawnEvents = [];
const kickEvents = [];
const trappedDepthLog = [];

function releaseTrappedContacts() {
  const seen = new Set();
  for (const pair of engine.pairs.list) {
    if (!pair.isActive) continue;
    const a = pair.bodyA.parent, b = pair.bodyB.parent;
    if (!a.game || !b.game) continue;
    const target = ['zai', 'xai'].includes(a.game.assetId) ? a : ['zai', 'xai'].includes(b.game.assetId) ? b : null;
    if (!target || pair.collision.depth < 1.5) continue;
    const other = target === a ? b : a;
    if (other.game.level >= target.game.level || other.speed > 0.5 || target.speed > 0.5) continue;
    seen.add(pair.id);
    const entry = trappedContacts.get(pair.id) ?? { since: gameTime, releasedAt: null };
    if (gameTime - entry.since >= 600 && (entry.releasedAt === null || gameTime - entry.releasedAt >= 1200)) {
      const dx = other.position.x - target.position.x;
      Body.setVelocity(other, { x: Math.max(-1, Math.min(1, dx * 0.05)), y: -1.5 });
      entry.releasedAt = gameTime;
      kickEvents.push({ t: gameTime, target: target.game.assetId, other: other.game.assetId, otherLevel: other.game.level, depth: pair.collision.depth });
    }
    trappedContacts.set(pair.id, entry);
  }
  for (const id of [...trappedContacts.keys()]) if (!seen.has(id)) trappedContacts.delete(id);
}

// deterministic-ish random
let seed = 12345;
const rand = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;

// drop like a player: random level 0-4, random x, one drop every ~1.2s
let drops = 0;
const maxDrops = 200;
let nextDropAt = 0;
let currentLevel = Math.floor(rand() * 5);
const maxSteps = 60000;

for (let step = 0; step < maxSteps && drops < maxDrops; step++) {
  gameTime += STEP;
  for (let s = 0; s < SUBSTEPS; s++) Engine.update(engine, STEP / SUBSTEPS);
  releaseTrappedContacts();
  processMerges();
  if (gameTime >= nextDropAt) {
    const level = currentLevel;
    currentLevel = Math.floor(rand() * 5);
    const hw = (assets.get(CHAIN[level]).halfWidth ?? 0.5) * RADII[level];
    const x = WALL_INSET + hw + rand() * (WIDTH - 2 * (WALL_INSET + hw));
    createPiece(level, x, 56);
    Body.setAngularVelocity([...pieces].pop(), (rand() - 0.5) * 0.08);
    drops++;
    nextDropAt = gameTime + 1200;
  }
  // log deep persistent penetrations between game bodies
  for (const pair of engine.pairs.list) {
    if (!pair.isActive) continue;
    const a = pair.bodyA.parent, b = pair.bodyB.parent;
    if (!a.game || !b.game) continue;
    if (pair.collision.depth >= 2) trappedDepthLog.push({ t: gameTime, a: a.game.assetId, b: b.game.assetId, depth: pair.collision.depth });
  }
}

console.log(`drops=${drops} pieces=${pieces.size}`);
console.log(`merge-spawn overlaps (depth>=1):`);
for (const e of spawnEvents.filter(e => e.depth >= 1)) console.log(`  t=${(e.t/1000).toFixed(1)}s ${e.id} depth=${e.depth.toFixed(2)}`);
console.log(`escape kicks: ${kickEvents.length}`);
for (const e of kickEvents.slice(0, 20)) console.log(`  t=${(e.t/1000).toFixed(1)}s ${e.other}(L${e.otherLevel}) kicked out of ${e.target} depth=${e.depth.toFixed(2)}`);
// aggregate deep penetration pairs
const agg = new Map();
for (const e of trappedDepthLog) { const k = `${e.a}+${e.b}`; agg.set(k, (agg.get(k) ?? 0) + 1); }
console.log('deep penetration (>=2px) pair counts:');
for (const [k, n] of [...agg.entries()].sort((x, y) => y[1] - x[1]).slice(0, 15)) console.log(`  ${k}: ${n}`);
