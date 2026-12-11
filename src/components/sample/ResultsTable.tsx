import { ScrollView, StyleSheet, View } from "react-native";
import { Text } from "react-native-paper";

import { theme } from "@/constants/theme";
import type { SampleParameter, SampleResponse } from "@/types/SampleDataTypes";
import {
  formatParamValue,
  formatShortDateTime,
  numericValue,
  paramKey,
  resultTime,
  specLimits,
  specStatus,
} from "@/utils/sampleResults";

type Props = {
  /** Newest first. */
  results: SampleResponse[];
  /** Columns, in order. */
  columns: SampleParameter[];
};

// The Sample column stays fixed on the left; long codes wrap onto two lines.
const SAMPLE_WIDTH = 112;
const CELL_WIDTH = 92;
// Fixed heights keep the sticky column and the scrolling cells lined up.
const HEADER_HEIGHT = 48;
const ROW_HEIGHT = 64;

/** ↑ above Max, ↓ below Min — so out of spec isn't shown by color alone. */
const outMarker = (p: SampleParameter) => {
  const v = numericValue(p);
  const { min, max } = specLimits(p);
  if (v === null) return "";
  if (max !== null && v > max) return " ↑";
  if (min !== null && v < min) return " ↓";
  return "";
};

const rowKey = (result: SampleResponse, index: number) =>
  result.Id ?? `${result.DateTime}-${index}`;

/** Every loaded result as a row. The Sample column is sticky; parameters scroll sideways. */
export default function ResultsTable({ results, columns }: Props) {
  return (
    <View style={styles.table}>
      {/* Sticky Sample column */}
      <View style={styles.sampleColumn}>
        <View style={[styles.header, styles.sampleCell]}>
          <Text variant="labelMedium" style={styles.headerText}>
            Sample
          </Text>
        </View>
        {results.map((result, rowIndex) => (
          <View
            key={rowKey(result, rowIndex)}
            style={[styles.row, styles.sampleCell]}
          >
            <Text variant="bodySmall" numberOfLines={2} selectable style={styles.code}>
              {result.SampleCode || "—"}
            </Text>
            <Text variant="labelSmall" numberOfLines={1} style={styles.mutedText}>
              {Number.isFinite(resultTime(result)) ? formatShortDateTime(resultTime(result)) : "—"}
            </Text>
          </View>
        ))}
      </View>

      {/* Parameter columns */}
      <ScrollView horizontal showsHorizontalScrollIndicator style={styles.scroll}>
        <View>
          <View style={[styles.header, styles.flexRow]}>
            {columns.map((c) => (
              <View key={paramKey(c)} style={styles.cellBox}>
                <Text
                  variant="labelMedium"
                  numberOfLines={2}
                  style={[styles.cell, styles.headerText]}
                >
                  {c.Param}
                  {c.Uom ? ` (${c.Uom})` : ""}
                </Text>
              </View>
            ))}
          </View>

          {results.map((result, rowIndex) => {
            const byKey = new Map((result.Data ?? []).map((p) => [paramKey(p), p]));
            return (
              <View
                key={rowKey(result, rowIndex)}
                style={[styles.row, styles.flexRow]}
              >
                {columns.map((c) => {
                  const p = byKey.get(paramKey(c));
                  const out = p ? specStatus(p) === "out" : false;
                  return (
                    <View
                      key={paramKey(c)}
                      style={[styles.cellBox, out && styles.outCellBox]}
                      accessible
                      accessibilityLabel={
                        p
                          ? `${c.Param} ${formatParamValue(p)}${out ? ", out of spec" : ""}`
                          : `${c.Param} not reported`
                      }
                    >
                      <Text
                        variant="bodyMedium"
                        numberOfLines={1}
                        style={[styles.cell, out && styles.outCell]}
                      >
                        {p ? `${formatParamValue(p)}${outMarker(p)}` : "—"}
                      </Text>
                    </View>
                  );
                })}
              </View>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  table: {
    flexDirection: "row",
    backgroundColor: theme.colors.surface,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.outline,
    overflow: "hidden",
  },
  sampleColumn: {
    width: SAMPLE_WIDTH,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderRightColor: theme.colors.outline,
    backgroundColor: theme.colors.surface,
  },
  scroll: {
    flex: 1,
  },
  flexRow: {
    flexDirection: "row",
  },
  // Colored header; the body stays white.
  header: {
    height: HEADER_HEIGHT,
    backgroundColor: theme.colors.primaryContainer,
  },
  // A thin line between rows instead of alternating row colors.
  row: {
    height: ROW_HEIGHT,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.outlineVariant,
  },
  headerText: {
    color: theme.colors.onPrimaryContainer,
    fontWeight: "600",
  },
  mutedText: {
    color: theme.colors.onSurfaceVariant,
  },
  sampleCell: {
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  code: {
    fontVariant: ["tabular-nums"],
  },
  cell: {
    paddingHorizontal: 8,
    textAlign: "right",
    fontVariant: ["tabular-nums"],
  },
  cellBox: {
    width: CELL_WIDTH,
    height: "100%",
    justifyContent: "center",
  },
  // Out of spec: light red cell with dark red bold text.
  outCellBox: {
    backgroundColor: theme.colors.errorContainer,
  },
  outCell: {
    color: theme.colors.onErrorContainer,
    fontWeight: "600",
  },
});
