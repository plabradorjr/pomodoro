"use client";

import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import { isStuck, MAX_SPEED, STEP, step, type Ball, type Box } from "./physics";

/** One finished focus or break. */
export type Tomato = {
  phase: "focus" | "break";
  minutes: number;
  /** Wall-clock time it finished at. */
  at: number;
  /** Where it came to rest. Missing until it does. */
  spot?: Spot;
};

/** The center of a tomato: across the page from 0 to 1, and in pixels above the bottom. */
export type Spot = { x: number; y: number };

export const TOMATO_LIFE = 24 * 60 * 60_000;

/** How long a tomato takes to shrink away once its time is up. */
const LEAVING = 1000;
/** How long a new one hangs from the ring before it falls. Matches the animation in globals.css. */
const SPROUTING = 1600;
/** The most of the page the tomatoes may cover before they all shrink. */
const MAX_COVER = 0.16;
/** The pile is at rest once nothing moved more than a pixel for this many steps. */
const REST_STEPS = 72;

/** Grows with the square root, so the area is what follows the length of time. */
const radius = (minutes: number) => 5 + 5 * Math.sqrt(minutes);

/** A number from 0 to 1 that is always the same for the same tomato. */
function random(seed: number) {
  const x = Math.sin(seed) * 10_000;
  return x - Math.floor(x);
}

type Body = Ball & {
  minutes: number;
  /** When it lets go of the ring, or 0 once it has. */
  dropsAt: number;
  /** The pointer holding it, with its latest positions. */
  hold: { pointer: number; dx: number; dy: number; trail: { x: number; y: number; time: number }[] } | null;
};

/** The tomatoes earned in the last 24 hours, lying at the bottom of the page. They can be grabbed and thrown. */
export default memo(function Tomatoes(props: {
  tomatoes: Tomato[];
  dial: React.RefObject<HTMLDivElement | null>;
  /** Called with everyone's place when all have come to rest. */
  onRest: (spots: Map<number, Spot>) => void;
}) {
  const { tomatoes, dial, onRest } = props;
  const pile = useRef<HTMLDivElement>(null);
  const [opened] = useState(() => Date.now());
  const [now, setNow] = useState(opened);

  // The simulation lives outside of React's state and moves the elements itself, as it changes on every frame.
  const bodies = useRef(new Map<number, Body>());
  const box = useRef<Box>(null);
  const frame = useRef(0);

  const shown = tomatoes.filter((t) => now < t.at + TOMATO_LIFE + LEAVING);
  const ids = shown.map((t) => t.at).join();
  // For the code that runs between renders.
  const latest = useRef(shown);
  useLayoutEffect(() => {
    latest.current = shown;
  });

  // Runs while the timer is stopped too, since tomatoes expire either way.
  useEffect(() => {
    if (tomatoes.length === 0) return;
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [tomatoes]);

  /** Finds the edges of the page and of every button on it. */
  function measure() {
    const page = pile.current!;
    const blocks = [...page.parentElement!.querySelectorAll(":scope > :not(dialog) :is(button, a, .loop)")]
      .map((button) => {
        const { left, top, right, bottom, width, height } = button.getBoundingClientRect();
        const corner = getComputedStyle(button).borderTopLeftRadius;
        const half = Math.min(width, height) / 2;
        return { left, top, right, bottom, radius: corner.endsWith("%") ? half : Math.min(parseFloat(corner), half) };
      })
      .filter((block) => block.right > block.left);
    const { clientWidth: width, clientHeight: height } = page;
    // After a resize, keep everyone at the same place across the page and the same height above the bottom.
    const old = box.current ?? { width, height };
    for (const body of bodies.current.values()) {
      body.x *= width / old.width;
      body.y += height - old.height;
    }
    box.current = { width, height, blocks };
  }

  /** Adds and removes bodies to match what is shown. Returns whether anything changed. */
  function sync() {
    const { width, height } = box.current!;
    let changed = false;
    for (const at of bodies.current.keys()) {
      if (latest.current.some((t) => t.at === at)) continue;
      bodies.current.delete(at);
      changed = true;
    }
    for (const { at, minutes, spot } of latest.current) {
      if (bodies.current.has(at)) continue;
      const ring = dial.current!.getBoundingClientRect();
      const r = radius(minutes);
      const isNew = at > opened;
      const place = isNew
        ? { x: ring.x + ring.width / 2, y: ring.y + r }
        : spot
          ? { x: spot.x * width, y: height - spot.y }
          : { x: random(at) * width, y: ring.y + random(at + 2) * ring.height };
      const dropsAt = isNew ? performance.now() + SPROUTING : 0;
      bodies.current.set(at, { ...place, minutes, r, vx: 0, vy: 0, spin: 0, target: null, dropsAt, hold: null });
      changed = true;
    }

    const all = [...bodies.current.values()];
    const area = all.reduce((sum, body) => sum + Math.PI * radius(body.minutes) ** 2, 0);
    const scale = Math.min(1, Math.sqrt((width * height * MAX_COVER) / area));
    for (const body of all) body.r = radius(body.minutes) * scale;
    return changed;
  }

  function draw() {
    for (const element of pile.current!.children as HTMLCollectionOf<HTMLElement>) {
      const at = Number(element.dataset.at);
      const body = bodies.current.get(at);
      if (!body) continue;
      const { x, y, r, spin } = body;
      element.style.width = element.style.height = `${2 * r}px`;
      element.style.translate = `${x - r}px ${y - r}px`;
      // Lying perfectly straight would look stiff, so each has its own slight tilt.
      element.style.setProperty("--turn", `${spin + (random(at + 1) - 0.5) * 40}deg`);
    }
  }

  /** Lets go of the ring, off to one side. */
  function drop(at: number, body: Body) {
    const side = random(at) - 0.5;
    body.dropsAt = 0;
    body.vx = Math.sign(side) * 150 + side * 1400;
  }

  /** The bodies that take part in the simulation; those still growing don't yet. */
  const loose = () => [...bodies.current.values()].filter((body) => body.dropsAt === 0);

  /** Takes any that are wedged between buttons and lets them fall again from the ring. Returns whether there were any. */
  function unstick() {
    const ring = dial.current!.getBoundingClientRect();
    const stuck = loose().filter((body) => isStuck(body, box.current!));
    for (const body of stuck) {
      body.x = ring.x + Math.random() * ring.width;
      body.y = ring.y + ring.height / 2;
      body.vx = body.vy = 0;
    }
    return stuck.length > 0;
  }

  function rest() {
    const { width, height } = box.current!;
    const round = (value: number, digits: number) => Number(value.toFixed(digits));
    for (const body of loose()) body.vx = body.vy = body.spin = 0;
    draw();
    onRest(new Map([...bodies.current].map(([at, { x, y }]) => [at, { x: round(x / width, 5), y: round(height - y, 2) }])));
  }

  /** Runs ahead to where everything comes to rest, without showing how it gets there. */
  function settle() {
    for (const [at, body] of bodies.current) if (body.dropsAt > 0) drop(at, body);
    const balls = loose();
    for (let n = 0; n < 20; n++) {
      const before = balls.map((ball) => ({ ball, x: ball.x, y: ball.y }));
      for (let i = 0; i < REST_STEPS; i++) step(balls, box.current!);
      if (before.every(({ ball, x, y }) => Math.hypot(ball.x - x, ball.y - y) < 1) && !unstick()) break;
    }
    rest();
  }

  /** Runs the simulation until everything is at rest, then stops using the processor. */
  function wake() {
    cancelAnimationFrame(frame.current);
    let last = performance.now();
    let owed = 0;
    let steps = 0;
    /** Attempts left to free wedged tomatoes, in case the window is too small for all of them. */
    let attempts = 5;
    let before = new Map<Body, { x: number; y: number }>();

    const tick = (time: number) => {
      const held = loose().some((body) => body.hold);
      if (!held && matchMedia("(prefers-reduced-motion: reduce)").matches) return settle();

      for (const [at, body] of bodies.current) if (body.dropsAt > 0 && performance.now() >= body.dropsAt) drop(at, body);
      const balls = loose();
      owed += Math.min(Math.max(time - last, 0), 34) / 1000;
      last = time;
      for (; owed >= STEP; owed -= STEP, steps++) step(balls, box.current!);
      draw();

      if (steps >= REST_STEPS) {
        const still =
          balls.length === bodies.current.size &&
          balls.every((ball) => {
            const then = before.get(ball);
            return then && Math.hypot(ball.x - then.x, ball.y - then.y) < 1 && Math.abs(ball.spin) < 1;
          });
        if (still && !held && (attempts-- === 0 || !unstick())) return rest();
        before = new Map(balls.map((ball) => [ball, { x: ball.x, y: ball.y }]));
        steps = 0;
      }
      frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
  }

  useLayoutEffect(() => {
    if (!box.current || !sync()) return;
    draw();
    wake();
  }, [ids]);

  useEffect(() => {
    const observer = new ResizeObserver(() => {
      const first = box.current === null;
      measure();
      sync();
      // Those from before the page was opened are already lying there.
      if (first) return settle();
      draw();
      wake();
    });
    observer.observe(pile.current!);
    observer.observe(dial.current!);
    for (const button of pile.current!.parentElement!.querySelectorAll("header button, .controls button")) {
      observer.observe(button);
    }
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame.current);
      box.current = null;
    };
  }, []);

  function grab(e: React.PointerEvent, at: number) {
    const body = bodies.current.get(at);
    // A second finger can't take it, but the same pointer can if the browser lost track of the last drag.
    if (!body || e.button !== 0 || (body.hold && body.hold.pointer !== e.pointerId)) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const { x, y } = body;
    body.dropsAt = 0;
    body.target = { x, y };
    body.hold = { pointer: e.pointerId, dx: x - e.clientX, dy: y - e.clientY, trail: [{ x, y, time: e.timeStamp }] };
    wake();
  }

  function move(e: React.PointerEvent, at: number) {
    const body = bodies.current.get(at);
    if (body?.hold?.pointer !== e.pointerId) return;
    const x = e.clientX + body.hold.dx;
    const y = e.clientY + body.hold.dy;
    body.target = { x, y };
    // The last tenth of a second decides how hard it is thrown.
    const recent = body.hold.trail.filter((p) => e.timeStamp - p.time < 100);
    body.hold.trail = [...recent, { x, y, time: e.timeStamp }];
  }

  function release(e: React.PointerEvent, at: number) {
    const body = bodies.current.get(at);
    if (body?.hold?.pointer !== e.pointerId) return;
    const recent = body.hold.trail.filter((p) => e.timeStamp - p.time < 100);
    const [start, end] = [recent[0], recent.at(-1)];
    const seconds = start ? Math.max(e.timeStamp - start.time, 16) / 1000 : 1;
    const vx = start && end ? (end.x - start.x) / seconds : 0;
    const vy = start && end ? (end.y - start.y) / seconds : 0;
    const slowdown = Math.min(1, MAX_SPEED / Math.max(Math.hypot(vx, vy), 1));
    body.vx = vx * slowdown;
    body.vy = vy * slowdown;
    body.target = null;
    body.hold = null;
  }

  return (
    <div className="pile" ref={pile} aria-hidden>
      {shown.map(({ at, phase }) => (
        <div
          key={at}
          className="tomato"
          data-at={at}
          data-phase={phase}
          data-new={at > opened}
          data-gone={now >= at + TOMATO_LIFE}
          onPointerDown={(e) => grab(e, at)}
          onPointerMove={(e) => move(e, at)}
          onPointerUp={(e) => release(e, at)}
          onPointerCancel={(e) => release(e, at)}
          onLostPointerCapture={(e) => release(e, at)}
        >
          <svg viewBox="0 0 100 100">
            {/* The drawing itself is app/tomato.svg, placed in the page by page.tsx. */}
            <use href="#tomato" />
          </svg>
        </div>
      ))}
    </div>
  );
});
