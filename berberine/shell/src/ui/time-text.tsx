import { useEffect, useReducer, useRef } from "react";

import { clsx } from "clsx";

import { clockText } from "./clock-text.ts";

// berberine `kit_components.facts_records`: a time that keeps itself right. It is plain markup on `Intl`: UI SDK has no
// control for it. A widget page has no `lang`, so the language is the one of the machine.

export type TimeTextProps = {
  /**
   * The moment: a Date, the milliseconds since 1970 as `Date.now()` gives them, or a text such as "2026-12-17T09:30:00Z".
   * A text with no `Z` is the time of this machine. A text with only a day is midnight in UTC, so it can show the day
   * before. A value that is no time shows as "–".
   */
  value: Date | number | string;
  /** Layout classes, such as `ms-auto`. */
  className?: string;
} & (
  | {
    /**
     * `relative` shows "3 min ago" or "in 2 hr", and the day when the moment is a week or more away. `clock` shows "14:05",
     * and the day with it when that is not today. The default is `relative`. Each one shows the full time on hover.
     */
    kind?: "relative" | "clock";
  }
  | {
    /** The time that is left, such as "4:59". It stops at "0:00". */
    kind: "countdown";
    /**
     * Runs one time when the countdown ends. In a hidden window it waits until the window shows, so an alarm must be a timer
     * of the host. It does not run for a moment that was over before the countdown started.
     */
    onEnd?: () => void;
  }
);

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;

interface Reading {
  text: string;
  /** When the text changes. */
  next: number;
}

/** The day of a moment, and its clock time with `clock`. The year shows only when it is another one. */
function dayText(moment: number, now: number, clock: boolean): Reading {
  const [date, today] = [new Date(moment), new Date(now)];
  const sameYear = date.getFullYear() === today.getFullYear();
  const time = { hour: "numeric", minute: "2-digit" } as const;
  const day = { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" } as const) } as const;
  return {
    text: date.toLocaleString(undefined, !clock ? day : date.toDateString() === today.toDateString() ? time : { ...day, ...time }),
    next: new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1).getTime(),
  };
}

function relative(moment: number, now: number): Reading {
  const left = moment - now;
  const size = Math.abs(left);
  if (size >= WEEK) {
    const day = dayText(moment, now, false);
    return left < 0 ? day : { ...day, next: Math.min(day.next, moment - WEEK + 1) };
  }
  if (size < MINUTE) return { text: new Intl.RelativeTimeFormat(undefined, { numeric: "auto" }).format(0, "second"), next: moment + MINUTE };
  const [unit, length] = size < HOUR ? ["minute", MINUTE] as const : size < DAY ? ["hour", HOUR] as const : ["day", DAY] as const;
  const count = Math.floor(size / length);
  return {
    text: new Intl.RelativeTimeFormat(undefined, { style: "short" }).format(left < 0 ? -count : count, unit),
    next: left < 0 ? moment + (count + 1) * length : moment - count * length + 1,
  };
}

function countdown(moment: number, now: number): Reading {
  const seconds = Math.max(0, Math.ceil((moment - now) / SECOND));
  const hours = Math.floor(seconds / 3600);
  if (hours >= 24) {
    const part = (count: number, unit: string) => count.toLocaleString(undefined, { style: "unit", unit, unitDisplay: "narrow" });
    return { text: `${part(Math.floor(hours / 24), "day")} ${part(hours % 24, "hour")}`, next: moment - (hours * 3600 - 1) * SECOND };
  }
  return { text: clockText(seconds), next: seconds === 0 ? Infinity : moment - (seconds - 1) * SECOND };
}

const KINDS = { relative, countdown, clock: (moment: number, now: number) => dayText(moment, now, true) };

interface Sleeper { next: number; wake: () => void }

/**
 * One timer for each TimeText of the page. It sleeps until the first text changes, and it is off while the page is hidden.
 * It wakes at least each minute, because a timer does not see that the machine slept, or that somebody set its clock.
 */
function createClock() {
  const sleepers = new Set<Sleeper>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let due = Infinity;
  let last = { now: 0, zone: 0 };
  const look = () => {
    const now = Date.now();
    return { now, zone: new Date(now).getTimezoneOffset() };
  };
  const plan = () => {
    const next = document.hidden ? Infinity : Math.min(...[...sleepers].map((sleeper) => sleeper.next));
    if (next === due) return;
    clearTimeout(timer);
    due = next;
    if (next === Infinity) return;
    last = look();
    timer = setTimeout(ring, Math.min(Math.max(next - last.now, 0), MINUTE));
  };
  const ring = () => {
    const { now, zone } = look();
    const moved = now < last.now || zone !== last.zone;
    for (const sleeper of [...sleepers]) {
      if (!moved && sleeper.next > now) continue;
      sleepers.delete(sleeper);
      sleeper.wake();
    }
    due = Infinity;
    plan();
  };
  const onVisibility = () => { if (document.hidden) plan(); else ring(); };
  return (sleeper: Sleeper) => {
    if (sleepers.size === 0) document.addEventListener("visibilitychange", onVisibility);
    sleepers.add(sleeper);
    plan();
    return () => {
      sleepers.delete(sleeper);
      if (sleepers.size === 0) document.removeEventListener("visibilitychange", onVisibility);
      plan();
    };
  };
}

const sleep = createClock();

/**
 * A moment, an age, or a countdown that keeps itself right, such as "5 min ago".
 * @match-words time text, relative time, time ago, countdown
 * @match-none no tag, role, or type marks a time text; it needs value and timer analysis.
 * @program later: programs.facts
 */
function TimeText({ value, className, ...props }: TimeTextProps) {
  const kind = props.kind ?? "relative";
  const onEnd = props.kind === "countdown" ? props.onEnd : undefined;
  const [wakes, wake] = useReducer((count: number) => count + 1, 0);
  const date = new Date(value);
  const moment = date.getTime();
  const bad = Number.isNaN(moment);
  const { text, next } = bad ? { text: "–", next: Infinity } : KINDS[kind](moment, Date.now());

  useEffect(() => (next === Infinity ? undefined : sleep({ next, wake })), [next, wakes]);
  useEffect(() => { if (bad) console.error("TimeText: its value is no time:", value); }, [bad, value]);

  const runs = useRef(false);
  const left = kind === "countdown" && next !== Infinity;
  useEffect(() => {
    if (runs.current && !left && !bad) onEnd?.();
    runs.current = left;
  }, [left, bad, onEnd]);

  return (
    <time
      {...(bad ? {} : { dateTime: date.toISOString(), title: date.toLocaleString(undefined, { dateStyle: "full", timeStyle: "medium" }) })}
      className={clsx("whitespace-nowrap tabular-nums", className)}
      data-brne="time-text"
    >
      {text}
    </time>
  );
}

export { TimeText };
