import { Bodies, Body, Bounds, Collision, Common, Composite, Engine, Events, Vertices } from 'matter-js';
import type { Body as MatterBody } from 'matter-js';
import decomp from 'poly-decomp';
import type { AssetSelection, ColliderAsset, GameSnapshot, LoadedAssets, SelectionItem } from './types';
import { t } from './i18n';
import { StepInterpolator } from './interpolation';
import { PerfMeter } from './perf';

const WIDTH = 330;
const HEIGHT = 480;
const WALL_INSET = 9;
const LIMIT_Y = 66;
const STEP = 1000 / 60;
const SPAWN_Y = 56;
const SPAWN_CLEARANCE = 2;
const MAX_QUEUED_DROPS = 3;
/** A smaller piece counts as embedded when its centre is inside a larger piece or it overlaps by this fraction of its radius. */
const EMBED_DEPTH_RATIO = 0.35;
const EMBED_HOLD_MS = 250;
const EJECT_STEP = 2;
const EJECT_DIRECTIONS = 8;
/** Each px travelled counts as much as this many px of overlap with other pieces when choosing where to go. */
const EJECT_DISTANCE_COST = 0.25;
const NO_DROP_TARGETS = 'button, a, input, select, textarea, label, dialog, .chain-panel, .game-over, .top-controls';
const STORAGE_VARIANT = document.documentElement.dataset.gameVariant;
const SAVE_KEY = STORAGE_VARIANT ? `llm-logo-drop-save-${STORAGE_VARIANT}-v2` : 'llm-logo-drop-save-v2';
const BEST_KEY = STORAGE_VARIANT ? `llm-logo-drop-best-${STORAGE_VARIANT}` : 'llm-logo-drop-best';
const SETTINGS_KEY = STORAGE_VARIANT ? `llm-logo-drop-settings-${STORAGE_VARIANT}` : 'llm-logo-drop-settings';
const ORDER_KEY = STORAGE_VARIANT ? `llm-logo-drop-order-${STORAGE_VARIANT}` : 'llm-logo-drop-order';
const RADII = [12.2, 16.1, 22.4, 26.3, 33.2, 41.9, 48.3, 59.1, 66.2, 81, 96, 112];
const SUBSTEPS = 2;
const GAME_OVER_STILL_MS = 1500;
const GAME_OVER_STILL_DISPLACEMENT = 3;
const GAME_OVER_SETTLED_ALL_MS = 2000;
const GAME_OVER_CROSSING_LIMIT_MS = 5000;
/** Colliders reach this far beyond the artwork, so a logo only looks over the line past this overlap. */
const COLLIDER_PADDING = 2;
/** Before the game ends, drops pause until the whole pile has been at rest this long… */
const FINAL_CHECK_REST_MS = 1000;
/** …or, for a pile that never stops jittering, until this much time has passed. */
const FINAL_CHECK_LIMIT_MS = 10000;

interface PieceMeta {
  level: number;
  assetId: string;
  bornAt: number;
  merged: boolean;
  settled: boolean;
  stillSince: number | null;
  stillX: number;
  stillY: number;
  crossingSince: number | null;
}

type GameBody = MatterBody & { game: PieceMeta };

interface Particle {
  x: number;
  y: number;
  radius: number;
  age: number;
  color: string;
}

interface Callbacks {
  onUpdate: (snapshot: GameSnapshot, chain: SelectionItem[]) => void;
  onGameOver: (snapshot: GameSnapshot) => void;
  onRequestRestart: () => void;
  onAim?: (x: number) => void;
  onDropBlocked?: () => boolean;
}

interface SavedBody {
  level: number;
  x: number;
  y: number;
  angle: number;
  vx: number;
  vy: number;
  va: number;
  age: number;
}

interface SavedGame {
  version: 2;
  rotationMode: boolean;
  chain: string[];
  score: number;
  currentLevel: number;
  nextLevel: number;
  drops: number;
  highestLevel: number;
  pieces: SavedBody[];
}

const isLevel = (value: unknown, count: number) => Number.isInteger(value) && (value as number) >= 0 && (value as number) < count;
const isDialogOpen = () => document.querySelector('dialog[open]') !== null;

Common.setDecomp(decomp);

export class LogoGame {
  private readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;
  private readonly assets: LoadedAssets;
  private readonly selection: SelectionItem[];
  private readonly callbacks: Callbacks;
  private readonly engine = Engine.create({ positionIterations: 10, velocityIterations: 8 });
  private readonly pieces = new Set<GameBody>();
  private readonly particles: Particle[] = [];
  private chain: SelectionItem[] = [];
  private currentLevel = 0;
  private nextLevel = 0;
  private currentX = WIDTH / 2;
  private activeDrop: GameBody | null = null;
  /** Aim positions of clicks waiting for the spawn point to clear, oldest first. */
  private readonly queuedDrops: number[] = [];
  private pendingMerges: [GameBody, GameBody][] = [];
  private readonly trappedContacts = new Map<string, { since: number; releasedAt: number | null }>();
  private readonly embeddedSince = new Map<string, number>();
  private readonly perf = PerfMeter.fromUrl();
  private readonly interpolator = new StepInterpolator();
  private score = 0;
  private best = 0;
  private drops = 0;
  private highestLevel = 0;
  private gameTime = 0;
  private gameOver = false;
  private gameOverShown = false;
  private gameOverReason: string | null = null;
  private failedPiece: GameBody | null = null;
  private runId = 0;
  private paused = false;
  private rotationMode = false;
  private debug = false;
  private readonly debugEnabled: boolean;
  private muted = false;
  private audioContext: AudioContext | null = null;
  private pixelRatio = 0;
  private previousFrame = 0;
  private accumulator = 0;
  private previousSave = 0;
  private scale = 1;
  /** Pointers currently pressed on the game, oldest first; the newest one aims. */
  private pointers: number[] = [];
  private allSettledSince: number | null = null;
  /** Set while drops are paused to see whether a piece over the line comes back down on its own. */
  private finalCheckSince: number | null = null;

  constructor(canvas: HTMLCanvasElement, assets: LoadedAssets, selection: AssetSelection, callbacks: Callbacks) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) throw new Error(t('canvasError'));
    this.context = context;
    this.assets = assets;
    this.selection = selection.selection;
    this.callbacks = callbacks;
    this.debugEnabled = new URLSearchParams(location.search).has('debug');
    this.debug = false;
    this.best = this.readNumber(BEST_KEY);
    const settings = this.readJson(SETTINGS_KEY) as { muted?: boolean; rotationMode?: boolean } | null;
    this.muted = settings?.muted === true;
    this.rotationMode = false;
    this.createWorld();
    this.bindEvents();
    this.resize();
    new ResizeObserver(() => {
      // Runs after this frame's render() but before paint, and resizing clears the canvas, so draw again.
      if (this.resize()) this.render();
    }).observe(canvas);
    this.buildChain();
    if (!this.restore()) this.reset();
    this.callbacks.onUpdate(this.snapshot(), this.chain);
    requestAnimationFrame(time => this.frame(time));
  }

  private readNumber(key: string) {
    try {
      return Number(localStorage.getItem(key)) || 0;
    } catch {
      return 0;
    }
  }

  private readJson(key: string): unknown {
    try {
      return JSON.parse(localStorage.getItem(key) ?? 'null');
    } catch {
      return null;
    }
  }

  private createWorld() {
    this.engine.gravity.y = 1;
    this.engine.enableSleeping = false;
    const wallOptions = { isStatic: true, friction: 0.2 / 6, frictionStatic: 0, restitution: 0 };
    Composite.add(this.engine.world, [
      Bodies.rectangle(WIDTH / 2, HEIGHT - WALL_INSET + 100, WIDTH + 400, 200, wallOptions),
      Bodies.rectangle(WALL_INSET - 100, HEIGHT / 2 - HEIGHT, 200, HEIGHT * 4, wallOptions),
      Bodies.rectangle(WIDTH - WALL_INSET + 100, HEIGHT / 2 - HEIGHT, 200, HEIGHT * 4, wallOptions),
    ]);
  }

  private bindEvents() {
    const handleCollisions = (event: { pairs: { bodyA: MatterBody; bodyB: MatterBody; restitution: number }[] }, initial: boolean) => {
      for (const pair of event.pairs) {
        const a = pair.bodyA.parent as GameBody;
        const b = pair.bodyB.parent as GameBody;
        if (this.activeDrop && (a === this.activeDrop || b === this.activeDrop)) {
          const other = a === this.activeDrop ? b : a;
          if (other.isStatic || other.game) this.activeDrop = null;
        }
        if (!a.game || !b.game) continue;
        if (initial) pair.restitution = 0.1;
        if (a.game.level === b.game.level && !a.game.merged && !b.game.merged) {
          a.game.merged = true;
          b.game.merged = true;
          this.pendingMerges.push([a, b]);
        }
      }
    };
    Events.on(this.engine, 'collisionStart', event => handleCollisions(event, true));
    Events.on(this.engine, 'collisionActive', event => handleCollisions(event, false));

    // Mouse aims and drops from anywhere in the window; touch stays on the canvas so
    // page scrolling and chain dragging on mobile keep working.
    const acceptsPointer = (event: PointerEvent) => {
      if (event.pointerType === 'mouse') {
        if (isDialogOpen()) return false;
        return !(event.target instanceof Element && event.target.closest(NO_DROP_TARGETS));
      }
      return event.target === this.canvas;
    };
    /** Stops tracking a pointer; returns whether it was pressed on the game. */
    const releasePointer = (event: PointerEvent) => {
      const pressed = this.pointers.includes(event.pointerId);
      this.pointers = this.pointers.filter(id => id !== event.pointerId);
      return pressed;
    };
    window.addEventListener('pointermove', event => {
      if (this.gameOver || this.paused) return;
      if (this.pointers.includes(event.pointerId) ? event.pointerId !== this.pointers.at(-1) : !acceptsPointer(event)) return;
      this.currentX = this.clampX(this.toWorldX(event.clientX));
    });
    window.addEventListener('pointerdown', event => {
      if (this.gameOver || this.paused || event.button !== 0 || !acceptsPointer(event)) return;
      this.canvas.focus({ preventScroll: true });
      this.unlockAudio();
      this.currentX = this.clampX(this.toWorldX(event.clientX));
      releasePointer(event);
      this.pointers.push(event.pointerId);
      if (event.target === this.canvas) this.canvas.setPointerCapture(event.pointerId);
      event.preventDefault();
    });
    window.addEventListener('pointerup', event => {
      if (!releasePointer(event) || isDialogOpen()) return;
      this.currentX = this.clampX(this.toWorldX(event.clientX));
      this.requestDrop();
    });
    window.addEventListener('pointercancel', releasePointer);
    // Clicking a button hands focus back to the game; otherwise Space would press that button again instead of
    // dropping. Tab focus is unaffected, and dialogs keep the browser's default focus handling.
    document.addEventListener('mousedown', event => {
      if (!(event.target instanceof Element) || !event.target.closest('button') || event.target.closest('dialog')) return;
      event.preventDefault();
      this.canvas.focus({ preventScroll: true });
    });
    window.addEventListener('keydown', event => {
      // Leave browser shortcuts such as Cmd/Ctrl+R alone, and don't play behind an open dialog.
      if (event.ctrlKey || event.metaKey || event.altKey || isDialogOpen()) return;
      if (event.target instanceof Element) {
        if (event.target.closest('input, select, textarea')) return;
        if (event.key === ' ' && event.target.closest('button, a')) return;
      }
      if (event.key === 'ArrowLeft') this.currentX = this.clampX(this.currentX - 12);
      else if (event.key === 'ArrowRight') this.currentX = this.clampX(this.currentX + 12);
      else if (event.key === ' ' || event.key === 'ArrowDown') {
        if (!event.repeat) {
          this.unlockAudio();
          this.requestDrop();
        }
      } else if (event.key.toLowerCase() === 'h' && this.debugEnabled) this.debug = !this.debug;
      else if (event.key.toLowerCase() === 'r') this.callbacks.onRequestRestart();
      else return;
      event.preventDefault();
    });
    document.addEventListener('visibilitychange', () => {
      this.paused = document.hidden;
      this.previousFrame = 0;
      if (this.paused) this.save();
    });
    window.addEventListener('pagehide', () => this.save());
  }

  /** Match the canvas to its size on screen. Returns whether it changed, which also clears it. */
  private resize() {
    const bounds = this.canvas.getBoundingClientRect();
    this.pixelRatio = devicePixelRatio;
    const pixelRatio = Math.min(devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(bounds.width * pixelRatio));
    const height = Math.max(1, Math.round(bounds.height * pixelRatio));
    if (this.canvas.width === width && this.canvas.height === height) return false;
    this.canvas.width = width;
    this.canvas.height = height;
    this.scale = width / WIDTH;
    // The default ("low") skips mipmaps, which leaves 512px logos jagged at small sizes. Resizing resets this.
    this.context.imageSmoothingQuality = 'medium';
    return true;
  }

  private toWorldX(clientX: number) {
    const bounds = this.canvas.getBoundingClientRect();
    return (clientX - bounds.left) / bounds.width * WIDTH;
  }

  private clampX(x: number) {
    const asset = this.assets.colliders.get(this.chain[this.currentLevel]?.provider_id);
    const halfWidth = (asset?.halfWidth ?? 0.5) * RADII[this.currentLevel];
    return Math.min(WIDTH - WALL_INSET - halfWidth, Math.max(WALL_INSET + halfWidth, x));
  }

  private randomLevel() {
    return Math.floor(Math.random() * 5);
  }

  private buildChain() {
    const main = this.selection.filter(item => item.role === 'main').sort((a, b) => (a.level ?? 0) - (b.level ?? 0));
    this.chain = [...main];
    const savedOrder = this.readJson(ORDER_KEY);
    if (!this.rotationMode && Array.isArray(savedOrder)) {
      const mainById = new Map(main.map(item => [item.provider_id, item]));
      if (savedOrder.length === main.length && new Set(savedOrder).size === main.length && savedOrder.every(id => mainById.has(id))) {
        this.chain = savedOrder.map(id => mainById.get(id)!);
      }
    }
    if (!this.rotationMode) return;
    const backups = this.selection.filter(item => item.role === 'backup');
    const shuffledBackups = [...backups].sort(() => Math.random() - 0.5).slice(0, 2);
    const positions = Array.from({ length: 7 }, (_, index) => index + 2).sort(() => Math.random() - 0.5).slice(0, 2);
    shuffledBackups.forEach((backup, index) => { this.chain[positions[index]] = backup; });
  }

  private setBodyMass(body: GameBody, mass: number) {
    if (body.parts.length <= 1) {
      Body.setMass(body, mass);
      return;
    }
    const parts = body.parts.slice(1);
    const totalMass = parts.reduce((sum, part) => sum + part.mass, 0);
    const inertia = parts.reduce((sum, part) => sum + part.inertia + part.mass * ((part.position.x - body.position.x) ** 2 + (part.position.y - body.position.y) ** 2), 0);
    Body.setMass(body, mass);
    Body.setInertia(body, inertia * mass / totalMass);
  }

  private createPiece(level: number, x: number, y: number): GameBody {
    const item = this.chain[level];
    const asset = this.assets.colliders.get(item.provider_id);
    if (!asset) throw new Error(t('missingCollider', { id: item.provider_id }));
    const radius = RADII[level];
    const options = {
      restitution: 0,
      friction: 0.12 / 6,
      frictionStatic: 0.6 / 6,
      frictionAir: 0.004 / 6,
    };
    const vertices = asset.parts.map(part => part.map(([px, py]) => ({ x: px * radius, y: py * radius })));
    let body: GameBody;
    if (vertices.length === 1) {
      body = Bodies.fromVertices(x, y, vertices, options, true) as GameBody;
    } else {
      const parts = vertices.map(part => {
        const centre = Vertices.centre(part);
        return Bodies.fromVertices(x + centre.x, y + centre.y, [part], options, true);
      }).filter(part => part && Number.isFinite(part.position.x) && Number.isFinite(part.position.y));
      body = parts.length ? Body.create({ parts, ...options }) as GameBody : Bodies.fromVertices(x, y, vertices, options, true) as GameBody;
    }
    this.setBodyMass(body, 2);
    body.game = {
      level,
      assetId: item.provider_id,
      bornAt: this.gameTime,
      merged: false,
      settled: true,
      stillSince: null,
      stillX: 0,
      stillY: 0,
      crossingSince: null,
    };
    this.pieces.add(body);
    Composite.add(this.engine.world, body);
    return body;
  }

  /** Distance from a freshly spawned piece's centre to its lowest point. */
  private spawnExtent(level: number) {
    const asset = this.assets.colliders.get(this.chain[level]?.provider_id);
    const maxY = asset ? Math.max(...asset.parts.flat().map(([, py]) => Math.abs(py))) : 1;
    return maxY * RADII[level];
  }

  /** The previous drop no longer blocks once it has fallen clear of the spawn point. */
  private canDrop() {
    if (this.finalCheckSince !== null) return false;
    if (!this.activeDrop) return true;
    return this.activeDrop.bounds.min.y > SPAWN_Y + this.spawnExtent(this.currentLevel) + SPAWN_CLEARANCE;
  }

  /** Drop now if possible; otherwise queue the click (up to a few) and drop as soon as the spawn point is clear. */
  private requestDrop() {
    if (this.gameOver || this.paused || this.finalCheckSince !== null) return;
    if (!this.queuedDrops.length && this.canDrop()) this.drop(this.currentX);
    else if (this.queuedDrops.length < MAX_QUEUED_DROPS) this.queuedDrops.push(this.currentX);
  }

  private drop(x: number) {
    if (this.gameOver || this.paused || !this.canDrop()) return;
    if (this.callbacks.onDropBlocked?.()) {
      this.queuedDrops.length = 0;
      return;
    }
    const piece = this.createPiece(this.currentLevel, this.clampX(x) + (Math.random() - 0.5) * 0.01, SPAWN_Y);
    Body.setAngularVelocity(piece, (Math.random() - 0.5) * 0.08);
    piece.game.settled = false;
    this.activeDrop = piece;
    this.drops += 1;
    this.highestLevel = Math.max(this.highestLevel, this.currentLevel);
    this.currentLevel = this.nextLevel;
    this.nextLevel = this.randomLevel();
    this.playSound('drop', 0);
    this.canvas.dispatchEvent(new CustomEvent('logodrop'));
    this.save();
    this.callbacks.onUpdate(this.snapshot(), this.chain);
  }

  private removePiece(piece: GameBody) {
    this.pieces.delete(piece);
    Composite.remove(this.engine.world, piece);
    if (this.activeDrop === piece) this.activeDrop = null;
  }

  private processMerges() {
    for (const [a, b] of this.pendingMerges) {
      if (!this.pieces.has(a) || !this.pieces.has(b)) continue;
      const level = a.game.level;
      const x = (a.position.x + b.position.x) / 2;
      const y = (a.position.y + b.position.y) / 2;
      this.removePiece(a);
      this.removePiece(b);
      if (level === this.chain.length - 1) {
        this.addScore(this.chain.length * (this.chain.length + 1) / 2);
        this.addParticle(x, y, 150);
        this.playSound('final', level);
      } else {
        const piece = this.createPiece(level + 1, x, y);
        Body.setVelocity(piece, {
          x: (a.velocity.x + b.velocity.x) / 2,
          y: Math.min(0, (a.velocity.y + b.velocity.y) / 2),
        });
        this.addScore((level + 1) * (level + 2) / 2);
        this.addParticle(x, y, RADII[level + 1] * 1.4);
        this.playSound('merge', level);
      }
      this.highestLevel = Math.max(this.highestLevel, Math.min(level + 1, this.chain.length - 1));
    }
    this.pendingMerges = [];
  }

  private releaseTrappedContacts() {
    const seen = new Set<string>();
    for (const pair of this.engine.pairs.list) {
      if (!pair.isActive) continue;
      const a = pair.bodyA.parent as GameBody;
      const b = pair.bodyB.parent as GameBody;
      if (!a.game || !b.game) continue;
      const target = ['zai', 'xai'].includes(a.game.assetId) ? a : ['zai', 'xai'].includes(b.game.assetId) ? b : null;
      if (!target || pair.collision.depth < 1.5) continue;
      const other = target === a ? b : a;
      if (other.game.level >= target.game.level || other.speed > 0.5 || target.speed > 0.5) continue;
      seen.add(pair.id);
      const entry = this.trappedContacts.get(pair.id) ?? { since: this.gameTime, releasedAt: null };
      if (this.gameTime - entry.since >= 600 && (entry.releasedAt === null || this.gameTime - entry.releasedAt >= 1200)) {
        const dx = other.position.x - target.position.x;
        Body.setVelocity(other, { x: Math.max(-1, Math.min(1, dx * 0.05)), y: -1.5 });
        entry.releasedAt = this.gameTime;
      }
      this.trappedContacts.set(pair.id, entry);
    }
    for (const id of [...this.trappedContacts.keys()]) {
      if (!seen.has(id)) this.trappedContacts.delete(id);
    }
  }

  /**
   * Matter.js can let a small piece sink deep into (or fully inside) a larger compound body, e.g. when a merge
   * spawns a big piece on top of a small one or in crowded stacks; the solver then never pushes it back out.
   * When that persists, move the small piece out to the least crowded spot nearby.
   */
  private ejectEmbeddedPieces() {
    const contacts = new Map<string, { small: GameBody; big: GameBody; depth: number }>();
    for (const pair of this.engine.pairs.list) {
      if (!pair.isActive) continue;
      const a = pair.bodyA.parent as GameBody;
      const b = pair.bodyB.parent as GameBody;
      if (!a.game || !b.game || a === b) continue;
      const [small, big] = a.game.level <= b.game.level ? [a, b] : [b, a];
      const key = `${small.id}:${big.id}`;
      const entry = contacts.get(key);
      if (entry) entry.depth = Math.max(entry.depth, pair.collision.depth);
      else contacts.set(key, { small, big, depth: pair.collision.depth });
    }
    for (const [key, { small, big, depth }] of contacts) {
      const inside = this.solidParts(big).some(part => Vertices.contains(part.vertices, small.position));
      if (!inside && depth < EMBED_DEPTH_RATIO * RADII[small.game.level]) {
        contacts.delete(key);
        continue;
      }
      const since = this.embeddedSince.get(key) ?? this.gameTime;
      this.embeddedSince.set(key, since);
      if (this.gameTime - since < EMBED_HOLD_MS) continue;
      this.ejectPiece(small, big);
      this.embeddedSince.delete(key);
    }
    for (const key of [...this.embeddedSince.keys()]) {
      if (!contacts.has(key)) this.embeddedSince.delete(key);
    }
  }

  private solidParts(body: MatterBody) {
    return body.parts.length > 1 ? body.parts.slice(1) : body.parts;
  }

  /** Total overlap depth between the parts of two bodies; with `any`, stops at the first overlap. */
  private overlapDepth(a: MatterBody, b: MatterBody, any = false) {
    if (!Bounds.overlaps(a.bounds, b.bounds)) return 0;
    const partsB = this.solidParts(b).filter(part => Bounds.overlaps(a.bounds, part.bounds));
    let depth = 0;
    for (const partA of this.solidParts(a)) {
      for (const partB of partsB) {
        if (!Bounds.overlaps(partA.bounds, partB.bounds)) continue;
        const collision = Collision.collides(partA, partB);
        if (!collision) continue;
        if (any) return collision.depth;
        depth += collision.depth;
      }
    }
    return depth;
  }

  private overlaps(a: MatterBody, b: MatterBody) {
    return this.overlapDepth(a, b, true) > 0;
  }

  /**
   * Try directions all around (sliding along walls and floor instead of entering them) and keep the spot that
   * overlaps the other pieces least without travelling far.
   */
  private ejectPiece(small: GameBody, big: GameBody) {
    const start = { x: small.position.x, y: small.position.y };
    const vertices = this.solidParts(small).flatMap(part => part.vertices);
    const minX = WALL_INSET + start.x - Math.min(...vertices.map(vertex => vertex.x));
    const maxX = WIDTH - WALL_INSET + start.x - Math.max(...vertices.map(vertex => vertex.x));
    const maxY = HEIGHT - WALL_INSET + start.y - Math.max(...vertices.map(vertex => vertex.y));
    // Start with the direction away from the larger piece's centre, biased upwards, then straight up.
    const preferred = Math.atan2(start.y - big.position.y - 0.5 * RADII[big.game.level], start.x - big.position.x);
    const angles = [preferred, -Math.PI / 2];
    for (let i = 1; i < EJECT_DIRECTIONS; i += 1) angles.push(preferred + i * 2 * Math.PI / EJECT_DIRECTIONS);
    let best = { ...start, cost: Infinity };
    for (const angle of angles) {
      let previous = { x: NaN, y: NaN };
      for (let distance = 0; distance <= HEIGHT && distance * EJECT_DISTANCE_COST < best.cost; distance += EJECT_STEP) {
        const spot = {
          x: Math.min(maxX, Math.max(minX, start.x + Math.cos(angle) * distance)),
          y: Math.min(maxY, start.y + Math.sin(angle) * distance),
        };
        if (spot.x === previous.x && spot.y === previous.y) break; // Stuck in a corner.
        previous = spot;
        Body.setPosition(small, spot);
        if (this.overlaps(small, big)) continue;
        let cost = distance * EJECT_DISTANCE_COST;
        for (const other of this.pieces) if (other !== small && other !== big) cost += this.overlapDepth(small, other);
        if (cost < best.cost) best = { ...spot, cost };
        break;
      }
    }
    Body.setPosition(small, best);
    Body.setVelocity(small, { x: big.velocity.x, y: Math.min(big.velocity.y, 0) });
    Body.setAngularVelocity(small, 0);
  }

  private addScore(points: number) {
    this.score += points;
    if (this.score > this.best) {
      this.best = this.score;
      try { localStorage.setItem(BEST_KEY, String(this.best)); } catch { /* Storage is optional. */ }
    }
    this.callbacks.onUpdate(this.snapshot(), this.chain);
  }

  private addParticle(x: number, y: number, radius: number) {
    this.particles.push({ x, y, radius: Math.min(radius, 28), age: 0, color: '#2d8cff' });
  }

  private checkGameOver() {
    let allSettled = true;
    for (const piece of this.pieces) {
      const still = piece.speed < 0.25 && Math.abs(piece.angularVelocity) < 0.02;
      if (still) {
        if (piece.game.stillSince === null
          || Math.hypot(piece.position.x - piece.game.stillX, piece.position.y - piece.game.stillY) > GAME_OVER_STILL_DISPLACEMENT) {
          piece.game.stillSince = this.gameTime;
          piece.game.stillX = piece.position.x;
          piece.game.stillY = piece.position.y;
        }
      } else piece.game.stillSince = null;
      piece.game.settled = piece.game.stillSince !== null && this.gameTime - piece.game.stillSince >= 300;
      if (!piece.game.settled) allSettled = false;
      if (piece.bounds.min.y < LIMIT_Y - COLLIDER_PADDING) piece.game.crossingSince ??= this.gameTime;
      else piece.game.crossingSince = null;
    }
    this.allSettledSince = allSettled ? this.allSettledSince ?? this.gameTime : null;
    if (this.finalCheckSince !== null) {
      this.finishFinalCheck(this.finalCheckSince);
      return;
    }
    for (const piece of this.pieces) {
      if (this.gameTime - piece.game.bornAt < 1200) continue;
      if (piece.game.crossingSince === null) continue;
      const crossingFor = this.gameTime - piece.game.crossingSince;
      const stillFor = piece.game.stillSince === null ? 0 : this.gameTime - piece.game.stillSince;
      const confirmedStuck = crossingFor >= GAME_OVER_STILL_MS && stillFor >= GAME_OVER_STILL_MS;
      const settledHold = this.allSettledSince !== null && this.gameTime - this.allSettledSince >= GAME_OVER_SETTLED_ALL_MS && crossingFor >= GAME_OVER_STILL_MS;
      if (confirmedStuck || settledHold || crossingFor >= GAME_OVER_CROSSING_LIMIT_MS) {
        this.finalCheckSince = this.gameTime;
        this.queuedDrops.length = 0;
        return;
      }
    }
  }

  /** Ends the game if a piece is still over the line once the pile is at rest; resumes play if none is. */
  private finishFinalCheck(since: number) {
    const crossing = [...this.pieces].filter(piece => piece.game.crossingSince !== null);
    if (!crossing.length) {
      this.finalCheckSince = null;
      return;
    }
    const atRest = this.allSettledSince !== null && this.gameTime - this.allSettledSince >= FINAL_CHECK_REST_MS;
    if (!atRest && this.gameTime - since < FINAL_CHECK_LIMIT_MS) return;
    this.endGame(crossing.reduce((highest, piece) => piece.bounds.min.y < highest.bounds.min.y ? piece : highest));
  }

  private endGame(piece: GameBody) {
    if (this.gameOver) return;
    this.gameOver = true;
    this.failedPiece = piece;
    this.activeDrop = null;
    this.queuedDrops.length = 0;
    const item = this.chain[piece.game.level];
    this.gameOverReason = t('gameOverReason', {
      name: item.name,
      top: piece.bounds.min.y.toFixed(1),
      limit: LIMIT_Y,
      x: piece.position.x.toFixed(1),
      y: piece.position.y.toFixed(1),
    });
    try { localStorage.removeItem(SAVE_KEY); } catch { /* Storage is optional. */ }
    this.callbacks.onUpdate(this.snapshot(), this.chain);
    const runId = this.runId;
    const delay = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 650;
    window.setTimeout(() => {
      if (!this.gameOver || this.runId !== runId) return;
      this.gameOverShown = true;
      this.callbacks.onUpdate(this.snapshot(), this.chain);
      this.callbacks.onGameOver(this.snapshot());
    }, delay);
  }

  private frame(time: number) {
    if (!this.previousFrame) this.previousFrame = time;
    const elapsed = Math.min(time - this.previousFrame, 100);
    this.previousFrame = time;
    const physicsStart = performance.now();
    let steps = 0;
    if (!this.gameOver && !this.paused) {
      this.accumulator += elapsed;
      while (this.accumulator >= STEP) {
        steps += 1;
        this.gameTime += STEP;
        this.interpolator.step(this.pieces, () => {
          for (let substep = 0; substep < SUBSTEPS; substep += 1) Engine.update(this.engine, STEP / SUBSTEPS);
        });
        this.releaseTrappedContacts();
        this.ejectEmbeddedPieces();
        if (this.activeDrop && this.gameTime - this.activeDrop.game.bornAt >= 3000) this.activeDrop = null;
        if (this.queuedDrops.length && this.canDrop()) this.drop(this.queuedDrops.shift()!);
        this.processMerges();
        this.accumulator -= STEP;
      }
      this.checkGameOver();
    }
    for (const particle of this.particles) particle.age += elapsed;
    while (this.particles.length && this.particles[0].age > 350) this.particles.shift();
    const renderStart = performance.now();
    // Moving the window to another display can change only the pixel ratio, which ResizeObserver does not report.
    if (devicePixelRatio !== this.pixelRatio) this.resize();
    this.render();
    this.perf?.frame(time, renderStart - physicsStart, steps, performance.now() - renderStart, this.pieces.size);
    if (!this.gameOver && this.drops > 0 && time - this.previousSave >= 500) {
      this.save();
      this.previousSave = time;
    }
    requestAnimationFrame(next => this.frame(next));
  }

  private drawAsset(assetId: string, x: number, y: number, angle: number, radius: number) {
    const asset = this.assets.colliders.get(assetId);
    const image = this.assets.images.get(assetId);
    if (!asset || !image) return;
    const context = this.context;
    context.save();
    context.translate(x, y);
    context.rotate(angle);
    context.drawImage(image, asset.image.x * radius, asset.image.y * radius, asset.image.width * radius, asset.image.height * radius);
    context.restore();
  }

  private drawDebugAsset(asset: ColliderAsset, x: number, y: number, angle: number, radius: number) {
    const context = this.context;
    context.save();
    context.translate(x, y);
    context.rotate(angle);
    context.strokeStyle = '#ff3b6b';
    context.lineWidth = 1 / this.scale;
    for (const part of asset.parts) {
      context.beginPath();
      part.forEach(([px, py], index) => {
        if (index) context.lineTo(px * radius, py * radius);
        else context.moveTo(px * radius, py * radius);
      });
      context.closePath();
      context.stroke();
    }
    context.restore();
  }

  private render() {
    const context = this.context;
    context.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    context.clearRect(0, 0, WIDTH, HEIGHT);
    const showAim = !this.gameOver && !this.paused && this.canDrop();
    // While clicks are queued the claw waits where the next one was made.
    const x = this.clampX(this.queuedDrops[0] ?? this.currentX);
    this.callbacks.onAim?.(x);
    if (showAim) {
      context.save();
      context.strokeStyle = 'rgba(45, 140, 255, .42)';
      context.lineWidth = 1;
      context.setLineDash([4, 5]);
      context.beginPath();
      context.moveTo(x, 64);
      context.lineTo(x, HEIGHT - WALL_INSET);
      context.stroke();
      context.restore();
      const previewRadius = Math.min(RADII[this.currentLevel], 30);
      this.drawAsset(this.chain[this.currentLevel].provider_id, x, 30, 0, previewRadius);
      if (this.debug) this.drawDebugAsset(this.assets.colliders.get(this.chain[this.currentLevel].provider_id)!, x, 30, 0, previewRadius);
    }
    // Once the game is over the pieces freeze at their exact positions, so the failure box lines up with them.
    const alpha = this.gameOver ? 1 : this.accumulator / STEP;
    for (const piece of this.pieces) {
      const pose = this.interpolator.pose(piece, alpha);
      this.drawAsset(piece.game.assetId, pose.x, pose.y, pose.angle, RADII[piece.game.level]);
      if (this.debug) {
        context.save();
        context.translate(pose.x, pose.y);
        context.rotate(pose.angle - piece.angle);
        context.translate(-piece.position.x, -piece.position.y);
        context.strokeStyle = '#ff3b6b';
        context.lineWidth = 0.8;
        const parts = piece.parts.length > 1 ? piece.parts.slice(1) : [piece];
        for (const part of parts) {
          context.beginPath();
          part.vertices.forEach((point, index) => index ? context.lineTo(point.x, point.y) : context.moveTo(point.x, point.y));
          context.closePath();
          context.stroke();
        }
        context.restore();
      }
    }
    if (this.finalCheckSince !== null) {
      context.save();
      context.strokeStyle = '#e5484d';
      context.lineWidth = 2;
      context.setLineDash([5, 4]);
      context.beginPath();
      context.moveTo(0, LIMIT_Y);
      context.lineTo(WIDTH, LIMIT_Y);
      context.stroke();
      context.restore();
    }
    if (this.failedPiece) {
      const { min, max } = this.failedPiece.bounds;
      context.save();
      context.strokeStyle = '#e5484d';
      context.fillStyle = 'rgba(229, 72, 77, .08)';
      context.lineWidth = 2;
      context.fillRect(min.x - 3, min.y - 3, max.x - min.x + 6, max.y - min.y + 6);
      context.strokeRect(min.x - 3, min.y - 3, max.x - min.x + 6, max.y - min.y + 6);
      context.restore();
    }
    for (const particle of this.particles) {
      const progress = particle.age / 350;
      context.save();
      context.globalAlpha = 1 - progress;
      context.strokeStyle = particle.color;
      context.lineWidth = 1.5;
      context.beginPath();
      context.arc(particle.x, particle.y, particle.radius * (0.55 + progress * 0.55), 0, Math.PI * 2);
      context.stroke();
      context.restore();
    }
  }

  private save() {
    if (this.gameOver || this.drops === 0) return;
    const saved: SavedGame = {
      version: 2,
      rotationMode: this.rotationMode,
      chain: this.chain.map(item => item.provider_id),
      score: this.score,
      currentLevel: this.currentLevel,
      nextLevel: this.nextLevel,
      drops: this.drops,
      highestLevel: this.highestLevel,
      pieces: [...this.pieces].map(piece => ({
        level: piece.game.level,
        x: piece.position.x,
        y: piece.position.y,
        angle: piece.angle,
        vx: piece.velocity.x,
        vy: piece.velocity.y,
        va: piece.angularVelocity,
        age: Math.round(this.gameTime - piece.game.bornAt),
      })),
    };
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(saved)); } catch { /* Storage is optional. */ }
  }

  private restore() {
    const saved = this.readJson(SAVE_KEY) as SavedGame | null;
    // A save may reorder the current chain, but not bring in logos that are no longer part of it.
    const known = new Set(this.chain.map(item => item.provider_id));
    const levels = this.chain.length;
    if (!saved || saved.version !== 2 || saved.rotationMode !== this.rotationMode) return false;
    if (!Array.isArray(saved.chain) || saved.chain.length !== levels || new Set(saved.chain).size !== levels || !saved.chain.every(id => known.has(id))) return false;
    if (!Array.isArray(saved.pieces) || ![saved.score, saved.drops].every(Number.isFinite)) return false;
    if (![saved.currentLevel, saved.nextLevel, saved.highestLevel].every(level => isLevel(level, levels))) return false;
    this.chain = saved.chain.map(id => this.selection.find(item => item.provider_id === id)!);
    this.score = saved.score;
    this.currentLevel = saved.currentLevel;
    this.nextLevel = saved.nextLevel;
    this.drops = saved.drops;
    this.highestLevel = saved.highestLevel;
    for (const piece of saved.pieces) {
      // Skip a broken piece (JSON stores NaN as null) rather than losing the whole run.
      if (!piece || !isLevel(piece.level, levels) || ![piece.x, piece.y, piece.angle, piece.vx, piece.vy, piece.va, piece.age].every(Number.isFinite)) continue;
      const body = this.createPiece(piece.level, piece.x, piece.y);
      Body.setAngle(body, piece.angle);
      Body.setVelocity(body, { x: piece.vx, y: piece.vy });
      Body.setAngularVelocity(body, piece.va);
      body.game.bornAt = this.gameTime - piece.age;
      body.game.settled = true;
    }
    return true;
  }

  private snapshot(): GameSnapshot {
    return {
      score: this.score,
      best: this.best,
      currentLevel: this.currentLevel,
      nextLevel: this.nextLevel,
      drops: this.drops,
      gameOver: this.gameOverShown,
      gameOverReason: this.gameOverReason,
      rotationMode: this.rotationMode,
      highestLevel: this.highestLevel,
      pieceCount: this.pieces.size,
    };
  }

  reset() {
    this.runId += 1;
    for (const piece of [...this.pieces]) this.removePiece(piece);
    this.pendingMerges = [];
    this.trappedContacts.clear();
    this.embeddedSince.clear();
    this.particles.length = 0;
    this.activeDrop = null;
    this.queuedDrops.length = 0;
    this.score = 0;
    this.drops = 0;
    this.highestLevel = 0;
    this.gameTime = 0;
    this.gameOver = false;
    this.gameOverShown = false;
    this.gameOverReason = null;
    this.failedPiece = null;
    this.accumulator = 0;
    this.allSettledSince = null;
    this.finalCheckSince = null;
    this.currentLevel = this.randomLevel();
    this.nextLevel = this.randomLevel();
    try { localStorage.removeItem(SAVE_KEY); } catch { /* Storage is optional. */ }
    this.callbacks.onUpdate(this.snapshot(), this.chain);
  }

  setChainOrder(order: string[]) {
    const main = this.selection.filter(item => item.role === 'main');
    const mainById = new Map(main.map(item => [item.provider_id, item]));
    if (order.length !== main.length || new Set(order).size !== main.length || !order.every(id => mainById.has(id))) return;
    this.chain = order.map(id => mainById.get(id)!);
    try { localStorage.setItem(ORDER_KEY, JSON.stringify(order)); } catch { /* Storage is optional. */ }
    this.reset();
  }

  resetChainOrder() {
    try { localStorage.removeItem(ORDER_KEY); } catch { /* Storage is optional. */ }
    this.buildChain();
    this.reset();
  }

  setRotationMode(enabled: boolean) {
    this.rotationMode = enabled;
    const settings = (this.readJson(SETTINGS_KEY) as { muted?: boolean } | null) ?? {};
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...settings, rotationMode: enabled })); } catch { /* Storage is optional. */ }
    this.buildChain();
    this.reset();
  }

  setCurrentLevelForDebug(level: number) {
    if (!this.debugEnabled || level < 0 || level >= this.chain.length) return;
    this.currentLevel = level;
    this.callbacks.onUpdate(this.snapshot(), this.chain);
  }

  unlockAudio() {
    if (this.muted) return;
    this.audioContext ??= new AudioContext();
    if (this.audioContext.state === 'suspended') void this.audioContext.resume();
  }

  toggleMute() {
    this.muted = !this.muted;
    const settings = (this.readJson(SETTINGS_KEY) as { rotationMode?: boolean } | null) ?? {};
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...settings, muted: this.muted })); } catch { /* Storage is optional. */ }
    return this.muted;
  }

  clearDataForDebug() {
    if (!this.debugEnabled) return;
    try {
      localStorage.removeItem(SAVE_KEY);
      localStorage.removeItem(BEST_KEY);
      localStorage.removeItem(SETTINGS_KEY);
      localStorage.removeItem(ORDER_KEY);
    } catch { /* Storage is optional. */ }
    this.best = 0;
    this.muted = false;
    this.rotationMode = false;
    this.buildChain();
    this.reset();
  }

  isMuted() {
    return this.muted;
  }

  private playSound(kind: 'drop' | 'merge' | 'final', level: number) {
    if (this.muted) return;
    this.unlockAudio();
    const audio = this.audioContext;
    if (!audio) return;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    const now = audio.currentTime;
    oscillator.type = kind === 'drop' ? 'sine' : 'triangle';
    oscillator.frequency.setValueAtTime(kind === 'drop' ? 190 : 300 + level * 38, now);
    if (kind !== 'drop') oscillator.frequency.exponentialRampToValueAtTime(460 + level * 45, now + 0.12);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(kind === 'final' ? 0.12 : 0.07, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + (kind === 'final' ? 0.42 : 0.18));
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start(now);
    oscillator.stop(now + (kind === 'final' ? 0.44 : 0.2));
  }
}
