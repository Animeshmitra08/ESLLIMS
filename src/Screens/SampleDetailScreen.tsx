import { useEffect, useMemo, useState } from "react";
import { RefreshControl, ScrollView, Share, StyleSheet, useWindowDimensions, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { ActivityIndicator, Appbar, Card, Icon, IconButton, Text } from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";

import EmptyState from "@/components/EmptyState";
import TabBar from "@/components/TabBar";
import ParameterTile from "@/components/sample/ParameterTile";
import RangeSelector from "@/components/sample/RangeSelector";
import ResultsTable from "@/components/sample/ResultsTable";
import TrendChart, { type TrendPoint } from "@/components/sample/TrendChart";
import { tileColorAt } from "@/constants/colors";
import { layout, theme } from "@/constants/theme";
import { useSampleContext } from "@/context/SampleContext";
import { useSettings } from "@/hooks/useSettings";
import { addRecentSample } from "@/services/recentSamplesStore";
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
  sameSampleId,
  sortedParameters,
  specLimits,
  specStatus,
} from "@/utils/sampleResults";

type DetailView = "latest" | "table" | "trend";

const VIEWS: { key: DetailView; label: string }[] = [
  { key: "latest", label: "Latest" },
  { key: "table", label: "Table" },
  { key: "trend", label: "Trend" },
];

const GRID_GAP = 12;

/** Every parameter that appears in any result, in the lab's order (Seq). */
const allColumns = (results: SampleResponse[]) => {
  const seen = new Map<string, SampleParameter>();
  for (const result of results) {
    for (const p of sortedParameters(result)) {
      if (!seen.has(paramKey(p))) seen.set(paramKey(p), p);
    }
  }
  return [...seen.values()].sort((a, b) => (a.Seq ?? 0) - (b.Seq ?? 0));
};

/**
 * One sample's results for the chosen dates (today by default):
 *   Latest → one result at a time, parameters as tiles, step through older ones
 *   Table  → every result as a row
 *   Trend  → each numeric parameter over time
 */
export default function SampleDetailScreen() {
  const { sampleId = "", name, department, item, color } = useLocalSearchParams<{
    sampleId: string;
    name?: string;
    /** Home tile, e.g. "Blast Furnace". */
    department?: string;
    /** Tab inside it, e.g. "BF 2". */
    item?: string;
    /** The Home tile's color index, so the header matches the tile. */
    color?: string;
  }>();
  // Settings › Display can turn department colors off.
  const { coloredHeaders } = useSettings();
  const tileColor = coloredHeaders ? tileColorAt(color) : undefined;
  // "Blast Furnace › BF 2" under the title.
  const path = [department, item].filter(Boolean).join(" › ") || undefined;

  // Shown in "Recently viewed" on Home.
  useEffect(() => {
    if (!sampleId) return;
    addRecentSample({
      sampleId,
      name: name || "Sample",
      department: department ?? "",
      ...(item ? { item } : {}),
    });
  }, [sampleId, name, department, item]);
  const {
    allSamples,
    allSamplesLoading,
    allSamplesError,
    refresh,
    sampleRange,
    setSampleRange,
  } = useSampleContext();
  const { width } = useWindowDimensions();

  const [view, setView] = useState<DetailView>("latest");

  // This sample's results in the loaded range, newest first.
  const results = useMemo(
    () =>
      allSamples
        .filter((s) => sameSampleId(s.Sample_Id, sampleId))
        .sort((a, b) => resultTime(b) - resultTime(a)),
    [allSamples, sampleId]
  );

  // Which result "Latest" shows (0 = newest). Starts over when the range changes.
  const rangeKey = `${sampleRange.fdt}:${sampleRange.tdt}`;
  const [position, setPosition] = useState({ rangeKey, index: 0 });
  const index = position.rangeKey === rangeKey ? Math.min(position.index, Math.max(results.length - 1, 0)) : 0;
  const showIndex = (next: number) => setPosition({ rangeKey, index: next });
  const current = results[index];

  const columns = useMemo(() => allColumns(results), [results]);

  // Oldest-first points per numeric parameter, for the Trend view.
  const trends = useMemo(() => {
    const oldestFirst = [...results].reverse();
    return columns
      .map((column) => {
        const points: TrendPoint[] = [];
        for (const result of oldestFirst) {
          const p = (result.Data ?? []).find((d) => paramKey(d) === paramKey(column));
          const value = p ? numericValue(p) : null;
          const time = resultTime(result);
          if (p && value !== null && Number.isFinite(time)) {
            points.push({ time, value, out: specStatus(p) === "out" });
          }
        }
        return { column, points };
      })
      .filter((t) => t.points.length > 0);
  }, [results, columns]);

  const parameters = sortedParameters(current);
  const reported = parameters.filter(isReported).length;
  const outOfSpec = parameters.filter((p) => specStatus(p) === "out").length;
  const withSpec = parameters.filter((p) => hasSpec(p) && numericValue(p) !== null).length;

  // 2 tiles per row on phones, 3 on wider screens.
  const contentWidth = Math.min(width, layout.maxWidth) - layout.gutter * 2;
  const columnsPerRow = contentWidth >= 560 ? 3 : 2;
  const tileWidth = (contentWidth - GRID_GAP * (columnsPerRow - 1)) / columnsPerRow;

  const goBack = () => (router.canGoBack() ? router.back() : router.replace("/home"));

  const share = () => {
    if (!current) return;
    const lines = [
      [name, path].filter(Boolean).join(" — "),
      current.SampleCode,
      formatDateTime(current.DateTime),
      "",
      ...parameters.map(
        (p) =>
          `${p.Param}: ${formatParamValue(p)}${p.Uom && isReported(p) ? ` ${p.Uom}` : ""}${specStatus(p) === "out" ? " (out of spec)" : ""}`
      ),
    ];
    Share.share({ message: lines.filter((l) => l !== undefined).join("\n") }).catch((e) =>
      console.warn("Share failed", e)
    );
  };

  const summary = current ? (
    <Card mode="contained" style={styles.summary}>
      <Card.Content style={styles.summaryContent}>
        <View style={styles.summaryTop}>
          <View style={styles.flex}>
            <Text variant="labelLarge" style={styles.onSolid}>
              {formatRelative(resultTime(current))}
            </Text>
            <Text variant="titleMedium" selectable style={[styles.code, styles.onSolid]}>
              {current.SampleCode || "—"}
            </Text>
            <Text variant="bodySmall" style={styles.onSolidMuted}>
              {formatDateTime(current.DateTime)}
            </Text>
          </View>

          {results.length > 1 ? (
            <View style={styles.stepper}>
              <IconButton
                icon="chevron-left"
                mode="contained"
                containerColor={theme.colors.surface}
                iconColor={theme.colors.primary}
                disabled={index >= results.length - 1}
                onPress={() => showIndex(index + 1)}
                accessibilityLabel="Older result"
              />
              <Text
                variant="labelLarge"
                style={styles.onSolid}
                accessibilityLabel={`Result ${index + 1} of ${results.length}, newest first`}
              >
                {index + 1}/{results.length}
              </Text>
              <IconButton
                icon="chevron-right"
                mode="contained"
                containerColor={theme.colors.surface}
                iconColor={theme.colors.primary}
                disabled={index === 0}
                onPress={() => showIndex(index - 1)}
                accessibilityLabel="Newer result"
              />
            </View>
          ) : null}
        </View>

        <View style={styles.pills}>
          {withSpec > 0 ? (
            outOfSpec > 0 ? (
              <View style={[styles.pill, { backgroundColor: theme.colors.errorContainer }]}>
                <Icon source="alert-circle-outline" size={16} color={theme.colors.onErrorContainer} />
                <Text variant="labelMedium" style={{ color: theme.colors.onErrorContainer }}>
                  {outOfSpec} out of spec
                </Text>
              </View>
            ) : (
              <View style={[styles.pill, { backgroundColor: theme.colors.tertiaryContainer }]}>
                <Icon source="check-circle-outline" size={16} color={theme.colors.onTertiaryContainer} />
                <Text variant="labelMedium" style={{ color: theme.colors.onTertiaryContainer }}>
                  All within spec
                </Text>
              </View>
            )
          ) : null}
          <View style={[styles.pill, styles.pillNeutral]}>
            <Text variant="labelMedium" style={styles.onSolid}>
              {reported}/{parameters.length} reported
            </Text>
          </View>
        </View>
      </Card.Content>
    </Card>
  ) : null;

  let body: React.ReactNode;
  if (allSamplesLoading) {
    body = <ActivityIndicator style={styles.loader} />;
  } else if (allSamplesError) {
    body = <EmptyState icon="alert-circle-outline" title="Couldn't load results" message={allSamplesError} />;
  } else if (!current) {
    body = (
      <EmptyState
        icon="calendar-search"
        title="No results"
        message="This sample has no results for the selected dates. Try a longer range."
      />
    );
  } else if (view === "latest") {
    body = (
      <>
        {summary}
        <View style={styles.grid}>
          {parameters.map((p) => (
            <ParameterTile key={paramKey(p)} parameter={p} width={tileWidth} />
          ))}
        </View>
      </>
    );
  } else if (view === "table") {
    body = <ResultsTable results={results} columns={columns} />;
  } else {
    body =
      trends.length > 0 ? (
        <View style={styles.trends}>
          {trends.map(({ column, points }) => (
            <TrendChart
              key={paramKey(column)}
              name={column.Param}
              uom={column.Uom}
              precision={column.Precision}
              min={specLimits(column).min}
              max={specLimits(column).max}
              points={points}
            />
          ))}
        </View>
      ) : (
        <EmptyState title="Nothing to chart" message="These results have no numeric values." />
      );
  }

  return (
    <SafeAreaView style={styles.root} edges={["bottom", "left", "right"]}>
      <Appbar.Header style={tileColor && { backgroundColor: tileColor.fill }}>
        <Appbar.BackAction onPress={goBack} color={tileColor?.on} />
        {/* Paper's MD3 Appbar ignores `subtitle`, so both lines go in the title. */}
        <Appbar.Content
          title={
            <View>
              <Text
                variant="titleLarge"
                numberOfLines={1}
                style={tileColor && { color: tileColor.on }}
              >
                {name || "Sample"}
              </Text>
              {path ? (
                <Text
                  variant="bodySmall"
                  numberOfLines={1}
                  style={[styles.muted, tileColor && { color: tileColor.on }]}
                >
                  {path}
                </Text>
              ) : null}
            </View>
          }
          accessibilityLabel={[name || "Sample", path].filter(Boolean).join(", ")}
        />
        <Appbar.Action
          icon="share-variant-outline"
          onPress={share}
          disabled={!current}
          color={tileColor?.on}
          accessibilityLabel="Share result"
        />
      </Appbar.Header>

      <TabBar tabs={VIEWS} activeKey={view} onChange={(key) => setView(key as DetailView)} fill />

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={false} onRefresh={refresh} />}
      >
        <RangeSelector range={sampleRange} onChange={setSampleRange} />
        {body}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  content: {
    paddingHorizontal: layout.gutter,
    paddingBottom: layout.gutter,
    width: "100%",
    maxWidth: layout.maxWidth,
    alignSelf: "center",
  },
  flex: {
    flex: 1,
  },
  muted: {
    color: theme.colors.onSurfaceVariant,
  },
  summary: {
    backgroundColor: theme.colors.primaryContainer,
    marginBottom: GRID_GAP,
  },
  summaryContent: {
    gap: 12,
  },
  summaryTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  // Text on the blue summary card.
  onSolid: {
    color: theme.colors.onPrimaryContainer,
  },
  onSolidMuted: {
    color: theme.colors.onPrimaryContainer,
    opacity: 0.8,
  },
  code: {
    fontVariant: ["tabular-nums"],
    letterSpacing: 0.5,
  },
  stepper: {
    flexDirection: "row",
    alignItems: "center",
  },
  pills: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    // Keeps the green/red pills distinct from the blue card.
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.9)",
  },
  pillNeutral: {
    backgroundColor: "rgba(255, 255, 255, 0.6)",
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: GRID_GAP,
  },
  trends: {
    gap: GRID_GAP,
  },
  loader: {
    marginTop: 32,
  },
});
