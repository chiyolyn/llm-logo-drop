// Headless physics regression: plays the real src/game.ts (loaded through Vite, with the DOM stubbed out),
// so the rules measured here are always the rules of the game.
//
//   node tools/sim-game.mjs                          random drops, seeds 1-5, 200 drops each
//   node tools/sim-game.mjs --seeds=20 --drops=100   seeds 1-20 (or an explicit list: --seeds=3,7)
//   node tools/sim-game.mjs --interval=400           ms between drops (default 1200)
//   node tools/sim-game.mjs --embed                  put every smaller logo inside every larger one, run 3 s each
//   node tools/sim-game.mjs --game=src/game.old.ts   measure another copy of game.ts, for before/after numbers
//   --verbose                                        list each bad ejection and merge spawn
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import Matter from 'matter-js';
import { createServer } from 'vite';

const { Body, Collision, Vertices } = Matter;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { values: args } = parseArgs({
  options: {
    seeds: { type: 'string', default: '5' },
    drops: { type: 'string', default: '200' },
    interval: { type: 'string', default: '1200' },
    game: { type: 'string', default: 'src/game.ts' },
    embed: { type: 'boolean', default: false },
    verbose: { type: 'boolean', default: false },
  },
});
const positive = name => {
  const value = Number(args[name]);
  if (!Number.isInteger(value) || value < 1) throw new Error(`--${name} must be a positive integer`);
  return value;
};
const SEEDS = args.seeds.includes(',')
  ? args.seeds.split(',').filter(Boolean).map(Number)
  : Array.from({ length: positive('seeds') }, (_, index) => index + 1);
if (!SEEDS.every(Number.isInteger)) throw new Error('--seeds must be a count or a comma-separated list of integers');
const DROPS = positive('drops');
const INTERVAL = positive('interval');

// Geometry of the beaker and the thresholds used for reporting only; game.ts keeps its own copies.
const WIDTH = 330, HEIGHT = 480, WALL_INSET = 9, LIMIT_Y = 66, STEP = 1000 / 60;
const RADII = [12.2, 16.1, 22.4, 26.3, 33.2, 41.9, 48.3, 59.1, 66.2, 81, 96, 112];
const EMBED_DEPTH_RATIO = 0.35;
const WATCH_STEPS = 30;

// --- Load the game ------------------------------------------------------------------------------------------
const noop = () => {};
const stubContext = new Proxy({}, { get: () => noop, set: () => true });
const canvas = {
  getContext: () => stubContext,
  getBoundingClientRect: () => ({ left: 0, top: 0, width: WIDTH, height: HEIGHT }),
  dispatchEvent: noop,
  addEventListener: noop,
};
const stubs = {
  document: { documentElement: { dataset: {} }, addEventListener: noop, querySelector: () => null, hidden: false },
  location: { search: '' },
  localStorage: { getItem: key => key.includes('settings') ? '{"muted":true}' : null, setItem: noop, removeItem: noop },
  window: { addEventListener: noop, setTimeout: noop, matchMedia: () => ({ matches: true }), performance },
  ResizeObserver: class { observe() {} },
  requestAnimationFrame: noop,
  devicePixelRatio: 1,
};
for (const [name, value] of Object.entries(stubs)) Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });

const readJson = async file => JSON.parse(await readFile(path.join(ROOT, file), 'utf8'));
const selection = await readJson('asset-selection.json');
const assets = { colliders: new Map((await readJson('public/colliders.json')).assets.map(asset => [asset.id, asset])), images: new Map() };
// Node cannot see the named exports of the CommonJS matter-js build, so hand the game this script's copy.
globalThis.simMatter = Matter;
const matterPlugin = {
  name: 'sim-matter',
  enforce: 'pre',
  resolveId: id => id === 'matter-js' ? '\0sim-matter' : null,
  load: id => id === '\0sim-matter' ? `export const { ${Object.keys(Matter).filter(name => /^[A-Z]\w*$/.test(name)).join(', ')} } = globalThis.simMatter;` : null,
};
const vite = await createServer({
  root: ROOT, configFile: false, appType: 'custom', logLevel: 'error', plugins: [matterPlugin], ssr: { noExternal: ['matter-js'] },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true },
});
const { LogoGame } = await vite.ssrLoadModule(`/${path.relative(ROOT, path.resolve(args.game))}`);
await vite.close();

function seededRandom(seed) { // mulberry32
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// --- Measuring ----------------------------------------------------------------------------------------------
const solidParts = body => body.parts.length > 1 ? body.parts.slice(1) : body.parts;

/** Deepest part-vs-part overlap between two pieces, in px (0 when apart). */
function overlapDepth(a, b) {
  let depth = 0;
  for (const partA of solidParts(a)) for (const partB of solidParts(b)) depth = Math.max(depth, Collision.collides(partA, partB)?.depth ?? 0);
  return depth;
}

/** How far a piece sticks into the walls or the floor, in px. */
function wallDepth(body) {
  let depth = 0;
  for (const part of solidParts(body)) {
    for (const { x, y } of part.vertices) depth = Math.max(depth, WALL_INSET - x, x - (WIDTH - WALL_INSET), y - (HEIGHT - WALL_INSET));
  }
  return depth;
}

const isEmbedded = (small, big, depth) => depth >= EMBED_DEPTH_RATIO * RADII[small.game.level]
  || solidParts(big).some(part => Vertices.contains(part.vertices, small.position));

const deepestOther = (game, body, except) => Math.max(0, ...[...game.pieces].filter(other => other !== body && other !== except).map(other => overlapDepth(body, other)));
const top = body => Math.min(...solidParts(body).flatMap(part => part.vertices.map(vertex => vertex.y)));

function createGame(random) {
  Math.random = random;
  const log = { ejects: [], spawns: [], kicks: 0, deep: new Map(), deepSteps: 0, embeddedSteps: 0, steps: 0, outside: 0, frames: [], overhead: 0 };
  const game = new LogoGame(canvas, assets, selection, { onUpdate: noop, onGameOver: noop, onRequestRestart: noop });
  const watched = new Set();
  const watch = (body, event) => {
    Object.assign(event, { speed: 0, jump: 0 });
    watched.add({ body, event, left: WATCH_STEPS, x: body.position.x, y: body.position.y });
  };
  /** Replace a method of this game instance by `wrapper(original)`; fails loudly when game.ts renames it. */
  const wrap = (name, wrapper) => {
    if (typeof game[name] !== 'function') throw new Error(`${args.game}: LogoGame.${name}() not found, update tools/sim-game.mjs`);
    game[name] = wrapper(game[name].bind(game));
  };

  wrap('render', () => noop);
  wrap('releaseTrappedContacts', original => () => {
    original();
    for (const { releasedAt } of game.trappedContacts.values()) if (releasedAt === game.gameTime) log.kicks += 1;
  });
  wrap('ejectPiece', original => (small, big) => {
    const entered = performance.now();
    const from = { ...small.position };
    const before = { other: deepestOther(game, small, big), wall: wallDepth(small), top: top(small) };
    const start = performance.now();
    original(small, big);
    const event = {
      ms: performance.now() - start,
      t: game.gameTime, repeat: log.ejects.some(e => e.id === small.id && game.gameTime - e.t < 1000), id: small.id, small: small.game.assetId, big: big.game.assetId,
      moved: Math.hypot(small.position.x - from.x, small.position.y - from.y),
      stuck: overlapDepth(small, big), otherBefore: before.other, other: deepestOther(game, small, big),
      wallBefore: before.wall, wall: wallDepth(small), topBefore: before.top, top: top(small),
    };
    log.ejects.push(event);
    watch(small, event);
    log.overhead += performance.now() - entered - event.ms;
  });
  let spawnsFrom = null;
  wrap('createPiece', original => (...params) => {
    const piece = original(...params);
    spawnsFrom?.push(piece);
    return piece;
  });
  wrap('processMerges', original => () => {
    spawnsFrom = [];
    original();
    const measureFrom = performance.now();
    for (const piece of spawnsFrom) {
      const event = { t: game.gameTime, id: piece.game.assetId, wall: wallDepth(piece), other: deepestOther(game, piece) };
      log.spawns.push(event);
      watch(piece, event);
    }
    spawnsFrom = null;
    observe();
    log.overhead += performance.now() - measureFrom;
  });

  function observe() { // end of every physics step
    log.steps += 1;
    for (const entry of watched) {
      const { body, event } = entry;
      if (!game.pieces.has(body) || entry.left-- === 0) { watched.delete(entry); continue; }
      event.speed = Math.max(event.speed, body.speed);
      event.jump = Math.max(event.jump, Math.hypot(body.position.x - entry.x, body.position.y - entry.y));
      entry.x = body.position.x;
      entry.y = body.position.y;
    }
    const contacts = new Map();
    for (const pair of game.engine.pairs.list) {
      const a = pair.bodyA.parent, b = pair.bodyB.parent;
      if (!pair.isActive || !a.game || !b.game || !game.pieces.has(a) || !game.pieces.has(b)) continue;
      const [small, big] = a.game.level <= b.game.level ? [a, b] : [b, a];
      const key = `${small.id}:${big.id}`;
      contacts.set(key, { small, big, depth: Math.max(contacts.get(key)?.depth ?? 0, pair.collision.depth) });
    }
    for (const { small, big, depth } of contacts.values()) {
      if (depth >= 2) {
        const names = `${small.game.assetId} in ${big.game.assetId}`;
        log.deep.set(names, (log.deep.get(names) ?? 0) + 1);
        log.deepSteps += 1;
      }
      if (isEmbedded(small, big, depth)) log.embeddedSteps += 1;
    }
    for (const { position } of game.pieces) if (position.x < WALL_INSET || position.x > WIDTH - WALL_INSET || position.y > HEIGHT - WALL_INSET) log.outside += 1;
  }

  let clock = STEP;
  const frame = () => {
    clock += STEP;
    const before = log.steps;
    game.frame(clock);
    return log.steps - before;
  };
  frame();
  return { game, log, frame };
}

// --- Scenarios ----------------------------------------------------------------------------------------------
/** Drops random pieces at random positions like a careless player; starts over after each game over. */
function playRandom(seed) {
  const { game, log, frame } = createGame(seededRandom(seed));
  const aim = seededRandom(seed + 1_000_003);
  const scores = [];
  let drops = 0;
  let nextDropAt = 0;
  for (let time = 0; drops < DROPS || time < nextDropAt; time += STEP) {
    if (drops < DROPS && time >= nextDropAt) {
      game.currentX = aim() * WIDTH;
      game.requestDrop();
      drops += 1;
      nextDropAt = time + INTERVAL;
    }
    const start = performance.now();
    log.overhead = 0; // time spent measuring, not playing
    frame();
    log.frames.push(performance.now() - start - log.overhead);
    if (game.gameOver) {
      scores.push(game.score);
      game.reset();
    }
  }
  return { ...log, games: scores.length, score: scores.reduce((sum, score) => sum + score, game.score) };
}

/** Every smaller logo inside every larger one, in the middle of the beaker and against both walls. */
function playEmbedded() {
  const total = { cases: 0, stillEmbedded: 0, outside: 0, ejects: [] };
  const levels = selection.selection.filter(item => item.role === 'main').length;
  for (let big = 1; big < levels; big += 1) for (let small = 0; small < big; small += 1) {
    for (const side of [-1, 0, 1]) for (const angle of [0, 2.1, 4.2]) for (const [ox, oy] of [[0, 0], [-0.35, 0], [0.35, 0], [0, 0.35]]) {
      const { game, log, frame } = createGame(seededRandom(1));
      const radius = RADII[big];
      const host = game.createPiece(big, WIDTH / 2, HEIGHT / 2);
      Body.setAngle(host, angle);
      const xs = solidParts(host).flatMap(part => part.vertices.map(vertex => vertex.x));
      const ys = solidParts(host).flatMap(part => part.vertices.map(vertex => vertex.y));
      const shiftX = side < 0 ? WALL_INSET - Math.min(...xs) : side > 0 ? WIDTH - WALL_INSET - Math.max(...xs) : 0;
      Body.translate(host, { x: shiftX, y: HEIGHT - WALL_INSET - Math.max(...ys) });
      const guest = game.createPiece(small, host.position.x + ox * radius, host.position.y + oy * radius);
      for (let steps = 0; steps < 180 && !game.gameOver;) steps += frame();
      total.cases += 1;
      const depth = overlapDepth(guest, host);
      if (depth && isEmbedded(guest, host, depth)) total.stillEmbedded += 1;
      if (log.outside) total.outside += 1;
      total.ejects.push(...log.ejects);
    }
  }
  return total;
}

// --- Report -------------------------------------------------------------------------------------------------
const sum = values => values.reduce((a, b) => a + b, 0);
const quantile = (values, q) => values.length ? [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(q * values.length))] : 0;
const spread = (values, digits = 2) => `p50 ${quantile(values, 0.5).toFixed(digits)}, p95 ${quantile(values, 0.95).toFixed(digits)}, max ${quantile(values, 1).toFixed(digits)}`;

function reportEjects(ejects) {
  const bad = {
    'still inside the larger piece (>=1px)': ejects.filter(e => e.stuck >= 1),
    'pushed into a third piece (>=2px deeper)': ejects.filter(e => e.other - e.otherBefore >= 2),
    'pushed into a wall or the floor (>=2px deeper)': ejects.filter(e => e.wall - e.wallBefore >= 2),
    'lifted across the limit line': ejects.filter(e => e.top < LIMIT_Y && e.topBefore >= LIMIT_Y),
    'same piece ejected again within 1 s': ejects.filter(e => e.repeat),
  };
  console.log(`ejections: ${ejects.length}`);
  if (!ejects.length) return;
  for (const [label, events] of Object.entries(bad)) {
    console.log(`  ${label}: ${events.length}`);
    if (args.verbose) for (const e of events) console.log(`    t=${(e.t / 1000).toFixed(1)}s ${e.small} out of ${e.big}: moved ${e.moved.toFixed(0)}, inside ${e.stuck.toFixed(1)}, third ${e.otherBefore.toFixed(1)}->${e.other.toFixed(1)}, wall ${e.wallBefore.toFixed(1)}->${e.wall.toFixed(1)}, top ${e.top.toFixed(0)}`);
  }
  console.log(`  third-piece overlap after, px: ${spread(ejects.map(e => e.other))}`);
  console.log(`  wall overlap after, px: ${spread(ejects.map(e => e.wall))}`);
  console.log(`  distance moved, px: ${spread(ejects.map(e => e.moved))}`);
  console.log(`  largest move in one step afterwards, px: ${spread(ejects.map(e => e.jump))}`);
  console.log(`  time per ejection, ms: ${spread(ejects.map(e => e.ms), 3)}`);
}

if (args.embed) {
  const result = playEmbedded();
  console.log(`embedded placements: ${result.cases}, still embedded after 3 s: ${result.stillEmbedded}, left the beaker: ${result.outside}`);
  reportEjects(result.ejects);
} else {
  const runs = SEEDS.map(seed => {
    const run = playRandom(seed);
    console.log(`seed ${seed}: game overs ${run.games}, score ${run.score}, merges ${run.spawns.length}, ejections ${run.ejects.length}, kicks ${run.kicks}, embedded ${(run.embeddedSteps * STEP / 1000).toFixed(1)}s, deep contact ${(run.deepSteps * STEP / 1000).toFixed(1)}s`);
    return run;
  });
  const ejects = runs.flatMap(run => run.ejects);
  const spawns = runs.flatMap(run => run.spawns);
  const perRun = key => (sum(runs.map(run => run[key])) / runs.length).toFixed(1);
  const seconds = key => (sum(runs.map(run => run[key])) / runs.length * STEP / 1000).toFixed(1);
  console.log(`\nmean of ${runs.length} seeds x ${DROPS} drops (${INTERVAL} ms apart):`);
  console.log(`  game overs ${perRun('games')}, score ${perRun('score')}, escape kicks ${perRun('kicks')}, embedded ${seconds('embeddedSteps')}s, contacts >=2px deep ${seconds('deepSteps')}s`);
  console.log(`  pieces outside the beaker (piece-steps): ${sum(runs.map(run => run.outside))}`);
  console.log(`  physics per frame, ms: ${spread(runs.flatMap(run => run.frames.slice(60)))}`);
  reportEjects(ejects);

  console.log(`merge spawns: ${spawns.length}`);
  const groups = { 'clear of walls (<1px)': spawns.filter(e => e.wall < 1), 'in a wall or the floor (1-5px)': spawns.filter(e => e.wall >= 1 && e.wall < 5), 'in a wall or the floor (>=5px)': spawns.filter(e => e.wall >= 5) };
  for (const [label, events] of Object.entries(groups)) {
    console.log(`  ${label}: ${events.length}`);
    if (!events.length) continue;
    console.log(`    wall overlap at spawn, px: ${spread(events.map(e => e.wall))}`);
    console.log(`    speed in the next ${WATCH_STEPS} steps, px/step: ${spread(events.map(e => e.speed))}`);
    console.log(`    largest move in one step, px: ${spread(events.map(e => e.jump))}`);
    if (args.verbose) for (const e of events.filter(e => e.wall >= 5)) console.log(`    t=${(e.t / 1000).toFixed(1)}s ${e.id}: wall ${e.wall.toFixed(1)}, pieces ${e.other.toFixed(1)}, speed ${e.speed.toFixed(1)}, jump ${e.jump.toFixed(1)}`);
  }

  const deep = new Map();
  for (const run of runs) for (const [names, steps] of run.deep) deep.set(names, (deep.get(names) ?? 0) + steps);
  console.log('longest contacts >=2px deep, all seeds:');
  for (const [names, steps] of [...deep].sort((a, b) => b[1] - a[1]).slice(0, 10)) console.log(`  ${names}: ${(steps * STEP / 1000).toFixed(1)}s`);
}
