import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Image, Pressable, StyleSheet, Text, View, useWindowDimensions, type GestureResponderEvent } from "react-native";
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { GLView, type ExpoWebGLRenderingContext } from "expo-gl";
import { ActedTitle, type Line } from "@/components/acted-title";
import { SoftButton } from "@/components/controls";
import { Meter, meterHeight, type MeterHandle } from "@/components/meter";
import { Labels, type LabelsHandle } from "@/components/soundings";
import { createFirstRun, type FirstRun as Scenes, type Frame, type Reading } from "@/engraving/first-run";
import { firstPlates, laterPlates } from "@/engraving/plates";
import { createPress } from "@/engraving/press";
import { createSounds } from "@/engraving/sound";
import { engraving, font, space } from "@/theme";

type Ground = "paper" | "lilac" | "acid" | "ink";
type Words = { title?: readonly [Line, Line]; line?: string; action: string; ground: Ground };

/** Broken by hand: a title's second line runs a little past its first, and the line under it ends on the shorter one. */
const scenes: Words[] = [
  { title: [["Someone still"], ["has a ", { word: "hand", act: "lean" }, " on it."]], line: "Issuers can freeze, pause or take back many\ntokenized stocks. We show you which.", action: "Check the price", ground: "paper" },
  { title: [["Two prices agree."], ["The third is ", { word: "stale", act: "fade" }, "."]], line: "Seametry compares independent sources\nand shows how old each one is.", action: "Check the depth", ground: "lilac" },
  { action: "Pour a basket", ground: "acid" },
  { title: [["One is frozen."], ["Four still ", { word: "move.", act: "lean" }]], line: "A freeze stops the stock it lands on,\nnot the basket around it.", action: "Get it level", ground: "ink" },
  { title: [["Get it dead ", { word: "level", act: "tip" }], ["before you ", { word: "sign", act: "lean" }, " it."]], line: "Control, price and depth settle first.\nYour wallet comes last.", action: "Open Seametry", ground: "paper" },
];
const LABELS = 16;
/** The longest line under a title, in ems. */
const LONGEST = 19.5;

/** components.md, First run: five drawn scenes. Each plays by itself, and the button is ready from the first moment. */
export function FirstRun({ onDone }: { onDone: () => void }) {
  const { width, height, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const still = useReducedMotion();
  const small = height < 720 || width < 375;
  const [ground, setGround] = useState(0);
  const [words, setWords] = useState(0);
  const [problem, setProblem] = useState<string>();
  const run = useRef<Scenes>(undefined);
  const labels = useRef<LabelsHandle>(null);
  const meter = useRef<MeterHandle>(null);
  const reading = useRef<Reading>(undefined);
  const tilt = useSharedValue(0);
  const sounds = useMemo(createSounds, []);
  const arriving = useSharedValue(1);
  const early = useRef(false);
  const done = useRef(onDone);
  done.current = onDone;

  const title = small ? 36 : 44;
  // The text under a title grows with the phone's own text size for as long as its longest line still fits.
  const plain = small ? 15 : 16;
  const line = plain * Math.min(1.15, Math.max(1, fontScale), (width - 2 * space[7]) / (plain * LONGEST));
  const block = 2 * Math.round(title * 0.98) + (small ? 8 : 12) + 2 * Math.round(line * 1.36) + space[6];
  const under = 64 + space[6] + insets.bottom;
  const foot = block + under;
  const waterFoot = 18 + meterHeight(small) + space[6] + under;
  const head = Math.max(insets.top, 14) + 52;
  const frame: Frame = useMemo(() => ({ width, height, head, foot, waterFoot }), [width, height, head, foot, waterFoot]);
  const latest = useRef(frame);
  latest.current = frame;

  useEffect(() => { run.current?.layout(frame); }, [frame]);
  useEffect(() => () => { run.current?.stop(); sounds.release(); }, [sounds]);

  const start = useCallback(async (gl: ExpoWebGLRenderingContext) => {
    try {
      const press = createPress(gl);
      press.load(await firstPlates());
      const made = createFirstRun(press, latest.current, false, still, {
        onGround: setGround,
        onWords: (scene) => { setWords(scene); arriving.value = withTiming(1, { duration: still ? 0 : 500, easing: Easing.bezier(0.32, 0.72, 0, 1) }); },
        onWordsLeave: () => { arriving.value = withTiming(0, { duration: still ? 0 : 200 }); },
        onLabels: (list) => labels.current?.place(list),
        onReading: (now) => { reading.current = now; meter.current?.read(now); },
        onTilt: (radians) => { tilt.value = radians; },
        onTap: sounds.tap, onMove: sounds.move,
        onDone: () => done.current(),
      });
      run.current = made;
      made.warm();
      made.begin();
      if (early.current) void made.next();
      press.load(await laterPlates());
      made.furnish();
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    }
  }, [arriving, sounds, still, tilt]);

  const now = scenes[words];
  const shade = scenes[ground].ground;
  const ink = shade === "ink" ? engraving.bone : engraving.ink;
  const wordsStyle = useAnimatedStyle(() => ({ opacity: arriving.value, transform: [{ translateY: (1 - arriving.value) * 10 }] }));
  const touch = (at: "down" | "move") => (event: GestureResponderEvent) => run.current?.touch[at](event.nativeEvent.pageX, event.nativeEvent.pageY);
  const setOrder = useCallback((at: number) => run.current?.meter.set(at), []);
  const nudgeOrder = useCallback((by: number) => run.current?.meter.nudge(by), []);
  const turnDay = useCallback(() => run.current?.meter.turnDay(), []);
  // A press before the drawing has loaded is kept, not lost and not taken for a skip.
  const next = () => {
    if (problem) return done.current();
    if (run.current) void run.current.next();
    else early.current = true;
  };

  return (
    <View style={[styles.screen, { backgroundColor: engraving[shade] }]}>
      <StatusBar style={shade === "ink" ? "light" : "dark"} />
      {problem ? null : <GLView style={StyleSheet.absoluteFill} onContextCreate={(gl) => void start(gl)} />}
      <Labels count={LABELS} ref={labels} />
      <View style={StyleSheet.absoluteFill} testID="drawing" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
        onStartShouldSetResponder={() => true} onResponderTerminationRequest={() => false}
        onResponderGrant={touch("down")} onResponderMove={touch("move")} onResponderRelease={() => run.current?.touch.up()} onResponderTerminate={() => run.current?.touch.up()} />

      <View style={[styles.top, { top: Math.max(insets.top, 14) + 2 }]} pointerEvents="box-none">
        <Image source={require("../../assets/mark.png") as number} style={[styles.mark, { tintColor: ink }]} accessibilityLabel="Seametry" />
        {ground === 2 ? <Text style={[styles.asks, { color: ink }]}>How much can move at once</Text> : null}
        <Pressable accessibilityRole="button" hitSlop={8} onPress={() => done.current()} style={styles.skip}>
          <Text style={[styles.skipLabel, { color: ink }]}>Skip</Text>
        </Pressable>
      </View>

      <Animated.View style={[styles.words, { bottom: insets.bottom + space[6] }, wordsStyle]} pointerEvents="box-none">
        {now.title ? (
          <>
            <ActedTitle lines={now.title} size={title} color={ink} ground={engraving[shade]} tilt={tilt} />
            <Text allowFontScaling={false} style={[styles.line, { color: engraving.quiet[shade], fontSize: line, lineHeight: Math.round(line * 1.36), marginTop: small ? 8 : 12 }]}>
              {problem ? `The drawing did not load, and everything else works. ${problem}` : now.line}
            </Text>
          </>
        ) : (
          <View style={styles.water} pointerEvents="box-none">
            <Meter ref={(made) => { meter.current = made; if (made && reading.current) made.read(reading.current); }} width={width} small={small} onSet={setOrder} onNudge={nudgeOrder} onTurnDay={turnDay} />
          </View>
        )}
        <SoftButton ground={shade} onPress={next}>{now.action}</SoftButton>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, overflow: "hidden" },
  top: { position: "absolute", left: space[7], right: space[4], flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  mark: { width: 30, height: 30 },
  asks: { fontFamily: font.drawnUi, fontSize: 15 },
  skip: { minHeight: 44, justifyContent: "center", paddingHorizontal: space[4] },
  skipLabel: { fontFamily: font.drawnUi, fontSize: 15 },
  words: { position: "absolute", left: space[7], right: space[7] },
  water: { marginBottom: space[6] },
  line: { fontFamily: font.drawnUi, marginBottom: space[6] },
});
