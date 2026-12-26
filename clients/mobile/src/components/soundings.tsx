import { memo, useImperativeHandle, useRef, useState, type Ref } from "react";
import { StyleSheet, Text, useWindowDimensions } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import type { Label } from "@/engraving/first-run";
import { engraving, font } from "@/theme";

export type LabelsHandle = { place: (labels: Label[]) => void };

/** The figures printed on a drawing. They follow it every frame, so their places bypass React and only their words re-render. */
export function Labels({ count, ref }: { count: number; ref: Ref<LabelsHandle> }) {
  const parts = useRef<(LabelsHandle | null)[]>([]);
  useImperativeHandle(ref, () => ({ place: (labels) => labels.forEach((label, i) => parts.current[i]?.place([label])) }), []);
  return Array.from({ length: count }, (_, i) => <LabelMark key={i} ref={(part) => { parts.current[i] = part; }} />);
}

const LabelMark = memo(function LabelMark({ ref }: { ref: Ref<LabelsHandle> }) {
  const short = useWindowDimensions().height < 660;
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const shown = useSharedValue(0);
  const [words, setWords] = useState<{ text: string; kind: Label["kind"] }>({ text: "", kind: "sounding" });
  const last = useRef({ text: "", shown: 0 });
  useImperativeHandle(ref, () => ({
    place: ([label]) => {
      x.value = label.x;
      y.value = label.y;
      if (label.shown !== last.current.shown) shown.value = withTiming(label.shown, { duration: 250 });
      if (label.shown > 0 && label.text !== last.current.text) setWords({ text: label.text, kind: label.kind });
      last.current = { shown: label.shown, text: label.shown > 0 ? label.text : last.current.text };
    },
  }), [shown, x, y]);
  const place = useAnimatedStyle(() => ({ opacity: shown.value, transform: [{ translateX: x.value - WIDTH / 2 }, { translateY: y.value }] }));
  return (
    <Animated.View style={[styles.place, place]} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Text allowFontScaling={false} style={[styles[words.kind], words.kind !== "age" ? styles.centred : short ? styles.ageShort : null]}>{words.text}</Text>
    </Animated.View>
  );
});

const WIDTH = 120;
const styles = StyleSheet.create({
  place: { position: "absolute", left: 0, top: 0, width: WIDTH, alignItems: "center", pointerEvents: "none" },
  centred: { transform: [{ translateY: -8 }] },
  sounding: { fontFamily: font.drawnDigest, fontSize: 10, lineHeight: 12, paddingHorizontal: 3, paddingVertical: 1, color: engraving.ink, backgroundColor: engraving.acid },
  narrows: { fontFamily: font.drawnDigest, fontSize: 12, lineHeight: 14, paddingHorizontal: 7, paddingVertical: 3, color: engraving.acid, backgroundColor: engraving.ink },
  age: { fontFamily: font.drawn, fontSize: 44, lineHeight: 48, letterSpacing: -1.8, color: engraving.ink },
  ageShort: { fontSize: 32, lineHeight: 36, letterSpacing: -1.3 },
});
