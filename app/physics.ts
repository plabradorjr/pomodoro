/** A small simulation of balls in a box, in pixels and seconds, with y pointing down. */

export type Ball = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  /** Turn in degrees, for looks only. */
  spin: number;
  /** Where the pointer is pulling it to, or null when free. */
  target: { x: number; y: number } | null;
};

/** Something solid inside the box, with round corners. */
export type Block = { left: number; top: number; right: number; bottom: number; radius: number };

export type Box = { width: number; height: number; blocks: Block[] };

/** Length of one step of the simulation. Short, so that nothing can pass through a button. */
export const STEP = 1 / 240;
/** The fastest a ball can be thrown. */
export const MAX_SPEED = 3000;

const GRAVITY = 3200;
/** How eagerly a held ball follows the pointer, and how fast it can go to catch up. */
const PULL = 45;
const MAX_PULL_SPEED = 5000;
/** Share of the speed kept after a bounce. */
const BOUNCE = 0.45;
/** Softer hits than this don't bounce, so that a pile comes to rest. */
const MIN_BOUNCE_SPEED = 120;
/** Share of the sideways speed lost per step while touching something. */
const FRICTION = 0.008;
/** Balls this close together count as touching. */
const MARGIN = 0.5;
/** Beyond anything on the page. */
const FAR = 10_000;

export const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

/** Calls `hit` for each wall or block a ball touches, with the direction away from it and how deep the ball is in. */
function touch(ball: Ball, box: Box, hit: (nx: number, ny: number, depth: number) => void) {
  for (const block of box.blocks) {
    const { left, right, radius } = block;
    // Where a ball doesn't fit between a block and the floor or ceiling, the gap counts as solid, so it can't get stuck.
    const top = block.top < 2 * ball.r ? -FAR : block.top;
    const bottom = box.height - block.bottom < 2 * ball.r ? box.height + FAR : block.bottom;
    const reach = ball.r + radius;
    // The block is a smaller rectangle with a border of `radius` around it.
    const dx = ball.x - clamp(ball.x, left + radius, right - radius);
    const dy = ball.y - clamp(ball.y, top + radius, bottom - radius);
    const distance = Math.hypot(dx, dy);
    if (distance > reach + MARGIN) continue;
    if (distance === 0) {
      // Right inside, for example after the window was resized: leave by the nearest side.
      const sides = [
        { nx: -1, ny: 0, depth: ball.x + ball.r - left },
        { nx: 1, ny: 0, depth: right + ball.r - ball.x },
        { nx: 0, ny: -1, depth: ball.y + ball.r - top },
        { nx: 0, ny: 1, depth: bottom + ball.r - ball.y },
      ];
      const { nx, ny, depth } = sides.reduce((a, b) => (b.depth < a.depth ? b : a));
      hit(nx, ny, depth);
      continue;
    }
    let nx = dx / distance;
    let ny = dy / distance;
    const isRound = right - left - 2 * radius < 1;
    if (isRound && ny < 0) {
      // Next to the side of the window, a round button would hold a ball up there for good, so it slopes inward.
      const inward = left < 2 * ball.r ? 1 : box.width - right < 2 * ball.r ? -1 : 0;
      if (inward && nx * inward < 0.4) {
        nx = inward * 0.4;
        ny = -Math.sqrt(1 - nx * nx);
      }
    }
    hit(nx, ny, reach - distance);
  }
  // The walls come last, so that nothing is ever pushed out of the window.
  if (ball.x < ball.r + MARGIN) hit(1, 0, ball.r - ball.x);
  if (ball.x > box.width - ball.r - MARGIN) hit(-1, 0, ball.x + ball.r - box.width);
  if (ball.y < ball.r + MARGIN) hit(0, 1, ball.r - ball.y);
  if (ball.y > box.height - ball.r - MARGIN) hit(0, -1, ball.y + ball.r - box.height);
}

/** Whether a ball is wedged into something, which happens when the space around it shrinks. */
export function isStuck(ball: Ball, box: Box) {
  let deepest = 0;
  touch(ball, box, (nx, ny, depth) => {
    deepest = Math.max(deepest, depth);
  });
  return deepest > 3;
}

/** The speed to add along the direction of contact when two things approach each other at `speed`. */
const rebound = (speed: number) => speed * (speed > MIN_BOUNCE_SPEED ? 1 + BOUNCE : 1);

/** Moves everything forward by one STEP. */
export function step(balls: Ball[], box: Box) {
  let largest = 0;
  for (const ball of balls) {
    largest = Math.max(largest, ball.r);
    if (ball.target) {
      ball.vx = (ball.target.x - ball.x) * PULL;
      ball.vy = (ball.target.y - ball.y) * PULL;
      const slowdown = Math.min(1, MAX_PULL_SPEED / Math.max(Math.hypot(ball.vx, ball.vy), 1));
      ball.vx *= slowdown;
      ball.vy *= slowdown;
    } else {
      ball.vy += GRAVITY * STEP;
    }
  }

  // Sorted from left to right, each ball only has to be compared with the next few.
  balls.sort((a, b) => a.x - b.x);
  const pairs: [Ball, Ball][] = [];
  balls.forEach((a, i) => {
    for (let j = i + 1; j < balls.length && balls[j].x - a.x < a.r + largest + MARGIN; j++) {
      const b = balls[j];
      if (Math.hypot(b.x - a.x, b.y - a.y) < a.r + b.r + MARGIN) pairs.push([a, b]);
    }
  });

  // Share of a push that goes to `a`: the lighter one moves more, and a held one isn't moved by others.
  const shareOf = (a: Ball, b: Ball) => (a.target ? (b.target ? 0.5 : 0) : b.target ? 1 : b.r ** 2 / (a.r ** 2 + b.r ** 2));

  // A few rounds, so that a push travels through the pile.
  for (let round = 0; round < 4; round++) {
    for (const [a, b] of pairs) {
      const distance = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const nx = (b.x - a.x) / distance;
      const ny = (b.y - a.y) / distance;
      const closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      if (closing <= 0) continue;
      const push = rebound(closing);
      const share = shareOf(a, b);
      // Friction, along the line where they touch.
      const slide = ((a.vy - b.vy) * nx - (a.vx - b.vx) * ny) * FRICTION;
      a.vx -= (push * nx - slide * ny) * share;
      a.vy -= (push * ny + slide * nx) * share;
      b.vx += (push * nx - slide * ny) * (1 - share);
      b.vy += (push * ny + slide * nx) * (1 - share);
    }
    for (const ball of balls) {
      touch(ball, box, (nx, ny) => {
        const closing = -(ball.vx * nx + ball.vy * ny);
        if (closing <= 0) return;
        const push = rebound(closing);
        const slide = (ball.vy * nx - ball.vx * ny) * FRICTION;
        ball.vx += push * nx + slide * ny;
        ball.vy += push * ny - slide * nx;
      });
    }
  }

  const before = balls.map(({ x, y }) => ({ x, y }));
  for (const ball of balls) {
    ball.x += ball.vx * STEP;
    ball.y += ball.vy * STEP;
  }

  // Things still sink into each other a little, most of all under a big pile, so move them apart again.
  for (let round = 0; round < 4; round++) {
    for (const [a, b] of pairs) {
      const distance = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const depth = a.r + b.r - distance;
      if (depth <= 0) continue;
      const share = shareOf(a, b);
      const nx = ((b.x - a.x) / distance) * depth * 0.5;
      const ny = ((b.y - a.y) / distance) * depth * 0.5;
      a.x -= nx * share;
      a.y -= ny * share;
      b.x += nx * (1 - share);
      b.y += ny * (1 - share);
    }
    for (const ball of balls) {
      touch(ball, box, (nx, ny, depth) => {
        if (depth <= 0) return;
        ball.x += nx * depth;
        ball.y += ny * depth;
      });
    }
  }

  // Turned by how far each really moved, since one that is blocked can keep a little speed forever.
  balls.forEach((ball, i) => {
    const dx = ball.x - before[i].x;
    const dy = ball.y - before[i].y;
    ball.spin += (dx / ball.r) * (180 / Math.PI);
    // Within half a turn, and back upright once it slows down.
    ball.spin -= Math.round(ball.spin / 360) * 360;
    if (ball.target || Math.hypot(dx, dy) < 150 * STEP) ball.spin *= 1 - 5 * STEP;
  });
}
