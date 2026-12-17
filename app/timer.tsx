"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { REPO_URL, TITLE } from "./site";
import Tomatoes, { TOMATO_LIFE, type Spot, type Tomato } from "./tomatoes";

type Phase = "focus" | "break";

type State = {
  phase: Phase;
  minutes: Record<Phase, number>;
  /** Milliseconds left. Only meaningful while stopped. */
  left: number;
  /** Wall-clock time the phase ends at, or null while stopped. */
  endAt: number | null;
  /** How many rounds of focus and break to run before waiting for you: 1 is no loop, Infinity never stops. */
  loop: number;
  /** The round it is in, counting from 1. */
  round: number;
  /** What was finished in the last 24 hours, oldest first. */
  tomatoes: Tomato[];
};

const MINUTE = 60_000;
const MAX_MINUTES = 99;
const MAX_LOOPS = 99;
const STORAGE_KEY = "pomodoro";
const PHASES: Phase[] = ["focus", "break"];
const LABEL: Record<Phase, string> = { focus: "Focus", break: "Break" };

const INITIAL: State = {
  phase: "focus",
  minutes: { focus: 25, break: 5 },
  left: 25 * MINUTE,
  endAt: null,
  loop: 1,
  round: 1,
  tomatoes: [],
};

/**
 * A finished focus rolls straight into a break; a finished break waits for you to start, unless there are rounds left.
 * Each one that finishes leaves a tomato.
 */
function advance(t: State, now: number): State {
  if (t.endAt === null || now < t.endAt) return t;
  const phase = t.phase === "focus" ? "break" : "focus";
  const left = t.minutes[phase] * MINUTE;
  const endAt = t.endAt + left;
  // An open page only misses a whole phase if the device slept through it, so nobody is there: stop.
  const away = now >= endAt;
  const runs = !away && (phase === "break" || t.round < t.loop);
  const round = !runs ? 1 : phase === "focus" ? t.round + 1 : t.round;
  const tomatoes = t.tomatoes.filter((tomato) => tomato.at > now - TOMATO_LIFE);
  tomatoes.push({ phase: t.phase, minutes: t.minutes[t.phase], at: t.endAt });
  return { ...t, phase, left, endAt: runs ? endAt : null, loop: away ? 1 : t.loop, round, tomatoes };
}

function pause(t: State, now: number): State {
  return t.endAt === null ? t : { ...t, left: Math.max(1, t.endAt - now), endAt: null };
}

/** Saves the timer as if paused and not looping, so that however the page is left, nothing runs on without you. */
function save({ phase, minutes, tomatoes }: State, left: number) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ phase, minutes, left: Math.max(1, left), tomatoes }));
  } catch {
    // Storage can be blocked; the timer still works without it.
  }
}

function load(): State {
  try {
    const t = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "") as State;
    const valid =
      PHASES.includes(t.phase) &&
      PHASES.every((p) => t.minutes[p] >= 1 && t.minutes[p] <= MAX_MINUTES) &&
      t.left > 0;
    if (!valid) return INITIAL;
    return {
      ...INITIAL,
      phase: t.phase,
      minutes: t.minutes,
      left: Math.min(t.left, t.minutes[t.phase] * MINUTE),
      // Timers saved by older versions have no tomatoes.
      tomatoes: (Array.isArray(t.tomatoes) ? t.tomatoes : []).filter(
        (x) =>
          PHASES.includes(x?.phase) &&
          x.minutes >= 1 &&
          x.minutes <= MAX_MINUTES &&
          Number.isFinite(x.at) &&
          (x.spot === undefined || (Number.isFinite(x.spot?.x) && Number.isFinite(x.spot?.y))),
      ),
    };
  } catch {
    return INITIAL;
  }
}

function format(ms: number) {
  const s = Math.ceil(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

let audio: AudioContext | undefined;

/** Browsers only allow sound after a tap, so this runs when the timer starts. */
function unlockAudio() {
  audio ??= new AudioContext();
  void audio.resume();
}

function chime() {
  navigator.vibrate?.([200, 100, 200]);
  if (!audio) return;
  void audio.resume();
  [523.25, 659.25, 783.99].forEach((frequency, i) => {
    const at = audio!.currentTime + i * 0.22;
    const osc = audio!.createOscillator();
    const gain = audio!.createGain();
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(0.25, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, at + 1.4);
    osc.connect(gain).connect(audio!.destination);
    osc.start(at);
    osc.stop(at + 1.4);
  });
}

export default function Timer() {
  const [timer, setTimer] = useState(INITIAL);
  const [now, setNow] = useState(0);
  const [ready, setReady] = useState(false);
  const [canFullscreen, setCanFullscreen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  /** The phase to go to if the user confirms. The current phase means a plain reset. */
  const [target, setTarget] = useState<Phase>("focus");
  const confirm = useRef<HTMLDialogElement>(null);
  const dial = useRef<HTMLDivElement>(null);

  const { phase, minutes, endAt, loop, round } = timer;
  const running = endAt !== null;
  const total = minutes[phase] * MINUTE;
  const left = running ? Math.max(0, endAt - now) : timer.left;
  const untouched = !running && left === total;
  const time = format(left);
  const begun = !untouched || round > 1 || phase === "break";
  const loopLabel =
    loop === 1
      ? "Loop off"
      : loop === Infinity
        ? "Loop forever"
        : begun
          ? `Loop ${round} of ${loop}`
          : `Loop ${loop} times`;

  useEffect(() => {
    setTimer(load());
    setNow(Date.now());
    setCanFullscreen(document.fullscreenEnabled ?? false);
    setReady(true);
    const onChange = () => setIsFullscreen(document.fullscreenElement !== null);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  // Also runs every second while the timer does, so a closed or crashed page loses a second at most.
  useEffect(() => {
    if (ready) save(timer, left);
  }, [ready, timer, time]);

  // Leaving stops a running timer, so ask first. Browsers show their own wording.
  useEffect(() => {
    if (!running) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    // The Back button can bring this same page back later, so stop it here too.
    const leave = () => setTimer((t) => ({ ...pause(t, Date.now()), loop: 1, round: 1 }));
    window.addEventListener("beforeunload", ask);
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("beforeunload", ask);
      window.removeEventListener("pagehide", leave);
    };
  }, [running]);

  // Tick from a worker: browsers slow page timers to once a minute in background tabs.
  useEffect(() => {
    if (!running) return;
    const url = URL.createObjectURL(new Blob(["setInterval(() => postMessage(0), 250)"]));
    const worker = new Worker(url);
    worker.onmessage = () => setNow(Date.now());
    return () => {
      worker.terminate();
      URL.revokeObjectURL(url);
    };
  }, [running]);

  useEffect(() => {
    if (endAt === null || now < endAt) return;
    chime();
    setTimer((t) => advance(t, now));
  }, [endAt, now]);

  // If the phase ends while the question is open, there is nothing left to ask.
  useEffect(() => confirm.current?.close(), [phase]);

  // Keep the screen on while the timer runs.
  useEffect(() => {
    if (!running || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | undefined;
    let done = false;
    const acquire = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const next = await navigator.wakeLock.request("screen");
        if (done) void next.release();
        else lock = next;
      } catch {
        // Denied, for example in low power mode.
      }
    };
    void acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      done = true;
      document.removeEventListener("visibilitychange", acquire);
      void lock?.release();
    };
  }, [running]);

  useEffect(() => {
    document.title = untouched ? TITLE : `${time} · ${LABEL[phase]}`;
  }, [untouched, time, phase]);

  function toggle() {
    unlockAudio();
    const at = Date.now();
    setNow(at);
    setTimer((t) => (t.endAt === null ? { ...t, endAt: at + t.left } : pause(t, at)));
  }

  function reset(to: Phase) {
    setTimer((t) => ({
      ...t,
      phase: to,
      left: t.minutes[to] * MINUTE,
      endAt: null,
      // A reset starts the loop over; skipping to the other phase stays in the same round.
      round: to === t.phase ? 1 : t.round,
    }));
  }

  /** Goes to the start of a phase, asking first if that would cancel a timer in progress. */
  function requestReset(to: Phase, byPointer: boolean) {
    if (untouched) return reset(to);
    setTarget(to);
    confirm.current?.showModal();
    // After a click or tap, don't outline the first button. Keyboard users still need it.
    if (byPointer) confirm.current?.focus();
  }

  /** Changes the current phase's length, keeping any time already spent. */
  function adjust(delta: number) {
    const at = Date.now();
    setTimer((t) => {
      const length = t.minutes[t.phase] + delta;
      const nextLeft = (t.endAt === null ? t.left : t.endAt - at) + delta * MINUTE;
      if (length < 1 || length > MAX_MINUTES || nextLeft <= 0) return t;
      return {
        ...t,
        minutes: { ...t.minutes, [t.phase]: length },
        left: nextLeft,
        endAt: t.endAt === null ? null : t.endAt + delta * MINUTE,
      };
    });
  }

  /** Remembers where the tomatoes lie, so they are still there after a reload. */
  const placeTomatoes = useCallback((spots: Map<number, Spot>) => {
    setTimer((t) => ({ ...t, tomatoes: t.tomatoes.map((x) => ({ ...x, spot: spots.get(x.at) ?? x.spot })) }));
  }, []);

  /** Switches between no loop and an endless one. */
  function toggleLoop() {
    setTimer((t) => ({ ...t, loop: t.loop > 1 ? 1 : Infinity }));
  }

  /** One round more or less. Never fewer than have already begun: going below that turns the loop off. */
  function adjustLoop(delta: 1 | -1) {
    setTimer((t) => {
      if (delta > 0) return t.loop >= MAX_LOOPS ? t : { ...t, loop: Math.max(t.loop, t.round) + 1 };
      if (t.loop === Infinity) return { ...t, loop: t.round + 1 };
      return { ...t, loop: t.loop - 1 < Math.max(2, t.round) ? 1 : t.loop - 1 };
    });
  }

  function toggleFullscreen() {
    if (!document.fullscreenEnabled) return;
    const change = document.fullscreenElement
      ? document.exitFullscreen()
      : document.documentElement.requestFullscreen();
    change.catch(() => {});
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || confirm.current?.open) return;
      if (e.key === " ") {
        // A button reached with Tab handles Space itself.
        if (e.repeat || (e.target as Element).closest?.("button")) return;
        e.preventDefault();
        toggle();
      } else if (e.key === "ArrowUp") adjust(1);
      else if (e.key === "ArrowDown") adjust(-1);
      else if (e.key === "r") requestReset(phase, false);
      else if (e.key === "l" && !e.repeat) toggleLoop();
      else if (e.key === "f" && !e.repeat) toggleFullscreen();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    // Cancelling mousedown keeps clicked buttons from taking focus, so Space always starts and pauses.
    <main data-phase={phase} data-ready={ready} onMouseDown={(e) => e.preventDefault()}>
      <h1 className="sr-only">Pomodoro Timer</h1>

      {ready && <Tomatoes tomatoes={timer.tomatoes} dial={dial} onRest={placeTomatoes} />}

      <header>
        <nav aria-label="Mode">
          {PHASES.map((p) => (
            <button
              key={p}
              aria-pressed={p === phase}
              onClick={(e) => p !== phase && requestReset(p, e.detail > 0)}
            >
              <span>{LABEL[p]}</span>{" "}
              <span className="length">
                {minutes[p]} {minutes[p] === 1 ? "minute" : "minutes"}
              </span>
            </button>
          ))}
        </nav>

        <button
          className="icon"
          aria-label={isFullscreen ? "Exit full screen" : "Full screen"}
          hidden={!canFullscreen}
          onClick={toggleFullscreen}
        >
          <svg viewBox="0 0 24 24" aria-hidden>
            <path
              d={
                isFullscreen
                  ? "M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"
                  : "M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5"
              }
            />
          </svg>
        </button>

        <div className="loop" role="group" aria-label="Loop" data-on={loop > 1}>
          <Step label="One loop less" onStep={() => adjustLoop(-1)} off={loop === 1}>
            <path d="M5 12h14" />
          </Step>
          <button className="loop-label" onClick={toggleLoop}>
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M17 2l4 4-4 4M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v1a4 4 0 0 1-4 4H3" />
            </svg>
            {loopLabel}
          </button>
          <Step label="One loop more" onStep={() => adjustLoop(1)} off={loop >= MAX_LOOPS}>
            <path d="M5 12h14M12 5v14" />
          </Step>
          <button
            className="forever"
            aria-label="Loop forever"
            aria-pressed={loop === Infinity}
            onClick={() => setTimer((t) => ({ ...t, loop: t.loop === Infinity ? 1 : Infinity }))}
          >
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M12 12c-2-2.7-4-4-6-4a4 4 0 1 0 0 8c2 0 4-1.3 6-4Zm0 0c2 2.7 4 4 6 4a4 4 0 0 0 0-8c-2 0-4 1.3-6 4Z" />
            </svg>
          </button>
        </div>
      </header>

      <div className="clock">
        <Step label="One minute less" onStep={() => adjust(-1)} off={minutes[phase] <= 1 || left <= MINUTE}>
          <path d="M5 12h14" />
        </Step>
        <div className="dial" ref={dial}>
          <svg className="ring" viewBox="0 0 100 100" aria-hidden>
            <circle className="track" cx="50" cy="50" r="49" />
            <circle className="left" cx="50" cy="50" r="49" pathLength={1} style={{ strokeDashoffset: 1 - left / total }} />
          </svg>
          <div className="time" role="timer">
            {time}
          </div>
        </div>
        <Step label="One minute more" onStep={() => adjust(1)} off={minutes[phase] >= MAX_MINUTES}>
          <path d="M5 12h14M12 5v14" />
        </Step>
      </div>

      <div className="controls">
        <button className="pill" aria-disabled={untouched} onClick={(e) => requestReset(phase, e.detail > 0)}>
          Reset
        </button>
        <button className="pill start" onClick={toggle}>
          {running ? "Pause" : untouched ? `Start ${phase}` : "Resume"}
        </button>
      </div>

      {/* Opens a new tab so a running timer keeps going. */}
      <footer>
        <a href={REPO_URL} target="_blank" rel="noopener">
          Open source
        </a>
      </footer>

      <dialog
        ref={confirm}
        tabIndex={-1}
        aria-labelledby="confirm-text"
        // The content covers the whole dialog, so a click on the dialog itself is a click outside it.
        onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
      >
        <div className="confirm">
          <p id="confirm-text">
            {target === phase ? "Reset this timer?" : `Cancel this timer and go to ${target}?`}
          </p>
          <button className="pill" onClick={() => confirm.current?.close()}>
            Keep timer
          </button>
          <button
            className="pill start"
            onClick={() => {
              confirm.current?.close();
              reset(target);
            }}
          >
            {target === phase ? "Reset" : `Go to ${target}`}
          </button>
        </div>
      </dialog>
    </main>
  );
}

/** Steps once on a tap, and repeatedly while held. */
function Step(props: { label: string; off: boolean; onStep: () => void; children: React.ReactNode }) {
  const held = useRef(false);

  function hold(e: React.PointerEvent) {
    if (e.button !== 0) return;
    held.current = false;
    let repeat: ReturnType<typeof setInterval> | undefined;
    const delay = setTimeout(() => {
      held.current = true;
      repeat = setInterval(props.onStep, 70);
    }, 400);
    const release = () => {
      clearTimeout(delay);
      clearInterval(repeat);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
    };
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
  }

  function click() {
    if (!held.current) props.onStep();
    held.current = false;
  }

  return (
    <button className="step" aria-label={props.label} aria-disabled={props.off} onPointerDown={hold} onClick={click}>
      <svg viewBox="0 0 24 24" aria-hidden>
        {props.children}
      </svg>
    </button>
  );
}
