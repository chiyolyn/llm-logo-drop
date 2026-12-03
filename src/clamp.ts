import './main';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const nozzle = document.getElementById('drop-nozzle') as HTMLElement;
let releaseTimer = 0;

function releaseClamp() {
  nozzle.classList.remove('is-open');
  requestAnimationFrame(() => nozzle.classList.add('is-open'));
  window.clearTimeout(releaseTimer);
  releaseTimer = window.setTimeout(() => nozzle.classList.remove('is-open'), 180);
}

canvas.addEventListener('pointerup', releaseClamp);
window.addEventListener('keydown', event => {
  if (event.key === ' ' || event.key === 'ArrowDown') releaseClamp();
});
