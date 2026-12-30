// The drawing's own clock. Values are uniforms read once a frame on the JS
// thread, so they are eased here; the type around the drawing uses Reanimated.
const curves = {
  inOut: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  out: (t: number) => 1 - (1 - t) ** 4,
  in: (t: number) => t * t * t,
};
export type Curve = keyof typeof curves;

export const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

type Tween = { read: () => number; write: (v: number) => void; from?: number; to: number; start: number; ms: number; curve: Curve; done: () => void; key: string };

export function createTimeline(now: () => number, wake: () => void, still: boolean) {
  const running = new Map<string, Tween>();
  let serial = 0;
  let stopped = false;

  const start = (key: string, read: () => number, write: (v: number) => void, to: number, ms: number, curve: Curve, delay: number) =>
    new Promise<void>((done) => {
      if (stopped) return;
      running.set(key, { key, read, write, to, start: now() + (still ? 0 : delay), ms: still ? 0 : ms, curve, done });
      wake();
    });

  return {
    /** Moves one number of `target`. A second move of the same number replaces the first. */
    to<K extends string | number>(name: string, target: Record<K, number>, at: K, to: number, ms: number, curve: Curve = "inOut", delay = 0) {
      return start(`${name}.${at}`, () => target[at], (v) => { target[at] = v; }, to, ms, curve, delay);
    },
    cancel(name: string, at: string | number) { running.delete(`${name}.${at}`); },
    /** A pause measured on the drawing's clock. */
    wait(ms: number) {
      serial += 1;
      return start(`wait.${serial}`, () => 0, () => {}, 1, ms, "inOut", 0);
    },
    /** A long pause that lets the screen stop drawing. */
    rest: (ms: number) => new Promise<void>((done) => { setTimeout(() => { if (!stopped) done(); }, still ? 0 : ms); }),
    step(at: number) {
      for (const [key, tween] of [...running]) {
        if (at < tween.start) continue;
        tween.from ??= tween.read();
        const k = tween.ms <= 0 ? 1 : clamp((at - tween.start) / tween.ms, 0, 1);
        tween.write(mix(tween.from, tween.to, curves[tween.curve](k)));
        if (k < 1) continue;
        if (running.get(key) === tween) running.delete(key);
        tween.done();
      }
      return running.size > 0;
    },
    stop() { stopped = true; running.clear(); },
  };
}
export type Timeline = ReturnType<typeof createTimeline>;
