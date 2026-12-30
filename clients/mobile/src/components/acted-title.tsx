import { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle, type SharedValue } from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { font, tight } from "@/theme";

/** One word in a title does what its picture does: it leans, it fades like an old print, or it tips with the level. */
export type Act = "lean" | "fade" | "tip";
export type Part = string | { word: string; act: Act };
export type Line = readonly Part[];

const said = (line: Line) => line.map((part) => (typeof part === "string" ? part : part.word)).join("");
/** A row of texts drops the spaces at its seams, so those are made to hold. */
const held = (text: string) => text.replace(/^ | $/g, "\u00A0");

type Props = { lines: readonly [Line, Line]; size: number; color: string; ground: string; tilt: SharedValue<number> };

/** Two lines, broken by hand. The second runs a little past the first, at every size. */
export function ActedTitle({ lines, size, color, ground, tilt }: Props) {
  const type = { ...tight(size, Math.round(size * 0.98)), color, fontFamily: font.drawn, letterSpacing: size * -0.038 };
  const leaning = { ...type, fontFamily: font.drawnItalic, letterSpacing: size * -0.03 };
  return (
    <View accessible accessibilityRole="header" accessibilityLabel={lines.map(said).join(" ")} testID="title">
      {lines.map((line, i) => (
        <View key={i} style={styles.line}>
          {line.map((part, k) => {
            if (typeof part === "string") return <Text key={k} allowFontScaling={false} style={type}>{held(part)}</Text>;
            if (part.act === "tip") return <Tipping key={k} tilt={tilt} style={type} word={part.word} />;
            if (part.act === "fade") return <Fading key={k} style={leaning} size={size} ground={ground} word={part.word} />;
            return <Text key={k} allowFontScaling={false} style={leaning}>{part.word}</Text>;
          })}
        </View>
      ))}
    </View>
  );
}

type Type = ReturnType<typeof tight> & { color: string; fontFamily: string; letterSpacing: number };

function Tipping({ word, style, tilt }: { word: string; style: Type; tilt: SharedValue<number> }) {
  const tip = useAnimatedStyle(() => ({ transform: [{ rotate: `${-tilt.value}rad` }] }));
  return <Animated.View style={[styles.tipping, tip]}><Text allowFontScaling={false} style={style}>{word}</Text></Animated.View>;
}

/** The word is cut into engraved lines by ruling it in the colour of the ground behind it. */
function Fading({ word, style, size, ground }: { word: string; style: Type; size: number; ground: string }) {
  const rules = useMemo(() => Array.from({ length: Math.ceil((size * 1.2) / 2.5) }, (_, i) => `M0 ${i * 2.5 + 2}H400`).join(""), [size]);
  return (
    <View style={{ marginRight: size * -0.045 }}>
      <Text allowFontScaling={false} style={[style, { letterSpacing: size * 0.055 }]}>{word}</Text>
      <Svg style={styles.rules} pointerEvents="none"><Path d={rules} stroke={ground} strokeWidth={1} /></Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: "row", alignItems: "baseline" },
  tipping: { transformOrigin: "50% 62%" },
  rules: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 },
});
