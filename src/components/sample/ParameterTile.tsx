import { StyleSheet, View } from "react-native";
import { Card, Text } from "react-native-paper";

import { theme } from "@/constants/theme";
import type { SampleParameter } from "@/types/SampleDataTypes";
import {
  formatParamValue,
  formatSpec,
  hasSpec,
  specLimits,
  numericValue,
  specStatus,
  type SpecStatus,
} from "@/utils/sampleResults";

/**
 * Status colors, reserved for spec state. Always paired with text
 * ("Out of spec", "Near limit"), never color alone.
 */
export const SPEC_COLORS: Record<SpecStatus, string> = {
  in: "#15803D",
  near: "#B45309",
  out: theme.colors.error,
  none: theme.colors.primary,
};

// Mid green for the spec range; the white ring keeps the marker visible on it.
const SPEC_BAND = "#86EFAC";
const TRACK = theme.colors.outline;
const MARKER = 12;

type Props = {
  parameter: SampleParameter;
  width: number;
};

/** The visible scale for the bar: the spec range with some room around it. */
const barScale = (value: number, min: number | null, max: number | null) => {
  let lo: number;
  let hi: number;
  if (min !== null && max !== null) {
    const span = max - min || Math.abs(max) || 1;
    lo = min - span * 0.25;
    hi = max + span * 0.25;
  } else if (max !== null) {
    lo = Math.min(0, max);
    hi = max + (Math.abs(max) || 1) * 0.15;
  } else {
    const limit = min ?? 0;
    lo = Math.min(0, limit);
    hi = limit + (Math.abs(limit) || 1) * 0.6;
  }
  // Keep the value itself on the bar.
  if (value < lo) lo = value - (hi - value) * 0.05;
  if (value > hi) hi = value + (value - lo) * 0.05;
  return { lo, hi };
};

/** Value against its spec. Parameters without specs (or without a number) get no bar. */
function RangeBar({ parameter, status }: { parameter: SampleParameter; status: SpecStatus }) {
  const value = numericValue(parameter);
  if (value === null || !hasSpec(parameter)) return <View style={styles.barPlaceholder} />;

  const { min, max } = specLimits(parameter);
  const { lo, hi } = barScale(value, min, max);
  const at = (v: number) => Math.min(Math.max((v - lo) / (hi - lo), 0), 1) * 100;

  const bandStart = min !== null ? at(min) : max !== null ? 0 : null;
  const bandEnd = max !== null ? at(max) : min !== null ? 100 : null;

  return (
    <View style={styles.bar} importantForAccessibility="no-hide-descendants">
      <View style={styles.track} />
      {bandStart !== null && bandEnd !== null ? (
        <View style={[styles.band, { left: `${bandStart}%`, width: `${bandEnd - bandStart}%` }]} />
      ) : null}
      <View
        style={[
          styles.marker,
          { left: `${at(value)}%`, backgroundColor: SPEC_COLORS[status] },
        ]}
      />
    </View>
  );
}

const STATUS_TEXT: Partial<Record<SpecStatus, string>> = {
  out: "Out of spec",
  near: "Near limit",
};

/** One parameter of a result: name, value with unit, and where it sits in spec. */
export default function ParameterTile({ parameter, width }: Props) {
  const status = specStatus(parameter);
  const value = formatParamValue(parameter);
  const statusText = STATUS_TEXT[status];
  const spec = formatSpec(parameter);

  return (
    <Card
      mode="outlined"
      style={[styles.card, { width }, status === "out" && styles.cardOut]}
      accessible
      accessibilityLabel={[
        parameter.Param,
        `${value}${parameter.Uom ? ` ${parameter.Uom}` : ""}`,
        statusText,
        spec,
      ]
        .filter(Boolean)
        .join(", ")}
    >
      <Card.Content style={styles.content}>
        <View style={styles.nameRow}>
          <Text variant="bodyMedium" numberOfLines={1} style={styles.name}>
            {parameter.Param}
          </Text>
          {status === "near" || status === "out" ? (
            <View style={[styles.dot, { backgroundColor: SPEC_COLORS[status] }]} />
          ) : null}
        </View>

        <View style={styles.valueRow}>
          <Text
            variant="headlineSmall"
            numberOfLines={1}
            adjustsFontSizeToFit
            style={[styles.value, status === "out" && { color: SPEC_COLORS.out }]}
          >
            {value}
          </Text>
          {parameter.Uom && value !== "—" ? (
            <Text variant="bodySmall" style={styles.muted}>
              {parameter.Uom}
            </Text>
          ) : null}
        </View>

        <RangeBar parameter={parameter} status={status} />

        <Text variant="bodySmall" numberOfLines={1} style={styles.muted}>
          {statusText ? (
            <Text variant="bodySmall" style={{ color: SPEC_COLORS[status] }}>
              {statusText} ·{" "}
            </Text>
          ) : null}
          {spec}
        </Text>
      </Card.Content>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: theme.colors.surface,
    borderColor: theme.colors.outline,
  },
  cardOut: {
    borderColor: theme.colors.error,
  },
  content: {
    gap: 6,
    paddingVertical: 12,
  },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  name: {
    flexShrink: 1,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  valueRow: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 4,
  },
  value: {
    flexShrink: 1,
  },
  muted: {
    color: theme.colors.onSurfaceVariant,
  },
  bar: {
    height: MARKER,
    justifyContent: "center",
    marginVertical: 4,
  },
  barPlaceholder: {
    height: MARKER,
    marginVertical: 4,
  },
  track: {
    height: 6,
    borderRadius: 3,
    backgroundColor: TRACK,
  },
  band: {
    position: "absolute",
    height: 6,
    borderRadius: 3,
    backgroundColor: SPEC_BAND,
  },
  marker: {
    position: "absolute",
    width: MARKER,
    height: MARKER,
    borderRadius: MARKER / 2,
    marginLeft: -MARKER / 2,
    // A white ring keeps the marker readable on the band.
    borderWidth: 2,
    borderColor: theme.colors.surface,
  },
});
