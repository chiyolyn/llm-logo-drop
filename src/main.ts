import selection from '../asset-selection.json';
import { loadAssets } from './assets';
import Sortable from 'sortablejs';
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
  lab?.style.setProperty('background-image', `url('background-${background}.webp')`);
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

// game.ts focuses the canvas on every pointerdown, which browsers also treat as :focus-visible,
// so the canvas only shows its ring after Tab was used.
window.addEventListener('keydown', event => {
  if (event.key === 'Tab') document.documentElement.toggleAttribute('data-tab-focus', true);
}, true);
window.addEventListener('pointerdown', event => {
  document.documentElement.removeAttribute('data-tab-focus');
  if (event.target instanceof Element && !event.target.closest('.help-dialog')) window.getSelection()?.removeAllRanges();
}, true);

const gameCanvas = byId<HTMLCanvasElement>('game-canvas');
const gameReceiver = gameCanvas.closest<HTMLElement>('.receiver')!;
const shakeButton = byId<HTMLButtonElement>('shake');
const shakeCount = byId('shake-count');
const crazyShakeButton = byId<HTMLButtonElement>('crazy-shake');
const crazyStart = byId<HTMLButtonElement>('crazy-start');
const crazyMobileButton = byId<HTMLButtonElement>('crazy-mobile');
crazyMobileButton.hidden = !debugEnabled;
function updateShake(snapshot: GameSnapshot) {
  const seconds = Math.ceil(snapshot.shakeCooldown / 1000);
  shakeCount.textContent = String(snapshot.shakesLeft);
  shakeButton.disabled = !snapshot.shakeAvailable;
  crazyShakeButton.disabled = !snapshot.crazyAvailable;
  crazyMobileButton.disabled = !snapshot.crazyAvailable;
  crazyShakeButton.hidden = !debugEnabled || !snapshot.crazyUnlocked;
  crazyMobileButton.hidden = !debugEnabled || !snapshot.crazyUnlocked;
  const label = snapshot.shaking ? t('shakeInProgress') : seconds > 0 ? t('shakeCooldown', { seconds }) : t('shake', { count: snapshot.shakesLeft });
  shakeButton.setAttribute('aria-label', label);
  shakeButton.title = label;
}
/** Focuses the panel, not a button, so a player still tapping Space does not restart by accident. */
function focusGameOver() {
  if (document.activeElement === gameCanvas || document.activeElement === document.body) gameOver.focus({ preventScroll: true });
}
let gameOverDismissed = false;
function closeGameOver() {
  gameOverDismissed = true;
  gameOver.hidden = true;
  gameCanvas.focus({ preventScroll: true });
}
gameOver.addEventListener('keydown', event => { if (event.key === 'Escape') closeGameOver(); });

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
function requestConfirm(title: string, message: string, acceptLabel: string, cancelLabel = t('cancel')): Promise<boolean> {
  byId('confirm-title').textContent = title;
  byId('confirm-message').textContent = message;
  byId('confirm-accept').textContent = acceptLabel;
  byId('confirm-cancel').textContent = cancelLabel;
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
  chainSortable ??= setupChainSortable();
  chainSortable.option('disabled', !chainEditing);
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

let chainDragging = false;
let chainSortable: Sortable | undefined;

/** Current visual order of the chain icons, as edited by SortableJS. */
function readChainOrderFromDom() {
  const byId = new Map(editChain.map(item => [item.provider_id, item]));
  return [...chainElement.querySelectorAll<HTMLElement>('.chain-item')]
    .map(element => byId.get(element.dataset.providerId!))
    .filter((item): item is SelectionItem => !!item);
}

function setupChainSortable() {
  return Sortable.create(chainElement, {
    disabled: true,
    draggable: '.chain-item',
    animation: 180,
    easing: 'cubic-bezier(.22, 1, .36, 1)',
    // Custom fallback ghost behaves the same on desktop and iOS Safari, and never triggers native drag images.
    forceFallback: true,
    // Ghost lives on <body> (unscaled), so pointer deltas map 1:1; its start position is corrected in onStart.
    fallbackOnBody: true,
    fallbackTolerance: 4,
    ghostClass: 'is-drag-placeholder',
    chosenClass: 'is-chosen',
    dragClass: 'chain-drag-ghost',
    onStart: event => {
      chainDragging = true;
      // SortableJS misplaces the ghost when an ancestor is scaled (.game-layout uses scale(1.05) on wide screens):
      // pin it over the grabbed icon's on-screen rect so it starts exactly under the pointer.
      const ghost = document.querySelector<HTMLElement>('.chain-drag-ghost');
      if (!ghost) return;
      const bounds = event.item.getBoundingClientRect();
      Object.assign(ghost.style, {
        left: `${bounds.left}px`, top: `${bounds.top}px`, width: `${bounds.width}px`, height: `${bounds.height}px`,
      });
    },
    onChange: event => {
      updateChainMetadata(readChainOrderFromDom());
      const ghost = document.querySelector<HTMLElement>('.chain-drag-ghost');
      if (ghost) ghost.dataset.level = event.item.dataset.level;
    },
    onEnd: () => {
      chainDragging = false;
      editChain = readChainOrderFromDom();
      // The DOM already shows the new order; record it so the next render does not rebuild the icons.
      chainKey = chainOrderKey(editChain);
      updateChainMetadata(editChain);
    },
  });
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
      image.src = `logos/${item.provider_id}.png`;
      image.alt = item.name;
      image.draggable = false;
      element.append(image);
      element.addEventListener('dragstart', event => event.preventDefault());
      return element;
    }));
  }
}

const loadError = byId('load-error');
const loadErrorMessage = byId('load-error-message');
const loadRetry = byId<HTMLButtonElement>('load-retry');
function setLoadErrorMessage(key: string) {
  loadErrorMessage.dataset.i18n = key; // keeps it translated when the language changes
  loadErrorMessage.textContent = t(key);
}

async function start() {
  let assetsReady = false;
  try {
    const assets = await loadAssets(defaultChain.map(item => item.provider_id));
    assetsReady = true;
    loadError.hidden = true;
    let game: LogoGame;
    let lastSnapshot: GameSnapshot | null = null;
    let lastChain: SelectionItem[] = [];
    const update = (snapshot: GameSnapshot, chain: SelectionItem[]) => {
      lastSnapshot = snapshot;
      lastChain = chain;
      byId('score').textContent = snapshot.score.toLocaleString();
      byId('best').textContent = snapshot.best.toLocaleString();
      const next = chain[snapshot.nextLevel];
      nextIcon.src = `logos/${next.provider_id}.png`;
      nextIcon.alt = next.name;
      nextName.textContent = next.name;
      nextModel.textContent = next.model;
      byId('status').textContent = snapshot.gameOver
        ? debugEnabled && snapshot.gameOverReason ? snapshot.gameOverReason : t('gameComplete')
        : ''; // a live region: stay quiet during play
      if (!snapshot.gameOver) gameOverDismissed = false;
      gameOver.hidden = !snapshot.gameOver || gameOverDismissed;
      byId('final-score').textContent = snapshot.score.toLocaleString();
      byId('final-level').textContent = String(snapshot.highestLevel + 1);
      updateShake(snapshot);
      if (!chainDragging) renderChain(snapshot, chainEditing ? editChain : chain);
      updateChainActions();
    };
    game = new LogoGame(gameCanvas, assets, selection as AssetSelection, {
      onUpdate: update,
      onGameOver: snapshot => {
        byId('final-score').textContent = snapshot.score.toLocaleString();
        byId('final-level').textContent = String(snapshot.highestLevel + 1);
        gameOver.hidden = false;
        focusGameOver();
      },
      onRequestRestart: () => {
        void requestConfirm(t('restartTitle'), t('restartConfirm'), t('restart')).then(confirmed => {
          if (confirmed) game.reset();
        });
      },
      onAim: x => {
        document.getElementById('drop-nozzle')?.style.setProperty('--nozzle-x', `${x / 330 * 100}%`);
      },
      onShake: (x, angle, y = 0, covered = false, waiting = false) => {
        crazyStart.hidden = !waiting;
        gameReceiver.classList.toggle('is-covered', covered);
        gameReceiver.style.transformOrigin = covered ? '50% 50%' : '50% 100%';
        if (x === 0 && angle === 0 && y === 0) gameReceiver.style.removeProperty('transform');
        else gameReceiver.style.transform = `translate(${x}px, ${y}px) rotate(${angle}deg)`;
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
    const runWithMotionConsent = async (action: () => void) => {
      const touchDevice = window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
      if (!touchDevice || game.hasMotionPreference()) {
        action();
        return;
      }
      const enableMotion = await requestConfirm(t('motionTitle'), t('motionMessage'), t('motionEnable'), t('motionButtonOnly'));
      game.setMotionPreference(enableMotion ? 'enabled' : 'button');
      action();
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
      chainKey = ''; // drop any order SortableJS left in the DOM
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
    shakeButton.addEventListener('click', () => { void runWithMotionConsent(() => game.requestShake()); });
    crazyShakeButton.addEventListener('click', () => { void runWithMotionConsent(() => game.requestCrazyShake()); });
    crazyStart.addEventListener('click', () => game.startCrazyRotation());
    crazyMobileButton.addEventListener('click', () => { void runWithMotionConsent(() => game.requestCrazyShake()); });
    byId('game-over-restart').addEventListener('click', () => {
      game.reset();
      gameCanvas.focus({ preventScroll: true });
    });
    byId('game-over-close').addEventListener('click', closeGameOver);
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
      const params = new URLSearchParams(location.search);
      if (params.has('reset')) {
        game.reset();
        game.resetMotionPreferenceForDebug();
        updateMute();
        params.delete('reset');
        const url = new URL(location.href);
        url.search = params.toString();
        window.history.replaceState(null, '', url);
      }
      debugLevel.addEventListener('change', () => game.setCurrentLevelForDebug(Number(debugLevel.value)));
      byId('clear-data').addEventListener('click', () => {
        game.clearDataForDebug();
        updateMute();
      });
      byId('status').textContent = t('debugStatus');
    }

  } catch (error) {
    console.error(error);
    byId('status').textContent = '';
    const retried = loadRetry.disabled;
    loadRetry.disabled = false;
    setLoadErrorMessage('loadingErrorHint');
    if (assetsReady && error instanceof Error) {
      delete loadErrorMessage.dataset.i18n;
      loadErrorMessage.textContent = error.message;
    }
    loadError.hidden = false;
    if (retried) loadRetry.focus();
    loadRetry.onclick = () => {
      // Nothing is bound before the assets arrive, so a failed download retries in place; later failures need a fresh page.
      if (assetsReady) return location.reload();
      loadRetry.disabled = true;
      setLoadErrorMessage('statusLoading');
      void start();
    };
  }
}

void start();
