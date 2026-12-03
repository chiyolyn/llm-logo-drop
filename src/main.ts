import './style.css';
import selection from '../asset-selection.json';
import { loadAssets } from './assets';
import { LogoGame } from './game';
import type { AssetSelection, GameSnapshot, SelectionItem } from './types';

const byId = <T extends HTMLElement>(id: string) => {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing element #${id}`);
  return element as T;
};

const entry = byId('entry');
const entryStart = byId<HTMLButtonElement>('entry-start');
const nextIcon = byId<HTMLImageElement>('next-icon');
const nextName = byId('next-name');
const nextModel = byId('next-model');
const chainElement = byId('chain');
const modeToggle = byId<HTMLInputElement>('rotation-mode');
const muteButton = byId<HTMLButtonElement>('mute');
const gameOver = byId('game-over');
const debugPanel = byId('debug-panel');
const debugLevel = byId<HTMLSelectElement>('debug-level');
const debugEnabled = new URLSearchParams(location.search).has('debug');
let chainKey = '';

function hideEntry() {
  if (entryStart.disabled) return;
  entry.classList.add('is-hidden');
  entry.setAttribute('aria-hidden', 'true');
}

entryStart.addEventListener('click', hideEntry);
entry.addEventListener('click', event => {
  if (event.target === entry) hideEntry();
});

function renderChain(snapshot: GameSnapshot, chain: SelectionItem[]) {
  const key = chain.map(item => item.provider_id).join(',');
  if (key !== chainKey) {
    chainKey = key;
    if (debugEnabled) {
      debugLevel.replaceChildren(...chain.map((item, index) => {
        const option = document.createElement('option');
        option.value = String(index);
        option.textContent = `${index + 1}. ${item.name}`;
        return option;
      }));
    }
    chainElement.replaceChildren(...chain.map((item, index) => {
      const element = document.createElement('div');
      element.className = 'chain-item';
      element.dataset.level = String(index + 1);
      element.title = `${index + 1}. ${item.name} · ${item.model}`;
      const image = document.createElement('img');
      image.src = `/logos/${item.provider_id}.png`;
      image.alt = item.name;
      element.append(image);
      return element;
    }));
  }
  [...chainElement.children].forEach((element, index) => element.classList.toggle('is-discovered', index <= snapshot.highestLevel));
}

async function start() {
  try {
    const assets = await loadAssets();
    let game: LogoGame;
    const update = (snapshot: GameSnapshot, chain: SelectionItem[]) => {
      byId('score').textContent = snapshot.score.toLocaleString();
      byId('best').textContent = snapshot.best.toLocaleString();
      byId('drops').textContent = `${snapshot.drops} 次投下`;
      byId('piece-count').textContent = `${snapshot.pieceCount} 个模型`;
      const next = chain[snapshot.nextLevel];
      nextIcon.src = `/logos/${next.provider_id}.png`;
      nextIcon.alt = next.name;
      nextName.textContent = next.name;
      nextModel.textContent = next.model;
      byId('status').textContent = snapshot.gameOver
        ? debugEnabled && snapshot.gameOverReason ? snapshot.gameOverReason : '实验完成'
        : `当前：${chain[snapshot.currentLevel].name} · ${snapshot.pieceCount} 个模型在容器中`;
      gameOver.hidden = !snapshot.gameOver;
      byId('final-score').textContent = snapshot.score.toLocaleString();
      byId('final-level').textContent = String(snapshot.highestLevel + 1);
      modeToggle.checked = snapshot.rotationMode;
      renderChain(snapshot, chain);
    };
    game = new LogoGame(byId<HTMLCanvasElement>('game-canvas'), assets, selection as AssetSelection, {
      onUpdate: update,
      onGameOver: snapshot => {
        byId('final-score').textContent = snapshot.score.toLocaleString();
        byId('final-level').textContent = String(snapshot.highestLevel + 1);
        gameOver.hidden = false;
      },
      onRequestRestart: () => {
        if (window.confirm('确定清空当前盘面并重新开始吗？')) game.reset();
      },
      onAim: x => {
        byId('drop-nozzle').style.setProperty('--nozzle-x', `${x / 330 * 100}%`);
      },
    });
    if (debugEnabled) Object.assign(window, { __logoGame: game });
    const restart = () => {
      if (window.confirm('确定清空当前盘面并重新开始吗？')) game.reset();
    };
    byId('restart').addEventListener('click', restart);
    byId('game-over-restart').addEventListener('click', () => game.reset());
    byId('game-over-close').addEventListener('click', () => { gameOver.hidden = true; });
    modeToggle.addEventListener('change', () => game.setRotationMode(modeToggle.checked));
    muteButton.textContent = game.isMuted() ? '声音：关' : '声音：开';
    muteButton.addEventListener('click', () => { muteButton.textContent = game.toggleMute() ? '声音：关' : '声音：开'; });

    if (debugEnabled) {
      debugPanel.hidden = false;
      debugLevel.addEventListener('change', () => game.setCurrentLevelForDebug(Number(debugLevel.value)));
      byId('clear-data').addEventListener('click', () => {
        game.clearDataForDebug();
        muteButton.textContent = '声音：关';
      });
      byId('status').textContent = '调试模式：可指定等级；按 H 切换碰撞体。';
    }

    entryStart.disabled = false;
    entryStart.textContent = '开始实验';
    if (debugEnabled) hideEntry();
    else window.setTimeout(hideEntry, 1400);
  } catch (error) {
    console.error(error);
    entryStart.textContent = '装载失败，请刷新重试';
    byId('status').textContent = error instanceof Error ? error.message : '资源装载失败';
  }
}

void start();
