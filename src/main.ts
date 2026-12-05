import selection from '../asset-selection.json';
import { loadAssets } from './assets';
import { LogoGame } from './game';
import type { AssetSelection, GameSnapshot, SelectionItem } from './types';
import { applyLanguage, bindLanguage, t } from './i18n';

const byId = <T extends HTMLElement>(id: string) => {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing element #${id}`);
  return element as T;
};

const nextIcon = byId<HTMLImageElement>('next-icon');
const nextName = byId('next-name');
const nextModel = byId('next-model');
const chainElement = byId('chain');
const muteButton = byId<HTMLButtonElement>('mute');
const gameOver = byId('game-over');
const debugPanel = byId('debug-panel');
const debugLevel = byId<HTMLSelectElement>('debug-level');
const debugEnabled = new URLSearchParams(location.search).has('debug');
const isClamp = document.documentElement.dataset.gameVariant === 'clamp';
let chainKey = '';
let refresh: (() => void) | undefined;

applyLanguage();
document.title = t(isClamp ? 'clampPageTitle' : 'pageTitle');
bindLanguage(() => refresh?.());

const surfaceMode = new URLSearchParams(location.search).get('surface') === 'beaker' ? 'beaker' : 'panel';
document.querySelector<HTMLElement>('.app-shell')?.setAttribute('data-surface', surfaceMode);

const backgroundButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-background]')];
let currentBackground = 'line';
function setBackground(mode: string) {
  const background = mode === 'watercolor' ? 'watercolor' : 'line';
  currentBackground = background;
  const lab = document.querySelector<HTMLElement>('.lab');
  lab?.classList.add('has-image');
  lab?.style.setProperty('background-image', `url('/background-${background}.webp')`);
  for (const button of backgroundButtons) {
    const active = button.dataset.background === background;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  }
  const url = new URL(location.href);
  url.searchParams.set('bg', background);
  window.history.replaceState(null, '', url);
}
setBackground(new URLSearchParams(location.search).get('bg') ?? 'line');
for (const button of backgroundButtons) {
  button.addEventListener('click', () => setBackground(currentBackground === 'watercolor' ? 'line' : 'watercolor'));
}

const helpDialog = byId<HTMLDialogElement>('help-dialog');
byId('info-toggle').addEventListener('click', () => helpDialog.showModal());
byId('help-close').addEventListener('click', () => helpDialog.close());
helpDialog.addEventListener('click', event => {
  if (event.target !== helpDialog) return;
  const bounds = helpDialog.getBoundingClientRect();
  if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) helpDialog.close();
});

const confirmDialog = byId<HTMLDialogElement>('confirm-dialog');
const chainEditDialog = byId<HTMLDialogElement>('chain-edit-dialog');
chainEditDialog.addEventListener('click', event => {
  if (event.target !== chainEditDialog) return;
  const bounds = chainEditDialog.getBoundingClientRect();
  if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) chainEditDialog.close('continue');
});
function requestConfirm(title: string, message: string, acceptLabel: string): Promise<boolean> {
  byId('confirm-title').textContent = title;
  byId('confirm-message').textContent = message;
  byId('confirm-accept').textContent = acceptLabel;
  confirmDialog.returnValue = 'cancel';
  confirmDialog.showModal();
  return new Promise(resolve => {
    confirmDialog.addEventListener('close', () => resolve(confirmDialog.returnValue === 'confirm'), { once: true });
  });
}
confirmDialog.addEventListener('click', event => {
  if (event.target !== confirmDialog) return;
  const bounds = confirmDialog.getBoundingClientRect();
  if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) confirmDialog.close('cancel');
});

let onChainReorder: ((chain: SelectionItem[]) => void) | undefined;
let chainEditing = false;
let editChain: SelectionItem[] = [];
const chainEditButton = byId<HTMLButtonElement>('chain-edit');
const chainResetButton = byId<HTMLButtonElement>('chain-reset');
const chainCancelButton = byId<HTMLButtonElement>('chain-cancel');
const chainNote = byId('chain-note');
const defaultChain = (selection as AssetSelection).selection
  .filter(item => item.role === 'main')
  .sort((a, b) => (a.level ?? 0) - (b.level ?? 0));
const chainOrderKey = (chain: SelectionItem[]) => chain.map(item => item.provider_id).join(',');

function updateChainActions() {
  chainEditButton.textContent = t(chainEditing ? 'chainDone' : 'chainEdit');
  chainResetButton.hidden = chainEditing;
  chainCancelButton.hidden = !chainEditing;
  chainNote.textContent = t(chainEditing ? 'chainEditHint' : 'chainViewHint');
  chainElement.classList.toggle('is-editing', chainEditing);
}

let chainDrag: {
  pointerId: number;
  providerId: string;
  startX: number;
  startY: number;
  moved: boolean;
  insertIndex: number;
  ghost: HTMLElement;
  offsetX: number;
  offsetY: number;
  currentX: number;
  currentY: number;
  frame: number | null;
} | null = null;

function moveChainGhost(event: PointerEvent) {
  const drag = chainDrag;
  if (!drag) return;
  drag.currentX = event.clientX;
  drag.currentY = event.clientY;
  if (drag.frame !== null) return;
  drag.frame = requestAnimationFrame(() => {
    drag.frame = null;
    const x = drag.currentX - drag.offsetX;
    const y = drag.currentY - drag.offsetY;
    drag.ghost.style.transform = `translate3d(${x}px, ${y}px, 0) scale(1.06)`;
  });
}

function clearChainDrag(resetOrder = false) {
  if (chainDrag?.frame !== null && chainDrag?.frame !== undefined) cancelAnimationFrame(chainDrag.frame);
  chainDrag?.ghost.remove();
  chainDrag = null;
  chainElement.querySelectorAll<HTMLElement>('.chain-item').forEach(element => {
    element.classList.remove('is-dragging', 'is-drag-target');
    if (resetOrder) element.style.order = '';
  });
}

function captureChainPositions() {
  const positions = new Map<string, DOMRect>();
  chainElement.querySelectorAll<HTMLElement>('.chain-item').forEach(element => {
    positions.set(element.dataset.providerId!, element.getBoundingClientRect());
  });
  return positions;
}

const chainAnimations = new WeakMap<HTMLElement, Animation>();

function animateChainReorder(positions: Map<string, DOMRect>, exceptProviderId?: string) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  chainElement.querySelectorAll<HTMLElement>('.chain-item').forEach(element => {
    if (element.dataset.providerId === exceptProviderId) return;
    const before = positions.get(element.dataset.providerId!);
    if (!before) return;
    const after = element.getBoundingClientRect();
    const x = before.left - after.left;
    const y = before.top - after.top;
    if (!x && !y) return;
    chainAnimations.get(element)?.cancel();
    const animation = element.animate([
      { transform: `translate(${x}px, ${y}px)` },
      { transform: 'translate(0, 0)' },
    ], { duration: 240, easing: 'cubic-bezier(.22, 1, .36, 1)' });
    chainAnimations.set(element, animation);
    animation.addEventListener('finish', () => {
      if (chainAnimations.get(element) === animation) chainAnimations.delete(element);
    }, { once: true });
  });
}

function updateChainMetadata(chain: SelectionItem[]) {
  const items = new Map(chain.map(item => [item.provider_id, item]));
  const positions = new Map(chain.map((item, index) => [item.provider_id, index]));
  chainElement.querySelectorAll<HTMLElement>('.chain-item').forEach(element => {
    const item = items.get(element.dataset.providerId!);
    const index = positions.get(element.dataset.providerId!);
    if (!item || index === undefined) return;
    element.dataset.level = String(index + 1);
    element.title = `${index + 1}. ${item.name} · ${item.model}`;
  });
}

function renderDebugChain(chain: SelectionItem[]) {
  if (!debugEnabled) return;
  debugLevel.replaceChildren(...chain.map((item, index) => {
    const option = document.createElement('option');
    option.value = String(index);
    option.textContent = `${index + 1}. ${item.name}`;
    return option;
  }));
}

function getChainInsertionIndex(clientX: number, clientY: number, source: HTMLElement) {
  const candidates = [...chainElement.querySelectorAll<HTMLElement>('.chain-item')].filter(element => element !== source);
  if (!candidates.length) return 0;
  for (let index = 0; index < candidates.length; index += 1) {
    const bounds = candidates[index].getBoundingClientRect();
    if (clientY < bounds.top) return index;
    if (clientY <= bounds.bottom && clientX < bounds.left + bounds.width / 2) return index;
  }
  return candidates.length;
}

function previewChainReorder(source: HTMLElement, insertIndex: number) {
  const positions = captureChainPositions();
  const candidates = [...chainElement.querySelectorAll<HTMLElement>('.chain-item')].filter(element => element !== source);
  const movedItem = editChain.find(item => item.provider_id === source.dataset.providerId)!;
  editChain = editChain.filter(item => item.provider_id !== movedItem.provider_id);
  editChain.splice(insertIndex, 0, movedItem);
  candidates.forEach((element, index) => { element.style.order = String(index); });
  source.style.order = String(insertIndex);
  animateChainReorder(positions, source.dataset.providerId);
  updateChainMetadata(editChain);
}

function renderChain(_snapshot: GameSnapshot, chain: SelectionItem[]) {
  const key = chain.map(item => item.provider_id).join(',');
  if (key !== chainKey) {
    chainKey = key;
    renderDebugChain(chain);
    chainElement.replaceChildren(...chain.map((item, index) => {
      const element = document.createElement('div');
      element.className = 'chain-item';
      element.dataset.level = String(index + 1);
      element.dataset.providerId = item.provider_id;
      element.title = `${index + 1}. ${item.name} · ${item.model}`;
      const image = document.createElement('img');
      image.src = `/logos/${item.provider_id}.png`;
      image.alt = item.name;
      image.draggable = false;
      element.append(image);
      element.addEventListener('pointerdown', event => {
        if (!chainEditing || event.button !== 0) return;
        event.preventDefault();
        const bounds = element.getBoundingClientRect();
        const ghost = element.cloneNode(true) as HTMLElement;
        ghost.classList.add('chain-drag-ghost');
        ghost.style.width = `${bounds.width}px`;
        ghost.style.height = `${bounds.height}px`;
        document.body.append(ghost);
        chainDrag = {
          pointerId: event.pointerId,
          providerId: item.provider_id,
          startX: event.clientX,
          startY: event.clientY,
          moved: false,
          insertIndex: chain.findIndex(entry => entry.provider_id === item.provider_id),
          ghost,
          offsetX: event.clientX - bounds.left,
          offsetY: event.clientY - bounds.top,
          currentX: event.clientX,
          currentY: event.clientY,
          frame: null,
        };
        moveChainGhost(event);
        element.setPointerCapture(event.pointerId);
      });
      element.addEventListener('pointermove', event => {
        const drag = chainDrag;
        if (!drag || drag.pointerId !== event.pointerId) return;
        if (!drag.moved && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 5) return;
        if (!drag.moved) {
          drag.moved = true;
          drag.ghost.classList.add('is-visible');
          element.classList.add('is-dragging');
        }
        event.preventDefault();
        moveChainGhost(event);
        const insertIndex = getChainInsertionIndex(event.clientX, event.clientY, element);
        if (insertIndex !== drag.insertIndex) {
          previewChainReorder(element, insertIndex);
          drag.insertIndex = insertIndex;
        }
      });
      element.addEventListener('pointerup', event => {
        const drag = chainDrag;
        if (!drag || drag.pointerId !== event.pointerId) return;
        const fromIndex = chain.findIndex(entry => entry.provider_id === drag.providerId);
        const toIndex = drag.insertIndex;
        const moved = drag.moved;
        if (element.hasPointerCapture(event.pointerId)) element.releasePointerCapture(event.pointerId);
        clearChainDrag();
        if (!moved || fromIndex < 0 || fromIndex === toIndex) return;
        const reordered = chain.filter(entry => entry.provider_id !== drag.providerId);
        reordered.splice(toIndex, 0, chain[fromIndex]);
        onChainReorder?.(reordered);
      });
      element.addEventListener('pointercancel', () => {
        const originalOrder = [...chain];
        clearChainDrag(true);
        onChainReorder?.(originalOrder);
      });
      element.addEventListener('dragstart', event => event.preventDefault());
      return element;
    }));
  }
}

async function start() {
  try {
    const assets = await loadAssets();
    let game: LogoGame;
    let lastSnapshot: GameSnapshot | null = null;
    let lastChain: SelectionItem[] = [];
    const update = (snapshot: GameSnapshot, chain: SelectionItem[]) => {
      lastSnapshot = snapshot;
      lastChain = chain;
      byId('score').textContent = snapshot.score.toLocaleString();
      byId('best').textContent = snapshot.best.toLocaleString();
      const next = chain[snapshot.nextLevel];
      nextIcon.src = `/logos/${next.provider_id}.png`;
      nextIcon.alt = next.name;
      nextName.textContent = next.name;
      nextModel.textContent = next.model;
      byId('status').textContent = snapshot.gameOver
        ? debugEnabled && snapshot.gameOverReason ? snapshot.gameOverReason : t('gameComplete')
        : t('currentStatus', { name: chain[snapshot.currentLevel].name, count: snapshot.pieceCount });
      gameOver.hidden = !snapshot.gameOver;
      byId('final-score').textContent = snapshot.score.toLocaleString();
      byId('final-level').textContent = String(snapshot.highestLevel + 1);
      if (!chainDrag) renderChain(snapshot, chainEditing ? editChain : chain);
      updateChainActions();
    };
    game = new LogoGame(byId<HTMLCanvasElement>('game-canvas'), assets, selection as AssetSelection, {
      onUpdate: update,
      onGameOver: snapshot => {
        byId('final-score').textContent = snapshot.score.toLocaleString();
        byId('final-level').textContent = String(snapshot.highestLevel + 1);
        gameOver.hidden = false;
      },
      onRequestRestart: () => {
        void requestConfirm(t('restartTitle'), t('restartConfirm'), t('restart')).then(confirmed => {
          if (confirmed) game.reset();
        });
      },
      onAim: x => {
        byId('drop-nozzle').style.setProperty('--nozzle-x', `${x / 330 * 100}%`);
      },
      onDropBlocked: () => {
        if (!chainEditing) return false;
        if (!chainEditDialog.open) {
          chainEditDialog.returnValue = 'continue';
          chainEditDialog.showModal();
        }
        return true;
      },
    });
    onChainReorder = reordered => {
      if (!chainEditing || !lastSnapshot) return;
      const positions = captureChainPositions();
      editChain = reordered;
      renderChain(lastSnapshot, editChain);
      animateChainReorder(positions);
    };
    chainEditButton.addEventListener('click', () => {
      if (!lastSnapshot) return;
      if (!chainEditing) {
        editChain = [...lastChain];
        chainEditing = true;
        renderChain(lastSnapshot, editChain);
        updateChainActions();
        return;
      }
      if (chainOrderKey(editChain) === chainOrderKey(lastChain)) {
        chainEditing = false;
        renderChain(lastSnapshot, lastChain);
        updateChainActions();
        return;
      }
      void requestConfirm(t('chainReorderTitle'), t('chainReorderConfirm'), t('chainReorderAccept')).then(confirmed => {
        if (!confirmed) return;
        chainEditing = false;
        game.setChainOrder(editChain.map(item => item.provider_id));
        updateChainActions();
      });
    });
    const cancelChainEdit = () => {
      if (!lastSnapshot) return;
      chainEditing = false;
      clearChainDrag(true);
      renderChain(lastSnapshot, lastChain);
      updateChainActions();
    };
    const saveChainEdit = () => {
      if (!lastSnapshot) return;
      chainEditing = false;
      if (chainOrderKey(editChain) === chainOrderKey(lastChain)) renderChain(lastSnapshot, lastChain);
      else game.setChainOrder(editChain.map(item => item.provider_id));
      updateChainActions();
    };
    chainCancelButton.addEventListener('click', cancelChainEdit);
    chainEditDialog.addEventListener('close', () => {
      if (chainEditDialog.returnValue === 'save') saveChainEdit();
      else if (chainEditDialog.returnValue === 'discard') cancelChainEdit();
    });
    chainResetButton.addEventListener('click', () => {
      if (!lastSnapshot || chainOrderKey(lastChain) === chainOrderKey(defaultChain)) return;
      void requestConfirm(t('chainResetTitle'), t('chainResetConfirm'), t('chainResetDefault')).then(confirmed => {
        if (confirmed) game.resetChainOrder();
      });
    });
    if (debugEnabled) Object.assign(window, { __logoGame: game });
    const restart = () => {
      void requestConfirm(t('restartTitle'), t('restartConfirm'), t('restart')).then(confirmed => {
        if (confirmed) game.reset();
      });
    };
    byId('restart').addEventListener('click', restart);
    byId('game-over-restart').addEventListener('click', () => game.reset());
    byId('game-over-close').addEventListener('click', () => { gameOver.hidden = true; });
    const updateMute = () => {
      const muted = game.isMuted();
      const label = t(muted ? 'muteOff' : 'muteOn');
      muteButton.dataset.muted = String(muted);
      muteButton.setAttribute('aria-label', label);
      muteButton.setAttribute('aria-pressed', String(!muted));
      muteButton.title = label;
      byId('restart').title = t('restart');
    };
    updateMute();
    muteButton.addEventListener('click', () => { game.toggleMute(); updateMute(); });
    refresh = () => {
      applyLanguage();
      document.title = t(isClamp ? 'clampPageTitle' : 'pageTitle');
      if (lastSnapshot) update(lastSnapshot, lastChain);
      updateMute();
    };

    if (debugEnabled) {
      debugPanel.hidden = false;
      debugLevel.addEventListener('change', () => game.setCurrentLevelForDebug(Number(debugLevel.value)));
      byId('clear-data').addEventListener('click', () => {
        game.clearDataForDebug();
        updateMute();
      });
      byId('status').textContent = t('debugStatus');
    }

  } catch (error) {
    console.error(error);
    byId('status').textContent = error instanceof Error ? error.message : t('loadingError');
  }
}

void start();
