import type { ExpoWebGLRenderingContext } from "expo-gl";
import { fragmentSource, vertexSource } from "./shader";
import { datum } from "./water";

/** A decoded picture: a file the native layer reads, or a bitmap the browser made. */
export type Plate = { source: unknown; width: number; height: number };
export type Plates = Partial<Record<"hand" | "handEdges" | "certificate" | "weights" | "lift" | "liftEdges", Plate>>;
export type Triple = [number, number, number];

/** Everything the shader reads, in points unless it says otherwise. */
export type Drawing = {
  from: number; to: number; change: number; travel: number; origin: [number, number];
  views: Triple[]; chart: [number, number];
  dark: boolean;
  /** How far the first finger is lifted, 0 to 1. */
  finger: number;
  bobs: { x: number; y: number; angle: number }[]; bobsIn: number; drop: number; level: number;
  draft: number; tide: number; route: number;
  pull: number; cool: number; cuts: readonly number[];
  /** The spirit level: its centre and scale, then its tilt, where the bubble is, how fast it goes and how settled it is. */
  stand: Triple; tilt: number; bubble: number; speed: number; settled: number;
  fade: number;
};

/** The parts every scene starts from. */
export const blank = (): Drawing => ({
  from: 0, to: 0, change: 0, travel: 0, origin: [0, 0], views: [], chart: [0, 0], dark: false, finger: 0,
  bobs: [0, 0, 0].map(() => ({ x: 0, y: 0, angle: 0 })), bobsIn: 0, drop: 0, level: 0, draft: 4, tide: 0, route: 0,
  pull: 0, cool: 1, cuts: [0, 0, 0, 0, 0, 0], stand: [0, 0, 1], tilt: 0, bubble: 0, speed: 0, settled: 0, fade: 1,
});

const units = ["hand", "handEdges", "certificate", "weights", "lift", "liftEdges"] as const;
const samplers = ["tHand", "tHandB", "tCert", "tBar", "tLiftA", "tLiftB"] as const;
/** The finger poses and depths are packed across two channels, so they are read texel by texel and never blended by the GPU. */
const packed = new Set<string>(["hand", "lift", "liftEdges"]);
const mipped = new Set<string>(["certificate", "weights"]);

export function createPress(gl: ExpoWebGLRenderingContext) {
  type Program = { program: WebGLProgram; at: Map<string, WebGLUniformLocation> };
  const programs = new Map<string, Program>();
  const textures = new Map<string, WebGLTexture>();
  let current: Program | undefined;

  const compile = (type: number, source: string) => {
    const shader = gl.createShader(type);
    if (!shader) throw new Error("The phone's graphics context was lost before the engraving could be prepared.");
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(`The engraving did not compile: ${gl.getShaderInfoLog(shader)}`);
    return shader;
  };

  const prepare = (from: number, to: number, change: number) => {
    const key = [from, change ? to : from, change].join();
    const known = programs.get(key);
    if (known) return known;
    const program = gl.createProgram();
    if (!program) throw new Error("The phone's graphics context was lost before the engraving could be prepared.");
    gl.attachShader(program, compile(gl.VERTEX_SHADER, vertexSource));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragmentSource(from, to, change)));
    gl.bindAttribLocation(program, 0, "a");
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`The engraving did not link: ${gl.getProgramInfoLog(program)}`);
    const at = new Map<string, WebGLUniformLocation>();
    const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < count; i += 1) {
      const name = gl.getActiveUniform(program, i)?.name;
      const location = name && gl.getUniformLocation(program, name);
      if (name && location) at.set(name.replace("[0]", ""), location);
    }
    gl.useProgram(program);
    samplers.forEach((name, unit) => { const location = at.get(name); if (location) gl.uniform1i(location, unit); });
    const made = { program, at };
    programs.set(key, made);
    current = made;
    return made;
  };

  const settle = (name: string) => {
    const smooth = packed.has(name) ? gl.NEAREST : gl.LINEAR;
    if (mipped.has(name)) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mipped.has(name) ? gl.LINEAR_MIPMAP_LINEAR : smooth);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, smooth);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  };
  const bind = (name: (typeof units)[number]) => {
    gl.activeTexture(gl.TEXTURE0 + units.indexOf(name));
    const known = textures.get(name);
    if (known) { gl.bindTexture(gl.TEXTURE_2D, known); return; }
    const made = gl.createTexture();
    if (made) textures.set(name, made);
    gl.bindTexture(gl.TEXTURE_2D, made);
  };

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  return {
    prepare,
    load(plates: Plates) {
      for (const [name, plate] of Object.entries(plates) as [keyof Plates, Plate][]) {
        bind(name);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, plate.source as TexImageSource);
        settle(name);
      }
    },
    draw(d: Drawing, width: number, height: number, seconds: number) {
      const wanted = prepare(d.from, d.to, d.change);
      if (current !== wanted) { gl.useProgram(wanted.program); current = wanted; }
      const { at } = wanted;
      const f = (name: string, ...v: number[]) => {
        const location = at.get(name);
        if (!location) return;
        if (v.length === 1) gl.uniform1f(location, v[0]);
        else if (v.length === 2) gl.uniform2f(location, v[0], v[1]);
        else gl.uniform4f(location, v[0], v[1], v[2], v[3]);
      };
      const list = (name: string, v: number[], size: 1 | 3) => {
        const location = at.get(name);
        if (!location) return;
        if (size === 1) gl.uniform1fv(location, new Float32Array(v));
        else gl.uniform3fv(location, new Float32Array(v));
      };
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      f("uRes", width, height); f("uDpr", gl.drawingBufferWidth / width); f("uTime", seconds % 100);
      f("uT", d.travel); f("uPt", ...d.origin); f("uDark", d.dark ? 1 : 0); f("uChart", ...d.chart);
      list("uV", d.views.flat(), 3);
      f("uCert", 1); f("uFing", d.finger);
      list("uBob", d.bobs.flatMap((b) => [b.x, b.y, b.angle]), 3); f("uBobIn", d.bobsIn); f("uDrop", d.drop); f("uFlat", d.level);
      f("uDraft", d.draft); f("uTide", d.tide + datum); f("uRoute", d.route);
      f("uPull", d.pull); f("uCool", d.cool); list("uCut", [...d.cuts], 1);
      list("uPod", d.stand, 3); f("uLevel", d.tilt, d.bubble, d.speed, d.settled); f("uFade", d.fade);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.endFrameEXP();
    },
  };
}
export type Press = ReturnType<typeof createPress>;
