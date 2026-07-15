/**
 * Shared busy signal for multi-second capture loops (capture-all, reference
 * pack). While active the app shows a blocking overlay and viewport hotkeys
 * are suspended, so users can't mutate the scene the loop is rendering.
 */

let busyCount = 0;
const listeners = new Set<() => void>();

export function isCaptureBusy(): boolean {
  return busyCount > 0;
}

export function subscribeCaptureBusy(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

/** Marks a capture loop as running; call the returned function when done. */
export function beginCapture(): () => void {
  busyCount += 1;
  listeners.forEach((l) => l());
  let done = false;
  return () => {
    if (done) return;
    done = true;
    busyCount -= 1;
    listeners.forEach((l) => l());
  };
}
