"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";

/** One finished focus or break. */
export type Tomato = {
  phase: "focus" | "break";
  minutes: number;
  /** Wall-clock time it finished at. */
  at: number;
  /** Where across the page it was thrown, from 0 to 1. Missing until someone moves it. */
  x?: number;
};

export const TOMATO_LIFE = 24 * 60 * 60_000;

/** How long a tomato takes to shrink away once its time is up. */
const LEAVING = 1000;
/** Sampling distance, in pixels, for the outline of the pile. */
const STEP = 4;
/** The most of the page height the pile may fill before its tomatoes shrink. */
const MAX_HEIGHT = 0.3;

// Throwing, in pixels and seconds.
const GRAVITY = 3200;
const MAX_SPEED = 3000;
/** Share of the speed kept after a bounce. */
const BOUNCE = 0.45;
/** Slow enough on touching the pile to stay there. */
const REST_SPEED = 160;

/** Grows with the square root, so the area is what follows the length of time. */
const diameter = (minutes: number) => 10 + 10 * Math.sqrt(minutes);

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

/** A number from 0 to 1 that is always the same for the same tomato, so reloading doesn't reshuffle the pile. */
function random(seed: number) {
  const x = Math.sin(seed) * 10_000;
  return x - Math.floor(x);
}

/** How high the center of a tomato is when it lies on the pile at x. */
function restAt(surface: number[], x: number, r: number) {
  let y = r;
  for (let i = Math.ceil((x - r) / STEP); i * STEP <= x + r; i++) {
    y = Math.max(y, (surface[i] ?? 0) + Math.sqrt(r * r - (i * STEP - x) ** 2));
  }
  return y;
}

type Pile = {
  /** Center of each tomato, with y measured up from the bottom of the page. */
  spots: Map<number, { x: number; y: number }>;
  /** Height of the pile at every STEP pixels across the page. */
  surface: number[];
  scale: number;
};

/** Drops the tomatoes one by one, each into a low spot near where it would like to land. */
function stack(tomatoes: Tomato[], width: number, height: number): Pile {
  for (let scale = 1; ; scale *= 0.9) {
    const surface = new Array<number>(Math.ceil(width / STEP) + 1).fill(0);
    const spots: Pile["spots"] = new Map();
    for (const { minutes, at, x: thrown } of tomatoes) {
      const r = (scale * diameter(minutes)) / 2;
      const wish = r + (thrown ?? random(at)) * (width - 2 * r);
      // One that was thrown stays closer to where it came down.
      const pull = thrown === undefined ? 0.1 : 0.7;
      let best = { x: wish, y: restAt(surface, wish, r) };
      let bestCost = best.y;
      for (let x = r; x <= width - r; x += STEP) {
        const y = restAt(surface, x, r);
        const cost = y + Math.abs(x - wish) * pull;
        if (cost < bestCost) {
          best = { x, y };
          bestCost = cost;
        }
      }
      for (let i = Math.ceil((best.x - r) / STEP); i * STEP <= best.x + r; i++) {
        surface[i] = best.y + Math.sqrt(r * r - (i * STEP - best.x) ** 2);
      }
      spots.set(at, best);
    }
    if (scale < 0.1 || Math.max(...surface) <= height * MAX_HEIGHT) return { spots, surface, scale };
  }
}

type Page = { width: number; height: number; x: number; y: number };

/** The tomatoes earned in the last 24 hours, piled up at the bottom of the page. They can be grabbed and thrown. */
export default memo(function Tomatoes(props: {
  /** In the order they landed. */
  tomatoes: Tomato[];
  dial: React.RefObject<HTMLDivElement | null>;
  /** Called when a thrown tomato comes to rest, with its new place from 0 to 1. */
  onLand: (at: number, x: number) => void;
}) {
  const { tomatoes, dial, onLand } = props;
  const element = useRef<HTMLDivElement>(null);
  /** Page size, and the point at the top of the ring that tomatoes sprout from. */
  const [page, setPage] = useState<Page>({ width: 0, height: 0, x: 0, y: 0 });
  const [opened] = useState(() => Date.now());
  const [now, setNow] = useState(opened);
  /** Tomatoes being held or flying, which the pile closes up without. */
  const [loose, setLoose] = useState<number[]>([]);

  useEffect(() => {
    const measure = () => {
      const ring = dial.current!.getBoundingClientRect();
      const { clientWidth, clientHeight } = element.current!;
      setPage({ width: clientWidth, height: clientHeight, x: ring.x + ring.width / 2, y: ring.y });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element.current!);
    observer.observe(dial.current!);
    return () => observer.disconnect();
  }, [dial]);

  // Runs while the timer is stopped too, since tomatoes expire either way.
  useEffect(() => {
    if (tomatoes.length === 0) return;
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [tomatoes]);

  const isExpired = (t: Tomato) => now >= t.at + TOMATO_LIFE + LEAVING;
  const expired = tomatoes.filter(isExpired).length;
  const { shown, pile } = useMemo(() => {
    const fresh = page.width > 0 ? tomatoes.filter((t) => !isExpired(t)) : [];
    return {
      // Kept in a fixed order, because moving an element in the page would cut its animation short.
      shown: fresh.toSorted((a, b) => a.at - b.at),
      pile: stack(fresh.filter((t) => !loose.includes(t.at)), page.width, page.height),
    };
    // `expired` stands in for the passing time, which rarely changes the result.
  }, [tomatoes, expired, loose, page]);

  return (
    <div className="pile" ref={element} aria-hidden>
      {shown.map((t) => (
        <Fruit
          key={t.at}
          tomato={t}
          page={page}
          pile={pile}
          // Tomatoes from before the page was opened are already lying there.
          isNew={t.at > opened}
          isGone={now >= t.at + TOMATO_LIFE}
          onGrab={() => setLoose((all) => (all.includes(t.at) ? all : [...all, t.at]))}
          onLand={(x) => {
            setLoose((all) => all.filter((at) => at !== t.at));
            onLand(t.at, x);
          }}
        />
      ))}
    </div>
  );
});

function Fruit(props: {
  tomato: Tomato;
  page: Page;
  pile: Pile;
  isNew: boolean;
  isGone: boolean;
  onGrab: () => void;
  onLand: (x: number) => void;
}) {
  const { tomato, page, pile, isNew, isGone } = props;
  const r = (pile.scale * diameter(tomato.minutes)) / 2;

  /** Center on the page and turn in degrees while held or flying, or null while lying in the pile. */
  const [loose, setLoose] = useState<{ x: number; y: number; spin: number } | null>(null);
  const [touched, setTouched] = useState(false);
  const body = useRef({ x: 0, y: 0, spin: 0 });
  const held = useRef<{ pointer: number; dx: number; dy: number; trail: { x: number; y: number; time: number }[] }>(null);
  const frame = useRef(0);
  // The flight outlives a single render, so it reads the latest pile and page from here.
  const latest = useRef({ ...props, r });
  useEffect(() => {
    latest.current = { ...props, r };
  });
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  function grab(e: React.PointerEvent<HTMLDivElement>) {
    // A second finger can't take it, but the same pointer can if the browser lost track of the last drag.
    if (e.button !== 0 || (held.current && held.current.pointer !== e.pointerId)) return;
    cancelAnimationFrame(frame.current);
    e.currentTarget.setPointerCapture(e.pointerId);
    // Measured rather than calculated, so it can also be caught in the middle of any animation.
    const box = e.currentTarget.firstElementChild!.getBoundingClientRect();
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    body.current = { x, y, spin: loose?.spin ?? 0 };
    held.current = {
      pointer: e.pointerId,
      dx: x - e.clientX,
      dy: y - e.clientY,
      trail: [{ x, y, time: e.timeStamp }],
    };
    setTouched(true);
    setLoose(body.current);
    props.onGrab();
  }

  function move(e: React.PointerEvent) {
    const hold = held.current;
    if (hold?.pointer !== e.pointerId) return;
    const x = e.clientX + hold.dx;
    const y = e.clientY + hold.dy;
    // The last tenth of a second decides how hard it is thrown.
    hold.trail = [...hold.trail.filter((p) => e.timeStamp - p.time < 100), { x, y, time: e.timeStamp }];
    body.current = { ...body.current, x, y };
    setLoose(body.current);
  }

  function release(e: React.PointerEvent) {
    const hold = held.current;
    if (hold?.pointer !== e.pointerId) return;
    held.current = null;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return land();
    const { x, y } = body.current;
    const start = hold.trail.find((p) => e.timeStamp - p.time < 100);
    const seconds = start ? Math.max(e.timeStamp - start.time, 16) / 1000 : 1;
    const vx = start ? (x - start.x) / seconds : 0;
    const vy = start ? (y - start.y) / seconds : 0;
    const slowdown = Math.min(1, MAX_SPEED / Math.max(Math.hypot(vx, vy), 1));
    fly(vx * slowdown, vy * slowdown);
  }

  function land() {
    const { page, r, onLand } = latest.current;
    setLoose(null);
    onLand(clamp((body.current.x - r) / (page.width - 2 * r), 0, 1));
  }

  function fly(vx: number, vy: number) {
    let last = performance.now();
    const step = (time: number) => {
      const { page, pile, r } = latest.current;
      const seconds = clamp(time - last, 0, 32) / 1000;
      last = time;
      let { x, y, spin } = body.current;

      vy += GRAVITY * seconds;
      x += vx * seconds;
      y += vy * seconds;
      if (x < r || x > page.width - r) {
        vx = (x < r ? 1 : -1) * Math.abs(vx) * BOUNCE;
        x = clamp(x, r, page.width - r);
      }

      const floorAt = (at: number) => page.height - restAt(pile.surface, clamp(at, r, page.width - r), r);
      const floor = floorAt(x);
      const touching = y >= floor;
      if (touching) {
        // Bounce away from the slope it hit, so it rolls off the shoulders of other tomatoes.
        const slope = (floorAt(x + 2) - floorAt(x - 2)) / 4;
        const length = Math.hypot(slope, 1);
        const into = (vy - vx * slope) / length;
        if (into > 0) {
          vx += ((1 + BOUNCE) * into * slope) / length;
          vy -= ((1 + BOUNCE) * into) / length;
        }
        vx *= 0.97;
        y -= (y - floor) * 0.5;
      }

      // Kept within half a turn, so it takes the short way back upright.
      spin += ((vx * seconds) / r) * (180 / Math.PI);
      spin -= Math.round(spin / 360) * 360;
      body.current = { x, y, spin };
      if (touching && Math.hypot(vx, vy) < REST_SPEED) return land();
      setLoose(body.current);
      frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
  }

  const spot = pile.spots.get(tomato.at);
  // There is neither for a moment at most, between two updates.
  const { x, y } = loose ?? (spot ? { x: spot.x, y: page.height - spot.y } : body.current);
  const tilt = (random(tomato.at + 1) - 0.5) * 40;

  return (
    <div
      className="tomato"
      data-phase={tomato.phase}
      data-new={isNew && !touched}
      data-gone={isGone}
      data-loose={loose !== null}
      onPointerDown={grab}
      onPointerMove={move}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      style={
        {
          width: 2 * r,
          height: 2 * r,
          translate: `${x - r}px ${y - r}px`,
          "--from-x": `${page.x - x}px`,
          "--from-y": `${page.y - (y - r)}px`,
          "--tilt": `${tilt + (loose?.spin ?? 0)}deg`,
        } as React.CSSProperties
      }
    >
      <svg viewBox="0 0 100 100">
        {/* The drawing itself is app/tomato.svg, placed in the page by page.tsx. */}
        <use href="#tomato" />
      </svg>
    </div>
  );
}
