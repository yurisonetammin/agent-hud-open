// The timers the state runs on, handed in so a test can drive them, and
// the pacing every part of the state shares.

export interface Timers {
  setTimeout: (run: () => void, ms: number) => unknown;
  clearTimeout: (timer: unknown) => void;
  now: () => number;
}

export const browserTimers: Timers = {
  setTimeout: (run, ms) => setTimeout(run, ms),
  clearTimeout: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
  now: Date.now,
};

/** Pages of 30; notices are gathered for 60 ms; a reconnect waits twice as
 * long each time up to 30 seconds; with no stream, everything is read
 * again every 5 seconds. */
export const PAGE = 30;
export const timings = { debounce: 60, maxBackoff: 30_000, poll: 5_000 };
