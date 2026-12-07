/**
 * Frame-rate and timing meter, enabled with `?fps` in the URL.
 * Shows render FPS, physics steps per second and how long physics / rendering take per frame.
 * The latest report is also exposed as `window.__perf` for automated checks.
 */
export interface PerfReport {
  fps: number;
  /** FPS of the slowest 1% of frames in the window. */
  low1: number;
  physicsHz: number;
  physicsMs: number;
  physicsMaxMs: number;
  renderMs: number;
  pieces: number;
}

const WINDOW_MS = 1000;

export class PerfMeter {
  private readonly element: HTMLElement;
  private frameTimes: number[] = [];
  private physicsTimes: number[] = [];
  private renderTimes: number[] = [];
  private steps = 0;
  private windowStart = 0;
  private lastFrame = 0;

  static fromUrl() {
    return new URLSearchParams(location.search).has('fps') ? new PerfMeter() : null;
  }

  private constructor() {
    this.element = document.createElement('pre');
    this.element.setAttribute('aria-hidden', 'true');
    Object.assign(this.element.style, {
      position: 'fixed', left: '8px', bottom: '8px', zIndex: '9999', margin: '0', padding: '6px 8px',
      font: '11px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace', color: '#fff',
      background: 'rgba(0, 0, 0, .7)', borderRadius: '6px', pointerEvents: 'none',
    });
    document.body.append(this.element);
  }

  frame(time: number, physicsMs: number, steps: number, renderMs: number, pieces: number) {
    if (this.lastFrame) this.frameTimes.push(time - this.lastFrame);
    this.lastFrame = time;
    this.physicsTimes.push(physicsMs);
    this.renderTimes.push(renderMs);
    this.steps += steps;
    if (!this.windowStart) this.windowStart = time;
    const span = time - this.windowStart;
    if (span < WINDOW_MS || !this.frameTimes.length) return;
    const sorted = [...this.frameTimes].sort((a, b) => b - a);
    const worst = sorted[Math.floor(sorted.length / 100)] ?? sorted[0];
    const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
    const report: PerfReport = {
      fps: Math.round(this.frameTimes.length / span * 1000),
      low1: Math.round(1000 / worst),
      physicsHz: Math.round(this.steps / span * 1000),
      physicsMs: +average(this.physicsTimes).toFixed(2),
      physicsMaxMs: +Math.max(...this.physicsTimes).toFixed(2),
      renderMs: +average(this.renderTimes).toFixed(2),
      pieces,
    };
    (window as unknown as { __perf: PerfReport }).__perf = report;
    this.element.textContent = [
      `FPS ${report.fps}  (1% low ${report.low1})`,
      `physics ${report.physicsHz} Hz  ${report.physicsMs} ms/frame (max ${report.physicsMaxMs})`,
      `render ${report.renderMs} ms/frame  pieces ${report.pieces}`,
    ].join('\n');
    this.frameTimes = [];
    this.physicsTimes = [];
    this.renderTimes = [];
    this.steps = 0;
    this.windowStart = time;
  }
}
