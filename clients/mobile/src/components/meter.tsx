import { memo, useImperativeHandle, useState, type Ref } from "react";
import { Pressable, StyleSheet, Text, View, type AccessibilityActionEvent } from "react-native";
import Animated, { useAnimatedProps, useSharedValue } from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { METER, type Reading } from "@/engraving/first-run";
import { dollars } from "@/engraving/water";
import { engraving, font, fontSize, space, tight } from "@/theme";

const Ticks = Animated.createAnimatedComponent(Path);
const TICKS = 90;
const TALL = 58;
const MARGIN = space[7];

export type MeterHandle = { read: (reading: Reading) => void };
type Props = { width: number; small: boolean; onSet: (at: number) => void; onNudge: (by: number) => void; onTurnDay: () => void; ref: Ref<MeterHandle> };

/** How tall the figure, its sentence and the meter stand together. The river ends just above it. */
export const meterHeight = (small: boolean) => figure(small).line + space[3] + 44 + space[2] + TALL;
const figure = (small: boolean) => (small ? { size: 66, line: 63 } : { size: 82, line: 79 });

/** components.md, First run, the water: one large order, what it takes, and a meter to change it. */
export const Meter = memo(function Meter({ width, small, onSet, onNudge, onTurnDay, ref }: Props) {
  const [now, setNow] = useState<Omit<Reading, "at">>({ order: 0, orders: 1, open: false });
  const at = useSharedValue<number>(METER.low);
  useImperativeHandle(ref, () => ({
    read: ({ at: place, order, orders, open }) => {
      at.value = place;
      setNow((last) => (last.order === order && last.orders === orders && last.open === open ? last : { order, orders, open }));
    },
  }), [at]);

  // The meter follows the thumb on the UI thread. It is one path, so a frame costs one update and not ninety-one.
  const ticks = useAnimatedProps(() => {
    let d = "";
    for (let i = 0; i <= TICKS; i += 1) {
      const place = METER.low + ((METER.high - METER.low) * i) / TICKS;
      const near = Math.exp(-(((place - at.value) / 0.16) ** 2));
      const wide = 1 + 1.6 * near;
      const x = MARGIN + (i / TICKS) * (width - 2 * MARGIN) - wide / 2;
      d += `M${x.toFixed(2)} ${TALL}v${(-10 - 34 * near).toFixed(2)}h${wide.toFixed(2)}V${TALL}z`;
    }
    return { d };
  });

  const when = now.open ? "in market hours" : "overnight";
  const said = now.orders <= 1 ? `One order ${when}.` : `Takes ${now.orders} orders ${when}.`;
  const place = (x: number) => onSet(METER.low + ((x - MARGIN) / (width - 2 * MARGIN)) * (METER.high - METER.low));
  const nudge = (event: AccessibilityActionEvent) => onNudge(event.nativeEvent.actionName === "increment" ? 0.1 : -0.1);

  const { size, line } = figure(small);
  return (
    <View pointerEvents="box-none">
      <View style={styles.figure}><Text accessibilityRole="header" allowFontScaling={false} style={[styles.digits, tight(size, line), { letterSpacing: size * -0.055 }]}>{dollars(now.order)}</Text></View>
      <Pressable accessibilityRole="button" accessibilityHint={now.open ? "Shows overnight" : "Shows market hours"} onPress={onTurnDay} style={styles.target}>
        <Text maxFontSizeMultiplier={1.15} numberOfLines={1} style={styles.said}>{said}</Text>
      </Pressable>
      <View style={styles.meter} testID="meter" accessible accessibilityRole="adjustable" accessibilityLabel="Order size" accessibilityValue={{ text: dollars(now.order) }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]} onAccessibilityAction={nudge}
        onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true} onResponderTerminationRequest={() => false}
        onResponderGrant={(event) => place(event.nativeEvent.pageX)} onResponderMove={(event) => place(event.nativeEvent.pageX)}>
        <Svg width={width} height={TALL} pointerEvents="none"><Ticks animatedProps={ticks} fill={engraving.ink} /></Svg>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  figure: { marginLeft: -4, flexDirection: "row" },
  digits: { fontFamily: font.drawnLarge, fontVariant: ["lining-nums", "tabular-nums"], color: engraving.ink },
  target: { minHeight: 44, marginTop: space[3], justifyContent: "center", alignSelf: "flex-start" },
  said: { fontFamily: font.drawnUiMedium, fontSize: fontSize.lead, color: engraving.ink },
  meter: { height: TALL, marginTop: space[2], marginHorizontal: -MARGIN },
});
