import { useState } from "react";
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from "react-native";
import { Card, Text } from "react-native-paper";

import { SPEC_COLORS } from "@/components/sample/ParameterTile";
import { theme } from "@/constants/theme";
import { NO_SPECS, formatNumber, formatShortDateTime } from "@/utils/sampleResults";

export type TrendPoint = { time: number; value: number; out: boolean };

type Props = {
  name: string;
  uom?: string | null;
  precision?: number | null;
  min: number | null;
  max: number | null;
  /** Oldest first. */
  points: TrendPoint[];
};

const PLOT_HEIGHT = 120;
// Includes a 2px white ring, so the dot itself stays at least 8px.
const MARKER = 12;
const HIT = 28;
const LINE = theme.colors.primary;
const BAND = "rgba(21, 128, 61, 0.10)";
const LIMIT = "rgba(21, 128, 61, 0.45)";

/**
 * One parameter over time: a 2px line with ringed points, the spec range as a
 * shaded band. Tap a point to read its value. Built from Views (no SVG).
 */
export default function TrendChart({ name, uom, precision, min, max, points }: Props) {
  const [width, setWidth] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);

  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  const values = points.map((p) => p.value);
  const limits = [min, max].filter((v): v is number => v !== null);
  let lo = Math.min(...values, ...limits);
  let hi = Math.max(...values, ...limits);
  if (hi === lo) {
    lo -= Math.abs(lo) * 0.1 || 1;
    hi += Math.abs(hi) * 0.1 || 1;
  }
  const pad = (hi - lo) * 0.1;
  lo -= pad;
  hi += pad;

  const t0 = points[0]?.time ?? 0;
  const t1 = points[points.length - 1]?.time ?? 0;
  const byIndex = t1 <= t0;
  const usable = Math.max(width - MARKER, 1);

  const x = (p: TrendPoint, i: number) =>
    MARKER / 2 +
    (points.length === 1
      ? usable / 2
      : byIndex
        ? (i / (points.length - 1)) * usable
        : ((p.time - t0) / (t1 - t0)) * usable);
  const y = (v: number) => PLOT_HEIGHT - ((v - lo) / (hi - lo)) * PLOT_HEIGHT;

  const fmt = (v: number) => `${formatNumber(v, precision)}${uom ? ` ${uom}` : ""}`;
  const shown = selected !== null ? points[selected] : points[points.length - 1];
  const outCount = points.filter((p) => p.out).length;

  return (
    <Card mode="outlined" style={styles.card}>
      <Card.Content style={styles.content}>
        <View style={styles.header}>
          <Text variant="titleSmall" style={styles.flex}>
            {name}
          </Text>
          {outCount > 0 ? (
            <Text variant="labelSmall" style={{ color: SPEC_COLORS.out }}>
              ▲ {outCount} out of spec
            </Text>
          ) : null}
        </View>

        {shown ? (
          <Text variant="bodySmall" style={styles.muted}>
            <Text variant="bodySmall" style={[styles.readout, shown.out && { color: SPEC_COLORS.out }]}>
              {fmt(shown.value)}
              {shown.out ? " (out of spec)" : ""}
            </Text>
            {"  "}
            {formatShortDateTime(shown.time)}
            {selected === null ? " · latest" : ""}
          </Text>
        ) : null}

        <View style={styles.plot} onLayout={onLayout}>
          {width > 0 ? (
            <>
              {/* Spec band and limit lines */}
              {min !== null || max !== null ? (
                <View
                  style={[
                    styles.band,
                    {
                      top: max !== null ? y(max) : 0,
                      height: (min !== null ? y(min) : PLOT_HEIGHT) - (max !== null ? y(max) : 0),
                    },
                  ]}
                />
              ) : null}
              {limits.map((limit) => (
                <View key={limit} style={[styles.limit, { top: y(limit) }]} />
              ))}

              {/* Line segments between neighbouring points */}
              {points.slice(1).map((p, i) => {
                const x1 = x(points[i], i);
                const y1 = y(points[i].value);
                const x2 = x(p, i + 1);
                const y2 = y(p.value);
                const length = Math.hypot(x2 - x1, y2 - y1);
                const angle = Math.atan2(y2 - y1, x2 - x1);
                return (
                  <View
                    key={`seg-${i}`}
                    style={[
                      styles.segment,
                      {
                        width: length,
                        left: (x1 + x2) / 2 - length / 2,
                        top: (y1 + y2) / 2 - 1,
                        transform: [{ rotate: `${angle}rad` }],
                      },
                    ]}
                  />
                );
              })}

              {/* Points, with hit areas larger than the marks */}
              {points.map((p, i) => {
                const active = i === (selected ?? points.length - 1);
                return (
                  <Pressable
                    key={`pt-${i}`}
                    onPress={() => setSelected(i === selected ? null : i)}
                    accessibilityLabel={`${fmt(p.value)}${p.out ? ", out of spec" : ""}, ${formatShortDateTime(p.time)}`}
                    style={[styles.hit, { left: x(p, i) - HIT / 2, top: y(p.value) - HIT / 2 }]}
                  >
                    <View
                      style={[
                        styles.point,
                        active && styles.pointActive,
                        { backgroundColor: p.out ? SPEC_COLORS.out : LINE },
                      ]}
                    />
                  </Pressable>
                );
              })}
            </>
          ) : null}
        </View>

        <View style={styles.axis}>
          <Text variant="labelSmall" style={styles.muted}>
            {points[0] ? formatShortDateTime(points[0].time) : ""}
          </Text>
          <Text variant="labelSmall" style={styles.muted}>
            {limits.length > 0 ? `Spec ${min ?? "–"} to ${max ?? "–"}` : NO_SPECS}
          </Text>
          <Text variant="labelSmall" style={styles.muted}>
            {points.length > 1 ? formatShortDateTime(points[points.length - 1].time) : ""}
          </Text>
        </View>
      </Card.Content>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: theme.colors.surface,
    borderColor: theme.colors.outline,
  },
  content: {
    gap: 6,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  flex: {
    flex: 1,
  },
  muted: {
    color: theme.colors.onSurfaceVariant,
  },
  readout: {
    color: theme.colors.onSurface,
    fontWeight: "600",
  },
  plot: {
    height: PLOT_HEIGHT,
    marginVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.outline,
  },
  band: {
    position: "absolute",
    left: 0,
    right: 0,
    backgroundColor: BAND,
  },
  limit: {
    position: "absolute",
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: LIMIT,
  },
  segment: {
    position: "absolute",
    height: 2,
    borderRadius: 1,
    backgroundColor: LINE,
  },
  hit: {
    position: "absolute",
    width: HIT,
    height: HIT,
    alignItems: "center",
    justifyContent: "center",
  },
  point: {
    width: MARKER,
    height: MARKER,
    borderRadius: MARKER / 2,
    borderWidth: 2,
    borderColor: theme.colors.surface,
  },
  pointActive: {
    width: MARKER + 4,
    height: MARKER + 4,
    borderRadius: (MARKER + 4) / 2,
  },
  axis: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
  },
});
