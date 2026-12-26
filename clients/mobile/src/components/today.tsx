import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Image, ScrollView, StyleSheet, Text, View, useWindowDimensions, type AccessibilityActionEvent, type GestureResponderEvent } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { useRouter } from "expo-router";
import { GLView, type ExpoWebGLRenderingContext } from "expo-gl";
import Svg, { Path } from "react-native-svg";
import { SoftButton } from "@/components/controls";
import { Labels, type LabelsHandle } from "@/components/soundings";
import { clamp } from "@/engraving/motion";
import { createPress } from "@/engraving/press";
import { hoursFrom, nextOpen, sessionAt, tideTable, waterName, waterReason } from "@/engraving/session";
import { createTide, type Tide } from "@/engraving/tide";
import { SAMPLE_ORDER, dollars, ordersFor } from "@/engraving/water";
import { engraving, font, space } from "@/theme";

const LABELS = 13;
const STRIP = 74;
const MARGIN = space[7];
const time = (at: Date) => at.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const weekday = (at: Date, form: "long" | "short" = "long") => at.toLocaleDateString("en-GB", { weekday: form });

/** components.md, Water: how much can move at once, drawn as a river that rises with the US market. */
export function Today() {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const still = useReducedMotion();
  const router = useRouter();
  const [from] = useState(() => new Date());
  const tide = useMemo(() => tideTable(from), [from]);
  const opens = useMemo(() => nextOpen(from), [from]);
  const range = clamp(Math.ceil((opens.getTime() - from.getTime()) / 3_600_000) + 9, 48, 110);
  const [ahead, setAhead] = useState(0);
  const [problem, setProblem] = useState<string>();
  const drawing = useRef<Tide>(undefined);
  const labels = useRef<LabelsHandle>(null);
  const small = height < 720 || width < 375;
  const band = Math.round(clamp(height * 0.3, 170, 290));

  const at = hoursFrom(from, ahead);
  const session = sessionAt(at);
  const orders = ordersFor(SAMPLE_ORDER, tide(ahead));
  const live = ahead === 0;
  const order = dollars(SAMPLE_ORDER);
  const reading =
    orders <= 1 ? `${order} goes through\nin one order${live ? " now" : " at this hour"}.`
      : live ? `${order} takes ${orders} orders now.\nOne from ${weekday(opens)}, ${time(opens)}.`
        : `${order} takes ${orders}\norders at this hour.`;

  useEffect(() => { drawing.current?.set(tide(ahead), ordersFor(SAMPLE_ORDER, tide(ahead)) <= 1); }, [ahead, tide]);
  useEffect(() => { drawing.current?.layout({ width, height: band }); }, [width, band]);
  useEffect(() => () => drawing.current?.stop(), []);

  const start = useCallback((gl: ExpoWebGLRenderingContext) => {
    try {
      drawing.current = createTide(createPress(gl), { width, height: band }, still, (list) => labels.current?.place(list));
      drawing.current.open(SAMPLE_ORDER, tide(0));
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    }
    // The context is made once; a later size arrives through layout().
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const scrub = (event: GestureResponderEvent) => {
    const hours = Math.round(clamp((event.nativeEvent.pageX - MARGIN) / (width - 2 * MARGIN), 0, 1) * range * 4) / 4;
    setAhead(hours < range * 0.015 ? 0 : hours);
  };
  const nudge = (event: AccessibilityActionEvent) => setAhead((hours) => clamp(hours + (event.nativeEvent.actionName === "increment" ? 1 : -1), 0, range));

  return (
    <View style={styles.screen}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={{ paddingTop: Math.max(insets.top, 12), paddingBottom: insets.bottom + 128 }}>
        <View style={styles.head}>
          <Image source={require("../../assets/mark.png") as number} style={styles.mark} accessibilityLabel="Seametry" />
          <Text style={styles.when}>{live ? from.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }) : `${weekday(at)}, ${time(at)}`}</Text>
        </View>
        <Text accessibilityRole="header" maxFontSizeMultiplier={1.15} style={[styles.title, small ? styles.titleSmall : null]}>{waterName[session]}</Text>
        <Text style={styles.reason}>{waterReason[session]}</Text>

        <View style={[styles.band, { height: band }]} accessible accessibilityLabel={`A drawing of a river. ${reading.replace("\n", " ")} Sample water.`}>
          {problem ? <Text style={styles.problem}>The river did not draw: {problem} The reading below still holds.</Text> : <GLView style={StyleSheet.absoluteFill} onContextCreate={start} />}
          <Labels count={LABELS} ref={labels} />
        </View>

        <View style={styles.strip} accessible accessibilityRole="adjustable" accessibilityLabel="Hours ahead" accessibilityValue={{ min: 0, max: range, now: Math.round(ahead), text: live ? "Now" : `${weekday(at)}, ${time(at)}` }}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]} onAccessibilityAction={nudge} testID="hours"
          onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true} onResponderTerminationRequest={() => false} onResponderGrant={scrub} onResponderMove={scrub}>
          <Hours width={width} range={range} ahead={ahead} tide={tide} />
          <Days width={width} range={range} from={from} />
        </View>

        <Text maxFontSizeMultiplier={1.15} style={styles.reading}>{reading}</Text>
        <Text style={styles.source}>Sample water, drawn from the US market&apos;s hours. Measured depth is not connected here yet.</Text>

        <View style={styles.basket}>
          <Text style={styles.empty}>Your basket is empty</Text>
          <View style={styles.slots}>{[40, 25, 12, 12, 11].map((share, i) => <View key={i} style={[styles.slot, { flex: share }]} />)}</View>
        </View>
      </ScrollView>
      <View style={[styles.dock, { paddingBottom: insets.bottom + space[5] }]}>
        <SoftButton onPress={() => router.push("/allocation")}>Check a stock</SoftButton>
      </View>
    </View>
  );
}

function Hours({ width, range, ahead, tide }: { width: number; range: number; ahead: number; tide: (hours: number) => number }) {
  const count = Math.floor((width - 2 * MARGIN) / 4);
  const place = Math.round((ahead / range) * count);
  return (
    <Svg width={width} height={STRIP}>
      {Array.from({ length: count + 1 }, (_, i) => {
        const tall = 12 + ((tide((i / count) * range) + 0.301) / 1.301) * 44 + (i === place ? 8 : 0);
        return <Path key={i} d={`M${MARGIN + (i / count) * (width - 2 * MARGIN)} ${STRIP}v${-tall}`} stroke={engraving.ink} strokeWidth={i === place ? 3.4 : 1.1} />;
      })}
    </Svg>
  );
}

function Days({ width, range, from }: { width: number; range: number; from: Date }) {
  const days = Array.from({ length: range - 1 }, (_, i) => hoursFrom(from, i + 1))
    .map((at, i) => ({ at, x: MARGIN + ((i + 1) / range) * (width - 2 * MARGIN) }))
    .filter(({ at, x }) => at.getHours() === 0 && x > MARGIN + 50 && x < width - MARGIN - 16);
  return (
    <>
      <Text style={[styles.day, { left: MARGIN }]}>Now</Text>
      {days.map(({ at, x }) => <Text key={x} style={[styles.day, styles.dayCentred, { left: x - 20 }]}>{weekday(at, "short")}</Text>)}
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: engraving.paper },
  head: { flexDirection: "row", alignItems: "center", gap: space[4], height: 48, paddingHorizontal: MARGIN },
  mark: { width: 30, height: 30, tintColor: engraving.ink },
  when: { flex: 1, fontFamily: font.drawnUi, fontSize: 15, color: engraving.quiet.paper },
  title: { marginTop: 6, marginLeft: MARGIN - 3, fontFamily: font.drawnLarge, fontSize: 68, lineHeight: 70, letterSpacing: -3.5, color: engraving.ink },
  titleSmall: { fontSize: 58, lineHeight: 60, letterSpacing: -3 },
  reason: { marginTop: space[2], marginHorizontal: MARGIN, fontFamily: font.drawnUi, fontSize: 16, lineHeight: 22, color: engraving.quiet.paper },
  band: { marginTop: space[5], overflow: "hidden" },
  problem: { padding: MARGIN, fontFamily: font.drawnUi, fontSize: 15, color: engraving.quiet.paper },
  strip: { height: STRIP + 28 },
  day: { position: "absolute", top: STRIP + 6, fontFamily: font.drawnUi, fontSize: 13, lineHeight: 16, color: engraving.quiet.paper },
  dayCentred: { width: 40, textAlign: "center" },
  reading: { marginTop: space[4], marginHorizontal: MARGIN, fontFamily: font.drawn, fontSize: 24, lineHeight: 28, letterSpacing: -0.5, color: engraving.ink },
  source: { marginTop: space[3], marginHorizontal: MARGIN, fontFamily: font.drawnUi, fontSize: 13, lineHeight: 18, color: engraving.quiet.paper },
  basket: { marginTop: space[6], marginHorizontal: MARGIN, paddingTop: space[5], borderTopWidth: StyleSheet.hairlineWidth, borderColor: engraving.rule.paper, gap: space[4] },
  empty: { fontFamily: font.drawnUi, fontSize: 17, color: engraving.quiet.paper },
  slots: { flexDirection: "row", gap: 3, height: STRIP },
  slot: { borderWidth: 1, borderStyle: "dashed", borderColor: engraving.rule.paper },
  dock: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: MARGIN, paddingTop: space[4], backgroundColor: engraving.paper, borderTopWidth: StyleSheet.hairlineWidth, borderColor: engraving.rule.paper },
});
