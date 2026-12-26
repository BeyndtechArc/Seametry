import { createTimeline, mix } from "./motion";
import { blank, type Drawing, type Press, type Triple } from "./press";
import { NARROWS, capacityAt, course, datum, depth, rounded, sounding, soundings } from "./water";
import type { Label } from "./first-run";

/** The river on Today: one chart that opens from its middle, then rises and falls with the hour. */
export function createTide(press: Press, size: { width: number; height: number }, still: boolean, onLabels: (labels: Label[]) => void) {
  let raf = 0;
  let stopped = false;
  let frame = size;
  const d: Drawing = { ...blank(), from: 5, to: 5, draft: 6.4, fade: 0 };
  const now = () => performance.now();
  const wake = () => { if (!raf && !stopped) raf = requestAnimationFrame(tick); };
  const line = createTimeline(now, wake, still);
  const opening = { k: 0 };

  function tick(at: number) {
    raf = 0;
    if (stopped) return;
    const live = line.step(now()) || (d.route > 0 && !still);
    const half = frame.height / 2;
    d.chart = [mix(half, -1, opening.k), mix(half, frame.height + 1, opening.k)];
    const view: Triple = [frame.width / 2, frame.height * 0.56, frame.width / 2];
    d.views = Array.from({ length: 7 }, () => view);
    const put = (x: number, y: number) => ({ x: view[0] + x * view[2], y: view[1] - y * view[2] });
    const shown = Number(opening.k > 0.9);
    onLabels([
      ...soundings.map(([x, y]): Label => {
        const p = put(x, y);
        const deep = depth(x, y) + d.tide + datum;
        const clear = deep > d.draft + 0.06 && p.y > 14 && p.y < frame.height - 14 && Math.hypot(x - course(NARROWS), y - NARROWS) > 0.3;
        return { ...p, shown: clear ? shown : 0, text: sounding(10 ** deep), kind: "sounding" };
      }),
      { ...put(course(NARROWS), NARROWS), shown, text: sounding(rounded(capacityAt(d.tide))), kind: "narrows" },
    ]);
    press.draw(d, frame.width, frame.height, at / 1000);
    if (live) wake();
  }

  return {
    open(order: number, tide: number) {
      d.tide = tide;
      wake();
      void line.to("opening", opening, "k", 1, 700, "inOut", 120);
      void line.to("d", d, "draft", Math.log10(order), 900, "out", 520);
    },
    set(tide: number, passes: boolean) {
      void line.to("d", d, "tide", tide, 220, "out");
      void line.to("d", d, "route", Number(passes), 220, "out");
    },
    layout(next: { width: number; height: number }) { frame = next; wake(); },
    stop() { stopped = true; cancelAnimationFrame(raf); line.stop(); },
  };
}
export type Tide = ReturnType<typeof createTide>;
