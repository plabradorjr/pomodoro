"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";

/** One finished focus or break. */
export type Tomato = {
  phase: "focus" | "break";
  minutes: number;
  /** Wall-clock time it finished at. */
  at: number;
};

export const TOMATO_LIFE = 24 * 60 * 60_000;

/** How long a tomato takes to shrink away once its time is up. */
const LEAVING = 1000;
/** Sampling distance, in pixels, for the outline of the pile. */
const STEP = 4;
/** The most of the page height the pile may fill before its tomatoes shrink. */
const MAX_HEIGHT = 0.3;

/** Grows with the square root, so the area is what follows the length of time. */
const diameter = (minutes: number) => 10 + 10 * Math.sqrt(minutes);

/** A number from 0 to 1 that is always the same for the same tomato, so reloading doesn't reshuffle the pile. */
function random(seed: number) {
  const x = Math.sin(seed) * 10_000;
  return x - Math.floor(x);
}

type Spot = { x: number; bottom: number; r: number };

/** Drops the tomatoes one by one, oldest first, each into a low spot near where it would like to land. */
function stack(tomatoes: Tomato[], width: number, height: number): Spot[] {
  for (let scale = 1; ; scale *= 0.9) {
    // Height of the pile at every STEP pixels across the page.
    const surface = new Array<number>(Math.ceil(width / STEP) + 1).fill(0);
    const spots = tomatoes.map(({ minutes, at }) => {
      const r = (scale * diameter(minutes)) / 2;
      const wish = r + random(at) * (width - 2 * r);
      let best = { x: wish, y: r };
      let bestCost = Infinity;
      for (let x = r; x <= width - r; x += STEP) {
        let y = r;
        for (let i = Math.ceil((x - r) / STEP); i * STEP <= x + r; i++) {
          y = Math.max(y, surface[i] + Math.sqrt(r * r - (i * STEP - x) ** 2));
        }
        const cost = y + Math.abs(x - wish) * 0.1;
        if (cost < bestCost) {
          best = { x, y };
          bestCost = cost;
        }
      }
      for (let i = Math.ceil((best.x - r) / STEP); i * STEP <= best.x + r; i++) {
        surface[i] = best.y + Math.sqrt(r * r - (i * STEP - best.x) ** 2);
      }
      return { x: best.x, bottom: best.y - r, r };
    });
    if (scale < 0.1 || Math.max(...surface) <= height * MAX_HEIGHT) return spots;
  }
}

/** The tomatoes earned in the last 24 hours, piled up at the bottom of the page. */
export default memo(function Tomatoes(props: { tomatoes: Tomato[]; dial: React.RefObject<HTMLDivElement | null> }) {
  const { tomatoes, dial } = props;
  const pile = useRef<HTMLDivElement>(null);
  /** Page size, and the point at the top of the ring that tomatoes sprout from. */
  const [page, setPage] = useState({ width: 0, height: 0, x: 0, y: 0 });
  const [opened] = useState(() => Date.now());
  const [now, setNow] = useState(opened);

  useEffect(() => {
    const measure = () => {
      const ring = dial.current!.getBoundingClientRect();
      const { clientWidth, clientHeight } = pile.current!;
      setPage({ width: clientWidth, height: clientHeight, x: ring.x + ring.width / 2, y: ring.y });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(pile.current!);
    observer.observe(dial.current!);
    return () => observer.disconnect();
  }, [dial]);

  // Runs while the timer is stopped too, since tomatoes expire either way.
  useEffect(() => {
    if (tomatoes.length === 0) return;
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [tomatoes]);

  // Oldest first, so the expired ones are always at the start.
  const expired = tomatoes.filter((t) => now >= t.at + TOMATO_LIFE + LEAVING).length;
  const { fresh, spots } = useMemo(() => {
    const fresh = page.width > 0 ? tomatoes.slice(expired) : [];
    return { fresh, spots: stack(fresh, page.width, page.height) };
  }, [tomatoes, expired, page]);

  return (
    <div className="pile" ref={pile} aria-hidden>
      {fresh.map((t, i) => {
        const { x, bottom, r } = spots[i];
        const left = x - r;
        const top = page.height - bottom - 2 * r;
        return (
          <div
            key={t.at}
            className="tomato"
            data-phase={t.phase}
            // Tomatoes from before the page was opened are already lying there.
            data-new={t.at > opened}
            data-gone={now >= t.at + TOMATO_LIFE}
            style={
              {
                width: 2 * r,
                height: 2 * r,
                translate: `${left}px ${top}px`,
                "--from-x": `${page.x - x}px`,
                "--from-y": `${page.y - top}px`,
                "--tilt": `${(random(t.at + 1) - 0.5) * 40}deg`,
              } as React.CSSProperties
            }
          >
            <svg viewBox="0 0 100 100">
              {/* The drawing itself is app/tomato.svg, placed in the page by page.tsx. */}
              <use href="#tomato" />
            </svg>
          </div>
        );
      })}
    </div>
  );
});
