import { applyLanguage, bindLanguage, t } from './i18n';
import type { ColliderAsset } from './types';

const reviewKey = 'llm-logo-drop-collider-review-v1';
const readReviews = (): Record<string, string> => {
  try { return JSON.parse(localStorage.getItem(reviewKey) ?? '{}'); }
  catch { return {}; }
};
const reviews = readReviews();
const response = await fetch('/colliders.json');
const data = await response.json() as { assets: ColliderAsset[] };
const grid = document.getElementById('grid') as HTMLElement;
const progress = document.getElementById('progress') as HTMLElement;

function updateProgress() {
  const reviewed = data.assets.filter(asset => reviews[asset.reviewKey]).length;
  progress.textContent = t('reviewProgress', { reviewed, total: data.assets.length });
}

function makeButton(label: string, className = '') {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.className = className;
  return button;
}

function buildGrid() {
  applyLanguage();
  document.title = t('reviewPageTitle');
  grid.replaceChildren();
  for (const asset of data.assets) {
    const card = document.createElement('section');
    card.className = 'card';
    const corners = [
      [asset.image.x, asset.image.y],
      [asset.image.x + asset.image.width, asset.image.y],
      [asset.image.x, asset.image.y + asset.image.height],
      [asset.image.x + asset.image.width, asset.image.y + asset.image.height],
    ];
    const extent = Math.max(...corners.map(([x, y]) => Math.hypot(x, y))) * 1.12;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', `${-extent} ${-extent} ${extent * 2} ${extent * 2}`);
    svg.setAttribute('class', 'stage');
    svg.dataset.mode = 'overlay';
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', t('reviewAria', { name: asset.name }));
    const rotated = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    const image = document.createElementNS('http://www.w3.org/2000/svg', 'image');
    image.setAttribute('href', asset.visual);
    image.setAttribute('x', String(asset.image.x));
    image.setAttribute('y', String(asset.image.y));
    image.setAttribute('width', String(asset.image.width));
    image.setAttribute('height', String(asset.image.height));
    rotated.append(image);
    for (const part of asset.parts) {
      const polygon = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
      polygon.setAttribute('points', part.map(point => point.join(',')).join(' '));
      polygon.setAttribute('class', 'collider');
      rotated.append(polygon);
    }
    for (const outline of asset.outlines) {
      const polygon = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
      polygon.setAttribute('points', outline.map(point => point.join(',')).join(' '));
      polygon.setAttribute('class', 'outline');
      rotated.append(polygon);
    }
    const centre = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    centre.setAttribute('r', String(extent * 0.008));
    centre.setAttribute('class', 'centre');
    svg.append(rotated, centre);

    const meta = document.createElement('div');
    meta.className = 'meta';
    const titleRow = document.createElement('div');
    titleRow.className = 'title-row';
    const name = document.createElement('strong');
    name.textContent = asset.name;
    const reviewState = document.createElement('span');
    reviewState.className = 'review-state';
    titleRow.append(name, reviewState);
    const stats = document.createElement('span');
    stats.className = 'stats';
    stats.textContent = `${t('colliderStats', { parts: asset.parts.length, vertices: asset.vertexCount, padding: asset.padding })}${asset.fillOpenGaps ? ` · ${t('openGaps')}` : ''}`;
    const controls = document.createElement('div');
    controls.className = 'controls';
    const modeButtons: HTMLButtonElement[] = [];
    for (const [mode, label] of [['overlay', 'overlay'], ['original', 'original'], ['lines', 'lines']]) {
      const button = makeButton(t(label), mode === 'overlay' ? 'is-active' : '');
      button.addEventListener('click', () => {
        svg.dataset.mode = mode;
        modeButtons.forEach(item => item.classList.toggle('is-active', item === button));
      });
      modeButtons.push(button);
      controls.append(button);
    }
    for (const angle of [0, 90, 180, 270]) {
      const button = makeButton(`${angle}°`, angle === 0 ? 'is-active' : '');
      button.dataset.angle = String(angle);
      button.addEventListener('click', () => {
        rotated.setAttribute('transform', `rotate(${angle})`);
        [...controls.querySelectorAll('[data-angle]')].forEach(item => item.classList.toggle('is-active', item === button));
      });
      controls.append(button);
    }
    const reviewControls = document.createElement('div');
    reviewControls.className = 'controls review-controls';
    const reviewButtons: HTMLButtonElement[] = [];
    const renderReview = () => {
      const state = reviews[asset.reviewKey];
      reviewState.textContent = t(state === 'approved' ? 'approved' : state === 'needs-work' ? 'needsWork' : 'notReviewed');
      card.classList.toggle('is-approved', state === 'approved');
      card.classList.toggle('needs-work', state === 'needs-work');
      reviewButtons.forEach(button => button.classList.toggle('is-active', button.dataset.review === state));
    };
    for (const [state, label] of [['approved', 'approved'], ['needs-work', 'needsWork']]) {
      const button = makeButton(t(label));
      button.dataset.review = state;
      button.addEventListener('click', () => {
        if (reviews[asset.reviewKey] === state) delete reviews[asset.reviewKey];
        else reviews[asset.reviewKey] = state;
        try { localStorage.setItem(reviewKey, JSON.stringify(reviews)); } catch {}
        renderReview();
        updateProgress();
      });
      reviewButtons.push(button);
      reviewControls.append(button);
    }
    renderReview();
    meta.append(titleRow, stats, controls, reviewControls);
    card.append(svg, meta);
    grid.append(card);
  }
  updateProgress();
}

applyLanguage();
document.title = t('reviewPageTitle');
bindLanguage(buildGrid);
buildGrid();
