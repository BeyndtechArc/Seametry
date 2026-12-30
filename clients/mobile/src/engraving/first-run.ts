import { clamp, createTimeline, mix } from "./motion";
import { blank, type Drawing, type Press, type Triple } from "./press";
import { NARROWS, SAMPLE_ORDER, capacityAt, course, datum, depth, ordersFor, rounded, sounding, soundings } from "./water";

/** 40, 25, 12, 12 and 11 by length: the sample basket cut along one bar. */
const CUTS = [-1.32, -0.264, 0.396, 0.712, 1.03, 1.32] as const;
const FROZEN_OPEN = 0.34;
/** The meter's ends, as powers of ten: $100 to $500,000. */
export const METER = { low: 2, high: 5.699 } as const;
const FIRST_ORDER = 5_000;
/** How the level arrives: tipped to the right, its bubble at the high end. The bubble runs this far each way. */
const TIPPED = -0.165;
const RUN = 64;
/** A still screen stirs: how long before the first time, how long between, and how many times at most. */
const STIRS = [
  { first: 1300, next: 3400, times: 8 }, { first: 4600, next: 5200, times: 3 }, { first: 4600, next: 5200, times: 3 },
  { first: 4600, next: 5200, times: 3 }, { first: 4600, next: 5200, times: 6 },
] as const;

export type Label = { x: number; y: number; shown: number; text: string; kind: "sounding" | "narrows" | "age" };
/** What the water screen says: the order, where the meter stands, how many orders it takes, and whether the market is open. */
export type Reading = { order: number; at: number; orders: number; open: boolean };
export type Hooks = {
  /** The words and the ground for this scene can change now. */
  onGround: (scene: number) => void;
  onWords: (scene: number) => void;
  onWordsLeave: () => void;
  onLabels: (labels: Label[]) => void;
  onReading: (reading: Reading) => void;
  /** The level's tilt in radians, so one word can lean with it. */
  onTilt: (radians: number) => void;
  /** The first finger lands, or the bubble comes to rest. */
  onTap: (what: "finger" | "bubble", volume: number) => void;
  onMove: () => void;
  onDone: () => void;
};
/** `foot` is where the words begin on most scenes, `waterFoot` where the figure begins on the water. Both are measured up from the bottom. */
export type Frame = { width: number; height: number; head: number; foot: number; waterFoot: number };

export function createFirstRun(press: Press, first: Frame, dark: boolean, still: boolean, hooks: Hooks) {
  let frame = first;
  let scene = 0;
  let busy = false;
  let ready = false;
  let touched = false;
  let quiet = 0;
  let raf = 0;
  let last = 0;
  let stopped = false;
  let grab: { i: number; angle: number; x: number; from: number } | undefined;
  let drag: { x: number; y: number; pull: number; at: number; far: number } | undefined;
  const swings = [0, 0, 0];
  const meter = { at: Math.log10(FIRST_ORDER) };
  let order = 0;
  let open = false;
  let fits: boolean | undefined;
  const hand: { tip?: number; bubble?: number } = {};
  let freed = false;
  let rested = false;
  let stirring = false;
  let tipping = 0;

  const d: Drawing = { ...blank(), dark, cuts: CUTS, bobs: [{ x: -0.672, y: 0, angle: 0 }, { x: 0, y: 0, angle: 0 }, { x: 0.672, y: 0.3, angle: 0 }] };

  const now = () => performance.now();
  const wake = () => { if (!raf && !stopped) raf = requestAnimationFrame(tick); };
  const line = createTimeline(now, wake, still);
  const { wait, rest } = line;
  type Dial = "travel" | "finger" | "bobsIn" | "drop" | "level" | "draft" | "tide" | "route" | "pull" | "cool" | "tilt" | "bubble" | "settled" | "fade";
  const turn = (dial: Dial, to: number, ms: number, curve?: "inOut" | "out" | "in", delay?: number) => line.to("d", d as Record<Dial, number>, dial, to, ms, curve, delay);

  function layout(next: Frame) {
    frame = next;
    const { width: w, height: h, head, foot } = next;
    const top = h - foot;
    const half = w / 2;
    const chart: [number, number] = [head, h - next.waterFoot];
    const stand = Math.min((w - 22) / 372, (top - head) / 196);
    const share = Math.min(w * 0.5, top / 3.02);
    d.chart = chart;
    d.stand = [half, head + (top - head) * 0.44 - 4 * stand, stand];
    d.views = [
      [half + 2, top - 26 - 1.46 * share, share],
      [half, top - 92, Math.min(half, (top - 92 - head - 18) / 1.77)],
      [half, mix(chart[0], chart[1], 0.53), half],
      [half - 6, head + (top - head) * 0.47, Math.min(w * 0.48, top * (h < 660 ? 0.3 : 0.33))],
      [0, 0, 1], [half, 0, half], [0, 0, 1],
    ];
    labels();
    wake();
  }

  // The string, from the rail to the tip.
  const string = (b: Drawing["bobs"][number]) => (d.views[1][1] - d.chart[0]) / d.views[1][2] - b.y;
  const sway = (b: Drawing["bobs"][number]) => string(b) * Math.sin(b.angle);

  function swing(dt: number) {
    let live = false;
    for (let s = 0; s < 3; s += 1) {
      const step = dt / 3;
      d.bobs.forEach((b, i) => {
        if (grab?.i === i) {
          swings[i] = ((grab.angle - b.angle) / step) * 0.3;
          b.angle += (grab.angle - b.angle) * 0.35;
          live = true;
          return;
        }
        swings[i] += (-26 * Math.sin(b.angle) - 0.9 * swings[i]) * step;
        b.angle += swings[i] * step;
        if (Math.abs(b.angle) + Math.abs(swings[i]) * 0.1 > 0.0006) live = true;
        else b.angle = swings[i] = 0;
      });
      for (const left of [0, 1]) knockTogether(left, left + 1);
    }
    return live;
  }

  function knockTogether(p: number, q: number) {
    const [a, b] = [d.bobs[p], d.bobs[q]];
    const gap = b.x + sway(b) - (a.x + sway(a));
    if (gap >= 0.668) return;
    const push = (0.668 - gap) / string(a) / 2;
    if (grab?.i !== p) a.angle -= grab?.i === q ? 2 * push : push;
    if (grab?.i !== q) b.angle += grab?.i === p ? 2 * push : push;
    if (swings[p] <= swings[q]) return;
    [swings[p], swings[q]] = [swings[q] * 0.92, swings[p] * 0.92];
  }

  function tick(at: number) {
    raf = 0;
    if (stopped) return;
    const dt = Math.min(0.09, (at - last) / 1000 || 0.016);
    last = at;
    let live = line.step(now());
    if (scene === 1 || d.to === 1) live = swing(dt) || live;
    if (d.route > 0 && !still) live = true;
    if (scene === 4) live = settle(dt) || live;
    if (scene === 4 || d.to === 4) hooks.onTilt(d.tilt);
    labels();
    press.draw(d, frame.width, frame.height, at / 1000);
    if (live) wake();
  }

  function labels() {
    const river = d.views[2];
    const onRiver = d.from === 2 && d.change === 0;
    const inside = (y: number) => y > d.chart[0] + 14 && y < d.chart[1] - 14;
    const place = (view: Triple, x: number, y: number) => ({ x: view[0] + x * view[2], y: view[1] - y * view[2] });
    const list: Label[] = soundings.map(([x, y]) => {
      const at = place(river, x, y);
      const deep = depth(x, y) + d.tide + datum;
      const shown = onRiver && deep > d.draft + 0.06 && inside(at.y) && Math.hypot(x - course(NARROWS), y - NARROWS) > 0.3;
      return { ...at, shown: Number(shown), text: sounding(10 ** deep), kind: "sounding" };
    });
    list.push({ ...place(river, course(NARROWS), NARROWS), shown: Number(onRiver), text: sounding(rounded(capacityAt(d.tide))), kind: "narrows" });
    const settled = scene === 1 && d.change === 0 && d.level > 0.5;
    d.bobs.forEach((b, i) => {
      const at = place(d.views[1], b.x + sway(b), b.y);
      list.push({ x: clamp(at.x, 40, frame.width - 40), y: at.y + 12, shown: settled ? (i === 2 ? 0.55 : 1) : 0, text: ["2s", "4s", "3d"][i], kind: "age" });
    });
    hooks.onLabels(list);
  }

  // ---- 0. The hand. It is there from the first moment, and only its first finger moves.
  async function finger(height = 0.9, slow = 1) {
    if (!ready || still || d.from !== 0 || d.change !== 0) return;
    await turn("finger", height, 260 * slow, "out");
    await wait(70);
    await turn("finger", 0, 110, "in");
    if (scene === 0 && !busy) hooks.onTap("finger", 0.5 + height * 0.5);
  }

  // ---- 2. The water
  const read = () => hooks.onReading({ order, at: meter.at, orders: ordersFor(order, Number(open)), open });
  function flow(ms: number) {
    const passes = order <= capacityAt(d.tide) * 1.001;
    if (fits !== undefined && fits !== passes) hooks.onMove();
    fits = passes;
    void turn("route", Number(passes), ms, "out");
  }
  /** Sets the order from a power of ten. The meter follows the thumb; the figure moves in round steps. */
  function setOrder(at: number) {
    meter.at = clamp(at, METER.low, METER.high);
    const next = rounded(10 ** meter.at);
    if (next !== order) {
      order = next;
      void turn("draft", Math.log10(order), 160, "out");
      flow(180);
    }
    read();
  }
  async function turnDay() {
    if (busy || scene !== 2) return;
    open = !open;
    hooks.onMove();
    if (!open) { line.cancel("d", "route"); d.route = 0; }
    await turn("tide", Number(open), 900);
    if (scene !== 2) return;
    flow(240);
    read();
  }
  /** The meter runs up once to an order that needs several tries overnight. */
  async function runUp() {
    const from = Math.log10(FIRST_ORDER);
    const to = Math.log10(SAMPLE_ORDER);
    const climb = { k: 0 };
    void line.to("climb", climb, "k", 1, 1700);
    while (climb.k < 1 && scene === 2 && !touched && !stopped) { setOrder(mix(from, to, climb.k)); await wait(16); }
    if (scene === 2 && !touched) setOrder(to);
  }

  // ---- 4. The level. The bubble runs to the high side, and is slow to stop, as a real one is.
  function settle(dt: number) {
    if (still) { Object.assign(d, { tilt: 0, bubble: 0, speed: 0, settled: 1 }); return false; }
    const held = hand.tip !== undefined || hand.bubble !== undefined;
    const steps = Math.max(1, Math.ceil(dt / 0.012));
    const h = dt / steps;
    for (let i = 0; i < steps; i += 1) {
      if (freed) {
        const [pull, drag] = hand.tip === undefined ? [9, 4.6] : [46, 11];
        tipping += (((hand.tip ?? 0) - d.tilt) * pull - tipping * drag) * h;
        d.tilt += tipping * h;
      }
      const high = clamp(d.tilt * 520, -RUN, RUN);
      const thumb = hand.bubble === undefined ? 0 : (hand.bubble - d.bubble) * 60 - d.speed * 9;
      d.speed += ((high - d.bubble) * 15 - d.speed * 3.3 + thumb) * h;
      d.bubble += d.speed * h;
      if (Math.abs(d.bubble) > RUN + 5) { d.bubble = (RUN + 5) * Math.sign(d.bubble); d.speed *= -0.18; }
    }
    if (!freed) return Math.abs(d.speed) > 0.2;
    const away = Math.max(Math.abs(d.bubble), Math.abs(d.speed) * 0.22, Math.abs(d.tilt) * 420, Math.abs(tipping) * 60);
    if (!held && away < 1.1 && !rested) {
      rested = true;
      void turn("settled", 1, 260, "out");
      if (!stirring) hooks.onTap("bubble", 1);
    }
    if (!held && away < 1.1) stirring = false;
    if (away > 9 && rested) { rested = false; void turn("settled", 0, 300, "out"); }
    if (held || away >= 0.12) return true;
    d.tilt = d.bubble = d.speed = tipping = 0;
    return false;
  }
  /** The button is pressed before the bubble has found the middle: it is brought there. */
  async function bringLevel() {
    hand.tip = hand.bubble = undefined;
    if (still || (rested && Math.abs(d.bubble) < 3)) return;
    freed = false;
    rested = true;
    d.speed = tipping = 0;
    void turn("tilt", 0, 420);
    void turn("bubble", 0, 520);
    await turn("settled", 1, 540);
    hooks.onTap("bubble", 1);
    await wait(140);
  }

  const idleHere = (at: number) => scene === at && !busy && !drag && !touched && !stopped;
  const arrive = [
    async () => {},
    async () => {},
    async () => { await rest(700); if (idleHere(2)) await runUp(); },
    async () => { await rest(900); if (idleHere(3)) { await turn("pull", FROZEN_OPEN, 900); hooks.onMove(); } },
    async () => { await rest(520); if (scene === 4 && !busy) { freed = true; wake(); } },
  ];
  const stir = [
    async () => { await finger(0.9); await wait(160); await finger(0.45, 0.7); },
    async () => { swings[2] = 1.15; wake(); },
    async () => { if (!touched) await turnDay(); },
    async () => { const at = d.pull; await turn("pull", at + 0.055, 420); await turn("pull", at, 520); },
    async () => { if (!rested || !freed) return; stirring = true; tipping += 0.055; wake(); },
  ];
  /** Nothing has to be touched. A picture that has been still for a while stirs, to show that it can be. */
  async function idle() {
    quiet += 1;
    const turnOf = quiet;
    const at = scene;
    if (still) return;
    const pace = STIRS[at];
    for (let k = 0; k < pace.times; k += 1) {
      await rest(k ? pace.next : pace.first);
      if (turnOf !== quiet || scene !== at || busy || drag || stopped) return;
      await stir[at]();
    }
  }

  const changes = [
    async () => {
      line.cancel("d", "finger");
      d.finger = 0;
      await wait(120);
      Object.assign(d, { to: 1, change: 1, travel: 0, bobsIn: 0 });
      [0.2, -0.08, 0.16].forEach((angle, i) => { d.bobs[i].angle = still ? 0 : angle; swings[i] = 0; });
      void turn("bobsIn", 1, 900, "out", 430);
      void wait(330).then(() => hooks.onGround(1));
      await turn("travel", frame.height + 40, 760, "in");
      Object.assign(d, { from: 1, change: 0 });
      void turn("level", 1, 400, "out", 260);
    },
    async () => {
      const [, y, size] = d.views[1];
      d.level = 0;
      await turn("drop", 0.4, 240, "in");
      hooks.onMove();
      Object.assign(d, { origin: [frame.width / 2, y + 0.4 * size], travel: 0, draft: 2.6, route: 0, tide: 0, to: 2, change: 2 });
      fits = undefined;
      open = false;
      order = 0;
      void wait(380).then(() => hooks.onGround(2));
      await turn("travel", frame.height * 1.35, 950);
      Object.assign(d, { from: 2, change: 0, drop: 0 });
      setOrder(Math.log10(still ? SAMPLE_ORDER : FIRST_ORDER));
      void turn("draft", Math.log10(order), 900, "out");
    },
    async () => {
      d.route = 0;
      line.cancel("d", "route");
      void turn("draft", -4, 460);
      Object.assign(d, { to: 3, change: 3, travel: frame.height, cool: 0, pull: 0 });
      void wait(420).then(() => hooks.onGround(3));
      await turn("travel", 74, 760);
      Object.assign(d, { from: 3, change: 0 });
      void turn("cool", 1, 700);
    },
    async () => {
      void turn("pull", 0, 360);
      freed = rested = stirring = false;
      tipping = 0;
      hand.tip = hand.bubble = undefined;
      Object.assign(d, { fade: 1, to: 4, change: 4, travel: 0, speed: 0, tilt: still ? 0 : TIPPED, bubble: still ? 0 : -RUN, settled: Number(still) });
      void wait(330).then(() => hooks.onGround(4));
      await turn("travel", frame.height, 820);
      Object.assign(d, { from: 4, change: 0 });
    },
  ];

  async function next() {
    if (busy) return;
    busy = true;
    touched = false;
    quiet += 1;
    if (scene === 4) await bringLevel();
    hooks.onWordsLeave();
    if (scene === 4) {
      await turn("fade", 0, 420);
      hooks.onDone();
      return;
    }
    await changes[scene]();
    scene += 1;
    hooks.onWords(scene);
    busy = false;
    wake();
    void arrive[scene]();
    void idle();
  }

  const onLevel = (x: number, y: number) => [(x - d.stand[0]) / d.stand[2], (d.stand[1] - y) / d.stand[2]];

  const down = [
    () => { void finger(1); },
    (x: number) => {
      const [cx, , size] = d.views[1];
      const away = d.bobs.map((b) => Math.abs((x - cx) / size - b.x - sway(b)));
      const i = away.indexOf(Math.min(...away));
      grab = { i, angle: d.bobs[i].angle, x, from: d.bobs[i].angle };
    },
    () => {},
    () => {},
    // A thumb on the glass pushes the bubble; anywhere else it tips the bed.
    (x: number, y: number) => {
      freed = true;
      stirring = false;
      const [across, up] = onLevel(x, y);
      if (Math.abs(up) < 46 && Math.abs(across) < 104) hand.bubble = clamp(across, -RUN - 2, RUN + 2);
      else hand.tip = d.tilt;
    },
  ];
  const move = [
    () => {},
    (x: number) => { if (grab) grab.angle = clamp(grab.from + (x - grab.x) / d.views[1][2] / string(d.bobs[grab.i]), -0.62, 0.62); },
    (x: number) => { if (drag && drag.far > 7) setOrder(drag.at + ((x - drag.x) / frame.width) * 3); },
    (x: number, y: number) => {
      if (!drag) return;
      line.cancel("d", "pull");
      d.pull = clamp(drag.pull + (Math.hypot(x - drag.x, y - drag.y) / 210) * (drag.pull > 0.3 ? Math.sign(y - drag.y || 1) : 1), 0, 1.1);
    },
    (x: number, y: number) => {
      if (!drag) return;
      if (hand.bubble === undefined) hand.tip = clamp(((drag.x - x) / frame.width) * 0.62, -0.2, 0.2);
      else hand.bubble = clamp(onLevel(x, y)[0], -RUN - 2, RUN + 2);
    },
  ];
  const up = [
    () => {},
    () => { grab = undefined; },
    (from: NonNullable<typeof drag>) => { if (from.far < 8) void turnDay(); },
    (from: NonNullable<typeof drag>) => { const tap = from.far < 8; void turn("pull", (tap ? from.pull <= 0.15 : d.pull > 0.12) ? FROZEN_OPEN : 0, 460, "out"); },
    () => { hand.tip = hand.bubble = undefined; },
  ];

  layout(first);
  press.prepare(0, 0, 0);

  return {
    layout,
    /** The finger's poses have arrived. They are heavy, so the first screen does not wait for them. */
    furnish() { ready = true; },
    /** Compiles the later pictures one at a time while the first is on screen. */
    warm() {
      const later = [[0, 1, 1], [1, 1, 0], [1, 2, 2], [2, 2, 0], [2, 3, 3], [3, 3, 0], [3, 4, 4], [4, 4, 0]] as const;
      const one = (i: number) => { if (stopped || i >= later.length) return; const [from, to, change] = later[i]; press.prepare(from, to, change); setTimeout(() => one(i + 1), 60); };
      setTimeout(() => one(0), 500);
    },
    begin() { wake(); void idle(); },
    next,
    /** The meter under the figure, set by a thumb or a screen reader. */
    meter: {
      set(at: number) { if (busy || scene !== 2) return; touched = true; quiet += 1; setOrder(at); },
      nudge(by: number) { if (busy || scene !== 2) return; touched = true; quiet += 1; setOrder(Math.log10(order) + by); },
      turnDay() { touched = true; quiet += 1; void turnDay(); },
    },
    touch: {
      down(x: number, y: number) { if (busy || (scene !== 2 && y > frame.height - frame.foot)) return; touched = true; quiet += 1; drag = { x, y, pull: d.pull, at: meter.at, far: 0 }; down[scene](x, y); wake(); },
      move(x: number, y: number) { if (!drag) return; drag.far = Math.max(drag.far, Math.hypot(x - drag.x, y - drag.y)); move[scene](x, y); wake(); },
      up() { if (!drag) return; const from = drag; drag = undefined; up[scene](from); void idle(); wake(); },
    },
    stop() { stopped = true; cancelAnimationFrame(raf); line.stop(); },
  };
}
export type FirstRun = ReturnType<typeof createFirstRun>;
