import { StyleSheet, View } from "react-native";
import { Avatar, Card, Icon, Text } from "react-native-paper";

import { SPEC_COLORS } from "@/components/sample/ParameterTile";
import type { TileColor } from "@/constants/colors";
import type { IconName } from "@/constants/icons";
import { theme } from "@/constants/theme";
import type { SampleParameter, SampleResponse } from "@/types/SampleDataTypes";
import {
  formatDateTime,
  formatParamValue,
  formatRelative,
  hasSpec,
  isReported,
  numericValue,
  paramKey,
  resultTime,
  sortedParameters,
  specStatus,
} from "@/utils/sampleResults";

/** Value boxes per row, and the most boxes the card shows (the last says "+n more"). */
const BOXES_PER_ROW = 4;
const MAX_BOXES = 4;

type Props = {
  name: string;
  icon: IconName;
  /** The Home tile's color, so the icon matches the screen header. */
  color?: TileColor;
  /** The newest result in the last 7 days, if any. */
  latest: SampleResponse | undefined;
  /** Some of the last 7 days are still loading. */
  loading: boolean;
  onPress: () => void;
};

/**
 * One sample in a group: its name and a summary of its newest result —
 * when it was reported, its code, spec status and the first few values.
 */
export default function LatestSampleCard({ name, icon, color, latest, loading, onPress }: Props) {
  const parameters = sortedParameters(latest);
  const reported = parameters.filter(isReported);
  const outOfSpec = parameters.filter((p) => specStatus(p) === "out").length;
  const checkable = parameters.filter((p) => hasSpec(p) && numericValue(p) !== null).length;
  // Out-of-spec values first, so problems show even when not all values fit.
  const ordered = [...reported].sort(
    (a, b) => Number(specStatus(b) === "out") - Number(specStatus(a) === "out")
  );
  const hidden = ordered.length > MAX_BOXES ? ordered.length - (MAX_BOXES - 1) : 0;
  const preview = hidden > 0 ? ordered.slice(0, MAX_BOXES - 1) : ordered;

  // Rows of equal square boxes; empty slots keep the last row's boxes the same size.
  const boxes: (SampleParameter | "more" | null)[] = [...preview, ...(hidden > 0 ? ["more" as const] : [])];
  while (boxes.length % BOXES_PER_ROW !== 0) boxes.push(null);
  const rows = Array.from({ length: boxes.length / BOXES_PER_ROW }, (_, i) =>
    boxes.slice(i * BOXES_PER_ROW, (i + 1) * BOXES_PER_ROW)
  );

  const status = !latest
    ? null
    : outOfSpec > 0
      ? { icon: "alert-circle-outline", color: SPEC_COLORS.out, text: `${outOfSpec} out of spec` }
      : checkable > 0
        ? { icon: "check-circle-outline", color: SPEC_COLORS.in, text: "All within spec" }
        : null;

  return (
    <Card
      mode="outlined"
      style={[styles.card, outOfSpec > 0 && styles.cardOut]}
      onPress={onPress}
      accessibilityLabel={[
        name,
        latest ? `latest ${formatRelative(resultTime(latest))}` : "no results",
        status?.text,
      ]
        .filter(Boolean)
        .join(", ")}
    >
      <Card.Content style={styles.content}>
        <View style={styles.header}>
          <Avatar.Icon
            size={40}
            icon={icon}
            style={[styles.avatar, color && { backgroundColor: color.fill }]}
            color={color?.on ?? theme.colors.onPrimaryContainer}
          />
          <View style={styles.flex}>
            <Text variant="titleMedium" numberOfLines={2}>
              {name}
            </Text>
            {latest ? (
              <Text variant="bodySmall" numberOfLines={1} style={styles.muted}>
                <Text variant="bodySmall" style={styles.relative}>
                  {formatRelative(resultTime(latest))}
                </Text>
                {latest.SampleCode ? ` · ${latest.SampleCode}` : ""}
              </Text>
            ) : (
              <Text variant="bodySmall" style={styles.muted}>
                {loading ? "Loading results…" : "No results in the last 7 days"}
              </Text>
            )}
          </View>
          <Icon source="chevron-right" size={24} color={theme.colors.onSurfaceVariant} />
        </View>

        {latest ? (
          <>
            {preview.length > 0 ? (
              <View style={styles.values}>
                {rows.map((row, r) => (
                  <View key={r} style={styles.boxRow}>
                    {row.map((box, i) => {
                      if (box === null) return <View key={`empty-${i}`} style={styles.boxSlot} />;
                      if (box === "more") {
                        return (
                          <View key="more" style={[styles.boxSlot, styles.box, styles.boxMore]}>
                            <Text variant="titleSmall" style={styles.relative}>
                              +{hidden}
                            </Text>
                            <Text variant="labelSmall" style={styles.muted}>
                              more
                            </Text>
                          </View>
                        );
                      }
                      const out = specStatus(box) === "out";
                      return (
                        <View
                          key={paramKey(box)}
                          style={[styles.boxSlot, styles.box]}
                          accessible
                          accessibilityLabel={`${box.Param} ${formatParamValue(box)}${box.Uom ? ` ${box.Uom}` : ""}${out ? ", out of spec" : ""}`}
                        >
                          <Text variant="labelSmall" numberOfLines={1} style={styles.muted}>
                            {box.Param}
                          </Text>
                          <Text
                            variant="titleSmall"
                            numberOfLines={1}
                            adjustsFontSizeToFit
                            style={[styles.boxValue, out && styles.outText]}
                          >
                            {formatParamValue(box)}
                          </Text>
                          <Text variant="labelSmall" numberOfLines={1} style={out ? styles.outText : styles.muted}>
                            {out ? "Out of spec" : box.Uom || " "}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                ))}
              </View>
            ) : null}

            <View style={styles.footer}>
              {status ? (
                <View style={styles.status}>
                  <Icon source={status.icon} size={16} color={status.color} />
                  <Text variant="labelMedium" style={{ color: status.color }}>
                    {status.text}
                  </Text>
                </View>
              ) : null}
              <Text variant="labelMedium" style={[styles.muted, styles.footerRight]}>
                {reported.length}/{parameters.length} reported · {formatDateTime(latest.DateTime)}
              </Text>
            </View>
          </>
        ) : null}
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
    gap: 12,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  avatar: {
    backgroundColor: theme.colors.primaryContainer,
  },
  flex: {
    flex: 1,
  },
  muted: {
    color: theme.colors.onSurfaceVariant,
  },
  relative: {
    color: theme.colors.primary,
  },
  values: {
    gap: 8,
  },
  boxRow: {
    flexDirection: "row",
    gap: 8,
  },
  boxSlot: {
    flex: 1,
    aspectRatio: 1,
  },
  box: {
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    padding: 4,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: theme.colors.outlineVariant,
    backgroundColor: theme.colors.background,
  },
  // Out of spec: same box as the others, only the text is red.
  outText: {
    color: SPEC_COLORS.out,
  },
  boxMore: {
    borderStyle: "dashed",
  },
  boxValue: {
    fontVariant: ["tabular-nums"],
  },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  status: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  footerRight: {
    marginLeft: "auto",
  },
});
