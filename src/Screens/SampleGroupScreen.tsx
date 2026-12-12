import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { ActivityIndicator, Appbar, Text } from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";

import EmptyState from "@/components/EmptyState";
import TabBar from "@/components/TabBar";
import LatestSampleCard from "@/components/sample/LatestSampleCard";
import { tileColorAt } from "@/constants/colors";
import { combinedGroupNamed, iconForTitle, normalizeTitle } from "@/constants/sampleGroups";
import { layout, theme } from "@/constants/theme";
import { useSampleContext } from "@/context/SampleContext";
import { useSettings } from "@/hooks/useSettings";
import type { SampleResponse, SubSbuDataTypes } from "@/types/SampleDataTypes";
import { materialNameOf, samplePlacement } from "@/utils/displayName";
import { presetForTime, presetRange, resultTime } from "@/utils/sampleResults";

type Tab = { title: string; items: SubSbuDataTypes[] };

/**
 * The samples in one Home grid tile, as cards showing each one's latest result.
 * A combined tile (e.g. Blast Furnace) shows one tab per member (BF 2, BF 3).
 */
export default function SampleGroupScreen() {
  const { title = "", color } = useLocalSearchParams<{
    title: string;
    /** The Home tile's color index, so the header matches the tile. */
    color?: string;
  }>();
  // Settings › Display can turn department colors off.
  const { coloredHeaders } = useSettings();
  const tileColor = coloredHeaders ? tileColorAt(color) : undefined;
  const {
    samples,
    loading,
    refresh,
    refreshResults,
    recentSamples,
    recentSamplesLoading,
    setSampleRange,
  } = useSampleContext();
  const [selectedTab, setSelectedTab] = useState<string | null>(null);

  const combined = combinedGroupNamed(title);

  const tabs = useMemo<Tab[]>(() => {
    const placed = samples
      .map((sample) => ({ sample, placement: samplePlacement(sample) }))
      .filter(({ placement }) => normalizeTitle(placement.tile) === normalizeTitle(title));
    if (!combined) return [{ title, items: placed.map((p) => p.sample) }];

    // Tabs in the configured member order, then any others; empty tabs are left out.
    const byTab = new Map<string, SubSbuDataTypes[]>(combined.members.map((m) => [m, []]));
    for (const { sample, placement } of placed) {
      const tab = placement.tab ?? title;
      byTab.set(tab, [...(byTab.get(tab) ?? []), sample]);
    }
    return [...byTab]
      .map(([tabTitle, items]) => ({ title: tabTitle, items }))
      .filter((tab) => tab.items.length > 0);
  }, [samples, title, combined]);

  // Newest result per sample id in the last 7 days (whatever range is selected elsewhere).
  const latestById = useMemo(() => {
    const map = new Map<string, SampleResponse>();
    for (const result of recentSamples) {
      const id = result.Sample_Id?.trim().toLowerCase();
      if (!id) continue;
      const seen = map.get(id);
      if (!seen || resultTime(result) > resultTime(seen)) map.set(id, result);
    }
    return map;
  }, [recentSamples]);

  const latestOf = (item: SubSbuDataTypes) => latestById.get(item.SampleId.trim().toLowerCase());
  // Only samples with a result in the last 7 days get a card, newest result first.
  const withResults = (list: SubSbuDataTypes[]) =>
    list
      .filter((item) => latestOf(item))
      .sort((a, b) => resultTime(latestOf(b)!) - resultTime(latestOf(a)!));

  // Each time the screen is opened (or returned to), fetch today's results
  // again so new samples appear; what's shown stays until they arrive.
  useFocusEffect(
    useCallback(() => {
      refreshResults();
    }, [refreshResults])
  );

  // Still loading: nothing found yet, or the samples list itself isn't in.
  const waiting = loading || recentSamplesLoading;

  // Tabs without recent results are hidden, like tiles on Home. While days are
  // still loading, tabs with results so far are shown (all of them if none yet).
  const tabsWithResults = tabs.filter((tab) => withResults(tab.items).length > 0);
  const visibleTabs = tabsWithResults.length > 0 || !waiting ? tabsWithResults : tabs;

  const activeIndex = Math.max(
    0,
    visibleTabs.findIndex((t) => t.title === selectedTab)
  );
  const activeTab = visibleTabs[activeIndex];

  // One page per tab, side by side; swiping pages changes the tab and vice versa.
  const { width: pageWidth } = useWindowDimensions();
  const pagerRef = useRef<ScrollView>(null);

  // Tapping a tab (or tabs appearing while loading) moves the pager to it.
  useEffect(() => {
    pagerRef.current?.scrollTo({ x: activeIndex * pageWidth, animated: true });
  }, [activeIndex, pageWidth]);

  const onSwipeEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const index = Math.round(e.nativeEvent.contentOffset.x / pageWidth);
    const tab = visibleTabs[index];
    if (tab) setSelectedTab(tab.title);
  };

  const goBack = () => (router.canGoBack() ? router.back() : router.replace("/home"));

  const renderPage = (tab: Tab | undefined) => {
    const items = withResults(tab?.items ?? []);
    return (
      <ScrollView
        key={tab?.title ?? "empty"}
        style={{ width: pageWidth }}
        contentContainerStyle={styles.content}
        nestedScrollEnabled
        refreshControl={<RefreshControl refreshing={false} onRefresh={refresh} />}
      >
        {items.map((item) => (
          <LatestSampleCard
            key={item.SampleId}
            name={materialNameOf(item)}
            icon={iconForTitle(title)}
            color={tileColor}
            latest={latestOf(item)}
            loading={recentSamplesLoading}
            onPress={() => {
              // Open the detail on the smallest range that includes the latest
              // result: Today, 3 days, 7 days…
              const latest = latestOf(item);
              if (latest) setSampleRange(presetRange(presetForTime(resultTime(latest)).days));
              router.push({
                pathname: "/sample/[sampleId]",
                params: {
                  sampleId: item.SampleId,
                  name: materialNameOf(item),
                  // "Blast Furnace › BF 2" under the title on the detail screen.
                  department: title,
                  ...(tileColorAt(color) && color ? { color } : {}),
                  ...(combined && tab ? { item: tab.title } : {}),
                },
              });
            }}
          />
        ))}

        {waiting ? (
          // More cards can appear as older days arrive.
          items.length > 0 ? (
            <Text variant="bodySmall" style={styles.loadingMore}>
              Loading older results…
            </Text>
          ) : (
            <ActivityIndicator style={styles.loader} />
          )
        ) : items.length === 0 ? (
          <EmptyState
            icon="calendar-blank-outline"
            title="No recent results"
            message="No sample in this group has results from the last 7 days."
          />
        ) : null}
      </ScrollView>
    );
  };

  return (
    <SafeAreaView style={styles.root} edges={["bottom", "left", "right"]}>
      <Appbar.Header style={tileColor && { backgroundColor: tileColor.fill }}>
        <Appbar.BackAction onPress={goBack} color={tileColor?.on} />
        <Appbar.Content title={title || "Samples"} color={tileColor?.on} />
      </Appbar.Header>

      {combined && visibleTabs.length > 0 ? (
        <TabBar
          tabs={visibleTabs.map((tab) => ({
            key: tab.title,
            // Counts samples with results in the last 7 days, like the cards below.
            label: `${tab.title} (${withResults(tab.items).length})`,
          }))}
          activeKey={activeTab?.title}
          onChange={setSelectedTab}
        />
      ) : null}

      {visibleTabs.length > 1 ? (
        <ScrollView
          ref={pagerRef}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={onSwipeEnd}
          style={styles.pager}
        >
          {visibleTabs.map(renderPage)}
        </ScrollView>
      ) : (
        renderPage(activeTab)
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  pager: {
    flex: 1,
  },
  content: {
    padding: layout.gutter,
    gap: 12,
    width: "100%",
    maxWidth: layout.maxWidth,
    alignSelf: "center",
  },
  loader: {
    marginTop: 32,
  },
  loadingMore: {
    textAlign: "center",
    color: theme.colors.onSurfaceVariant,
  },
});
