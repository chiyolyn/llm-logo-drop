import { Bodies, Body, Common, Composite, Engine, Vertices } from 'matter-js';
import type { Body as MatterBody } from 'matter-js';
import decomp from 'poly-decomp';
import selection from '../asset-selection.json';
import { loadAssets } from './assets';
import type { ColliderAsset, LoadedAssets } from './types';
import { applyLanguage, bindLanguage, t } from './i18n';

const WIDTH = 330;
const HEIGHT = 480;
const STEP = 1000 / 60;
const RADII = [12.2, 16.1, 22.4, 26.3, 33.2, 41.9, 48.3, 59.1, 66.2, 81, 96, 112];

interface SandboxBody extends MatterBody {
  sandboxAssetId: string;
  sandboxRadius: number;
}

Common.setDecomp(decomp);

const canvas = document.getElementById('canvas') as HTMLCanvasElement;
const library = document.getElementById('library') as HTMLElement;
const status = document.getElementById('status') as HTMLElement;
const sizeSelect = document.getElementById('size') as HTMLSelectElement;
const pauseButton = document.getElementById('pause') as HTMLButtonElement;
const clearButton = document.getElementById('clear') as HTMLButtonElement;
const collidersButton = document.getElementById('colliders') as HTMLButtonElement;
const context = canvas.getContext('2d')!;
if (!context) throw new Error(t('canvasError'));

applyLanguage();
document.title = t('sandboxPageTitle');
bindLanguage(refresh);

RADII.forEach((_, index) => {
  const option = document.createElement('option');
  option.value = String(index);
  option.textContent = t('sizeLevel', { level: index + 1 });
  sizeSelect.append(option);
});

const engine = Engine.create({ positionIterations: 10, velocityIterations: 8 });
engine.gravity.y = 1;
engine.enableSleeping = false;
const wallOptions = { isStatic: true, friction: 0.2 / 6, frictionStatic: 0, restitution: 0 };
Composite.add(engine.world, [
  Bodies.rectangle(WIDTH / 2, 580, WIDTH + 400, 200, wallOptions),
  Bodies.rectangle(-100, HEIGHT / 2 - HEIGHT, 200, HEIGHT * 4, wallOptions),
  Bodies.rectangle(WIDTH + 100, HEIGHT / 2 - HEIGHT, 200, HEIGHT * 4, wallOptions),
]);

let assets: LoadedAssets;
let selectedId = 'zai';
let currentX = WIDTH / 2;
let pointerId: number | null = null;
let scale = 1;
let previousFrame = 0;
let accumulator = 0;
let paused = false;
let showColliders = true;
const pieces = new Set<SandboxBody>();
const defaultLevels = new Map(selection.selection.map(item => [item.provider_id, item.role === 'main' ? (item.level ?? 1) - 1 : 5]));

function setBodyMass(body: MatterBody, mass: number) {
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

function createPiece(assetId: string, x: number, y: number): SandboxBody {
  const asset = assets.colliders.get(assetId);
  if (!asset) throw new Error(`缺少 ${assetId} 的碰撞体`);
  const radius = RADII[Number(sizeSelect.value)];
  const options = {
    restitution: 0,
    friction: 0.12 / 6,
    frictionStatic: 0.6 / 6,
    frictionAir: 0.004 / 6,
  };
  const vertices = asset.parts.map(part => part.map(([px, py]) => ({ x: px * radius, y: py * radius })));
  let body: SandboxBody;
  if (vertices.length === 1) {
    body = Bodies.fromVertices(x, y, vertices, options, true) as SandboxBody;
  } else {
    const parts = vertices.map(part => {
      const centre = Vertices.centre(part);
      return Bodies.fromVertices(x + centre.x, y + centre.y, [part], options, true);
    }).filter(part => part && Number.isFinite(part.position.x) && Number.isFinite(part.position.y));
    body = parts.length ? Body.create({ parts, ...options }) as SandboxBody : Bodies.fromVertices(x, y, vertices, options, true) as SandboxBody;
  }
  setBodyMass(body, 2);
  body.sandboxAssetId = assetId;
  body.sandboxRadius = radius;
  Body.setAngularVelocity(body, (Math.random() - 0.5) * 0.08);
  pieces.add(body);
  Composite.add(engine.world, body);
  return body;
}

function clampX(x: number) {
  const asset = assets.colliders.get(selectedId);
  const halfWidth = (asset?.halfWidth ?? 0.5) * RADII[Number(sizeSelect.value)];
  return Math.min(WIDTH - halfWidth - 1, Math.max(halfWidth + 1, x));
}

function toWorldX(clientX: number) {
  const bounds = canvas.getBoundingClientRect();
  return (clientX - bounds.left) / bounds.width * WIDTH;
}

function drop() {
  if (paused) return;
  createPiece(selectedId, clampX(currentX), 56);
  updateStatus();
}

function updateStatus() {
  const asset = assets.colliders.get(selectedId);
  status.textContent = t('sandboxStatus', {
    name: asset?.name ?? selectedId,
    count: pieces.size,
    state: t(paused ? 'sandboxPaused' : 'sandboxPlaying'),
  });
  pauseButton.textContent = t(paused ? 'resume' : 'pause');
  collidersButton.textContent = t(showColliders ? 'collidersOn' : 'collidersOff');
}

function refresh() {
  applyLanguage();
  document.title = t('sandboxPageTitle');
  if (assets) updateStatus();
}

function resize() {
  const bounds = canvas.getBoundingClientRect();
  const pixelRatio = Math.min(devicePixelRatio || 1, 2);
  canvas.width = Math.max(1, Math.round(bounds.width * pixelRatio));
  canvas.height = Math.max(1, Math.round(bounds.height * pixelRatio));
  scale = canvas.width / WIDTH;
}

function drawAsset(assetId: string, x: number, y: number, angle: number, radius: number) {
  const asset = assets.colliders.get(assetId);
  const image = assets.images.get(assetId);
  if (!asset || !image) return;
  context.save();
  context.translate(x, y);
  context.rotate(angle);
  context.drawImage(image, asset.image.x * radius, asset.image.y * radius, asset.image.width * radius, asset.image.height * radius);
  context.restore();
}

function drawOutline(asset: ColliderAsset, x: number, y: number, radius: number) {
  context.save();
  context.translate(x, y);
  context.strokeStyle = '#ff3b6b';
  context.lineWidth = 1 / scale;
  for (const part of asset.parts) {
    context.beginPath();
    part.forEach(([px, py], index) => index ? context.lineTo(px * radius, py * radius) : context.moveTo(px * radius, py * radius));
    context.closePath();
    context.stroke();
  }
  context.restore();
}

function render() {
  context.setTransform(scale, 0, 0, scale, 0, 0);
  context.clearRect(0, 0, WIDTH, HEIGHT);
  const radius = RADII[Number(sizeSelect.value)];
  if (!paused) {
    const x = clampX(currentX);
    context.save();
    context.strokeStyle = 'rgba(45, 140, 255, .42)';
    context.setLineDash([4, 5]);
    context.beginPath();
    context.moveTo(x, 58);
    context.lineTo(x, HEIGHT);
    context.stroke();
    context.restore();
    drawAsset(selectedId, x, 56, 0, radius);
    if (showColliders) {
      const asset = assets.colliders.get(selectedId);
      if (asset) drawOutline(asset, x, 56, radius);
    }
  }
  for (const piece of pieces) {
    drawAsset(piece.sandboxAssetId, piece.position.x, piece.position.y, piece.angle, piece.sandboxRadius);
    if (!showColliders) continue;
    const parts = piece.parts.length > 1 ? piece.parts.slice(1) : [piece];
    context.save();
    context.strokeStyle = '#ff3b6b';
    context.lineWidth = 0.8;
    for (const part of parts) {
      context.beginPath();
      part.vertices.forEach((point, index) => index ? context.lineTo(point.x, point.y) : context.moveTo(point.x, point.y));
      context.closePath();
      context.stroke();
    }
    context.restore();
  }
}

function frame(time: number) {
  if (!previousFrame) previousFrame = time;
  const elapsed = Math.min(time - previousFrame, 100);
  previousFrame = time;
  if (!paused) {
    accumulator += elapsed;
    while (accumulator >= STEP) {
      Engine.update(engine, STEP);
      accumulator -= STEP;
    }
  }
  render();
  requestAnimationFrame(frame);
}

function selectAsset(assetId: string) {
  selectedId = assetId;
  sizeSelect.value = String(defaultLevels.get(assetId) ?? 5);
  for (const button of library.querySelectorAll('.logo-button')) {
    button.classList.toggle('is-selected', (button as HTMLButtonElement).dataset.assetId === assetId);
  }
  updateStatus();
}

canvas.addEventListener('pointermove', event => {
  currentX = clampX(toWorldX(event.clientX));
});
canvas.addEventListener('pointerdown', event => {
  if (paused) return;
  canvas.focus();
  currentX = clampX(toWorldX(event.clientX));
  pointerId = event.pointerId;
  canvas.setPointerCapture(pointerId);
  event.preventDefault();
});
canvas.addEventListener('pointerup', event => {
  if (event.pointerId !== pointerId) return;
  pointerId = null;
  currentX = clampX(toWorldX(event.clientX));
  drop();
});
canvas.addEventListener('pointercancel', () => { pointerId = null; });
new ResizeObserver(resize).observe(canvas);
pauseButton.addEventListener('click', () => {
  paused = !paused;
  updateStatus();
});
clearButton.addEventListener('click', () => {
  for (const piece of pieces) Composite.remove(engine.world, piece);
  pieces.clear();
  updateStatus();
});
collidersButton.addEventListener('click', () => {
  showColliders = !showColliders;
  updateStatus();
});
sizeSelect.addEventListener('change', updateStatus);

async function start() {
  assets = await loadAssets();
  const sortedAssets = [...assets.colliders.values()].sort((a, b) => {
    const levelA = defaultLevels.get(a.id) ?? 99;
    const levelB = defaultLevels.get(b.id) ?? 99;
    return levelA - levelB || a.name.localeCompare(b.name, 'zh-CN');
  });
  for (const asset of sortedAssets) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'logo-button';
    button.dataset.assetId = asset.id;
    button.title = asset.name;
    const image = document.createElement('img');
    image.src = asset.visual;
    image.alt = asset.name;
    const name = document.createElement('span');
    name.textContent = asset.name;
    button.append(image, name);
    button.addEventListener('click', () => selectAsset(asset.id));
    library.append(button);
  }
  selectAsset(selectedId);
  resize();
  requestAnimationFrame(frame);
}

void start().catch(error => {
  console.error(error);
  status.textContent = error instanceof Error ? error.message : '资源装载失败';
});
