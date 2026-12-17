import { memo, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { G, Path } from "react-native-svg";
import { tokens } from "@shared/tokens";
import { colors, font, fontSize, size, space } from "@/theme";
import { ContinueButton } from "./controls";

const illustration = [
  { symbol: "AAPLon", weight: 50 },
  { symbol: "AAOIon", weight: 20 },
  { symbol: "ABNBon", weight: 15 },
  { symbol: "AALon", weight: 10 },
  { symbol: "ABTon", weight: 5 },
];

function point(radius: number, angle: number) {
  const a = angle * Math.PI / 180;
  return Math.round(radius * Math.cos(a)) + "," + Math.round(radius * Math.sin(a));
}

function arc(radius: number, start: number, end: number) {
  return "M" + point(radius, start) + "A" + radius + " " + radius + " 0 0 1 " + point(radius, end);
}

// Only the five cut positions change. Group the engraving into paths instead
// of mounting hundreds of native views or shipping a movie with the app.
function engrave() {
  let start = 66;
  return illustration.map(({ weight }) => {
    const a = start;
    const b = a + weight * 3.6;
    start = b;
    const outline = arc(410, a, b) + "L" + point(124, b) + "A124 124 0 0 0 " + point(124, a) + "Z";
    let rim = "";
    let ridges = "";
    for (let j = 0; j < weight; j++) {
      const angle = a + (j + 0.5) * 3.6;
      rim += "M" + point(372, angle) + "L" + point(399, angle);
      if (Math.sin(angle * Math.PI / 180) > 0) {
        ridges += "M" + point(410, angle) + "v58";
        const edge = (degrees: number) => {
          const [x, y] = point(410, degrees).split(",");
          return x + "," + (Number(y) + 58);
        };
        ridges += "M" + edge(angle - 1.8) + "L" + edge(angle + 1.8);
      }
    }
    let scroll = "";
    for (let k = 0; k < 7; k++) {
      for (let j = 0; j <= weight * 3; j++) {
        const degree = a + j * 1.2;
        const theta = degree * Math.PI / 180;
        const radius = 252 + 80 * Math.cos(15 * theta + k * 0.18) * Math.cos(5 * theta);
        scroll += (j === 0 ? "M" : "L") + point(radius, degree);
      }
    }
    const rings = [138, 151, 350, 361, 404].map((r) => arc(r, a, b)).join("");
    return { outline, rings, rim, scroll, ridges, offset: point(60, (a + b) / 2) };
  });
}

const Engraving = memo(function Engraving({ selected }: { selected: number }) {
  const [cuts] = useState(engrave);
  const [still, setStill] = useState(true);
  const motion = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => { if (alive) setStill(value); }).catch(() => {});
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", setStill);
    return () => { alive = false; subscription.remove(); };
  }, []);
  useEffect(() => {
    if (still || selected < 0) {
      motion.setValue(1);
      return;
    }
    motion.setValue(0);
    const animation = Animated.timing(motion, {
      toValue: 1, duration: tokens.motion.duration.sheet, useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [selected, still, motion]);

  const active = cuts[selected];
  const [dx, dy] = active ? active.offset.split(",").map(Number) : [0, 0];
  const { width, height } = useWindowDimensions();
  const compact = height < 700;
  const diameter = Math.min(width - 2 * space[6], compact ? 204 : 420);
  const travel = (pixels: number) => motion.interpolate({ inputRange: [0, 1], outputRange: [0, pixels * diameter / 980] });
  function slice(index: number) {
    const cut = cuts[index];
    return (
      <G key={index} stroke={selected === index ? colors.text.onTouch : colors.text.primary} fill="none" strokeWidth={2}>
        <Path d={cut.ridges} strokeWidth={3} />
        <Path d={cut.outline} fill={selected === index ? colors.accent.touch : colors.surface.sheet} strokeWidth={3} />
        <Path d={cut.rings + cut.scroll} />
        <Path d={cut.rim} strokeWidth={4} />
      </G>
    );
  }
  return (
    <View accessible={false} style={[styles.die, { width: diameter }]}>
      <Svg width="100%" height="100%" viewBox="-490 -333 980 712">
        <G transform="scale(1 .64)" fill="none" stroke={colors.text.tertiary} strokeWidth={2}>
          <Path d="M-124 0A124 124 0 0 0 124 0" />
          {cuts.map((_, index) => selected === index ? null : slice(index))}
        </G>
      </Svg>
      {active && (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { transform: [
          { translateX: travel(dx) }, { translateY: travel(dy * .64) },
        ] }]}>
          <Svg width="100%" height="100%" viewBox="-490 -333 980 712">
            <G transform="scale(1 .64)">{slice(selected)}</G>
          </Svg>
        </Animated.View>
      )}
      <View style={styles.center} pointerEvents="none">
        <Text maxFontSizeMultiplier={1.1} style={[styles.monogram, compact && styles.smallMark]}>{selected < 0 ? "S" : illustration[selected].weight + "%"}</Text>
      </View>
    </View>
  );
});

export function BasketStudy({ onEnter }: { onEnter: () => void }) {
  const [selected, select] = useState(-1);
  const holding = illustration[selected];
  const compact = useWindowDimensions().height < 700;
  return (
    <SafeAreaView style={styles.page}>
      <ScrollView contentContainerStyle={styles.body}>
        <View style={[styles.head, compact && styles.tight]}>
          <Text style={styles.brand}>Seametry</Text>
          <Text style={styles.note}>Example allocation</Text>
        </View>
        <Text accessibilityRole="header" style={[styles.title, compact && styles.shortTitle]}>Inside a basket</Text>
        <Text style={styles.description}>Tap a holding to simulate a freeze.</Text>
        <Engraving selected={selected} />
        <View style={styles.row}>
          {illustration.map(({ symbol, weight }, index) => (
            <Pressable key={symbol} accessibilityRole="button" accessibilityLabel={symbol + ", " + weight + "%"}
              accessibilityState={{ selected: index === selected }}
              accessibilityHint={index === selected ? "Clear the example freeze" : "Simulate a freeze on this holding"}
              onPress={() => select(index === selected ? -1 : index)}
              style={({ pressed }) => [styles.lot, index === selected && styles.chosen, pressed && styles.pressed]}>
              <Text style={styles.symbol}>{symbol}</Text>
              <Text style={styles.weight}>{weight}%</Text>
            </Pressable>
          ))}
        </View>
        <View accessibilityLiveRegion="polite" style={[styles.result, compact && styles.tightResult]}>
          <Text style={styles.message}>{holding ? holding.weight + "% is frozen" : "What can an issuer freeze?"}</Text>
          <Text style={styles.description}>{holding
            ? holding.symbol + " cannot move. The other " + (100 - holding.weight) + "% is outside this freeze. Tap again to clear."
            : "An issuer can stop transfers of one holding without freezing the entire basket."}</Text>
        </View>
      </ScrollView>
      <View style={styles.foot}>
        <Text style={styles.note}>Example only. Your allocation starts empty.</Text>
        <ContinueButton onPress={onEnter}>Open allocation</ContinueButton>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.surface.sheet },
  body: { paddingHorizontal: space[6], paddingBottom: space[6] },
  head: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between",
    borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.line.strong, paddingVertical: space[5] },
  brand: { fontFamily: font.display, fontSize: fontSize.title, color: colors.text.primary },
  note: { fontSize: fontSize.small, color: colors.text.tertiary },
  title: { fontFamily: font.display, fontSize: fontSize.figure, color: colors.text.primary, marginTop: space[8] },
  description: { fontSize: fontSize.body, color: colors.text.secondary, marginTop: space[3] },
  tight: { paddingVertical: space[3] },
  shortTitle: { fontSize: fontSize["title-l"], marginTop: space[3] },
  smallMark: { fontSize: fontSize.body },
  tightResult: { marginTop: space[3] },
  die: { alignSelf: "center", aspectRatio: 980 / 712, marginVertical: space[4] },
  center: { ...StyleSheet.absoluteFill, justifyContent: "center", alignItems: "center", paddingBottom: space[3] },
  monogram: { fontFamily: font.display, fontSize: fontSize.title, color: colors.text.primary },
  row: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  lot: { flexGrow: 1, minHeight: size.target, paddingVertical: space[4], paddingHorizontal: space[2],
    alignItems: "center", borderTopWidth: 1, borderColor: colors.line.strong, gap: space[2] },
  chosen: { backgroundColor: colors.surface.tray, borderColor: colors.accent.touchText },
  pressed: { backgroundColor: colors.surface.ground },
  symbol: { color: colors.text.secondary, fontSize: fontSize.micro },
  weight: { fontSize: fontSize["title-s"], fontFamily: font.display, color: colors.text.primary },
  result: { marginTop: space[6] },
  message: { fontFamily: font.display, fontSize: fontSize.title, color: colors.text.primary },
  foot: { gap: space[4], padding: space[5] },
});
