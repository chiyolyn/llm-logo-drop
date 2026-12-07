import type { Body } from 'matter-js';

interface Pose {
  x: number;
  y: number;
  angle: number;
}

const poseOf = (body: Body): Pose => ({ x: body.position.x, y: body.position.y, angle: body.angle });

/**
 * Draws bodies between two fixed physics steps without touching the simulation.
 *
 * Only movement made by the solver itself is smoothed. A body that game logic placed directly (spawning, merging,
 * ejecting an embedded piece, restoring a save) is drawn at its exact position instead of sliding there.
 */
export class StepInterpolator {
  private readonly steps = new WeakMap<Body, { from: Pose; to: Pose }>();

  /** Run the solver for one fixed step, recording how far it moves each body. */
  step(bodies: Iterable<Body>, solve: () => void) {
    const starts = Array.from(bodies, body => ({ body, from: poseOf(body) }));
    solve();
    for (const { body, from } of starts) this.steps.set(body, { from, to: poseOf(body) });
  }

  /** Where to draw a body when `alpha` (0–1) of the next step has elapsed; 1 is its exact physics position. */
  pose(body: Body, alpha: number): Pose {
    const current = poseOf(body);
    const step = this.steps.get(body);
    if (!step || step.to.x !== current.x || step.to.y !== current.y || step.to.angle !== current.angle) return current;
    const { from, to } = step;
    return {
      x: from.x + (to.x - from.x) * alpha,
      y: from.y + (to.y - from.y) * alpha,
      angle: from.angle + (to.angle - from.angle) * alpha,
    };
  }
}
