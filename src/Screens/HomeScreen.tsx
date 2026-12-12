import { useEffect, useMemo, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { ActivityIndicator, Avatar, Card, Searchbar, Text } from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";

import EmptyState from "@/components/EmptyState";
import GreetingCard from "@/components/GreetingCard";
import { tilePalette, type TileColor } from "@/constants/colors";
import type { IconName } from "@/constants/icons";
import { layout, theme } from "@/constants/theme";
import { useAuth } from "@/context/AuthContext";
import { useSampleContext } from "@/context/SampleContext";
import { useSettings } from "@/hooks/useSettings";
import type { SubSbuDataTypes } from "@/types/SampleDataTypes";
import { compareTiles, iconForTitle } from "@/constants/sampleGroups";
import { useRecentSamples, type RecentSample } from "@/services/recentSamplesStore";
import { materialNameOf, samplePlacement } from "@/utils/displayName";
import { presetForTime, presetRange, resultTime } from "@/utils/sampleResults";

const GRID_GAP = 12;
// Wide enough for most sample names, with the next card peeking in.
const RECENT_CARD_WIDTH = 220;

type GridGroup = {
  title: string;
  /** Samples in the tile. */
  count: number;
  /** Tabs the tile opens with; 0 for tiles without tabs. */
  tabCount: number;
};

/** Groups samples into tiles and counts them, in TILE_ORDER. */
const groupByTitle = (samples: SubSbuDataTypes[]): GridGroup[] => {
  const tiles = new Map<string, { count: number; tabs: Set<string> }>();
  for (const sample of samples) {
    const { tile, tab } = samplePlacement(sample);
    const entry = tiles.get(tile) ?? { count: 0, tabs: new Set<string>() };
    entry.count += 1;
    // Same tab names as SampleGroupScreen, so the count matches its tab bar.
    if (tab) entry.tabs.add(tab);
    tiles.set(tile, entry);
  }
  return [...tiles]
    .map(([title, { count, tabs }]) => ({ title, count, tabCount: tabs.size }))
    .sort((a, b) => compareTiles(a.title, b.title));
};

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Most search results shown at once. */
const MAX_RESULTS = 60;

type SearchEntry = {
  sample: SubSbuDataTypes;
  name: string;
  /** Home tile, e.g. "Blast Furnace". */
  department: string;
  /** Tab inside it, e.g. "BF 2". */
  item: string | null;
  /** Lowercase text the query is matched against. */
  haystack: string;
};

/** A colored card with an icon, a title and a subtitle (Recently viewed and search). */
function SampleCard({
  name,
  subtitle,
  icon,
  color,
  width,
  onPress,
}: {
  name: string;
  subtitle: string;
  icon: IconName;
  color: TileColor;
  width: number;
  onPress: () => void;
}) {
  return (
    <Card
      mode="contained"
      style={{ width, backgroundColor: color.fill }}
      onPress={onPress}
      accessibilityLabel={subtitle ? `${name}, ${subtitle}` : name}
    >
      <Card.Content style={styles.sampleCardContent}>
        <Avatar.Icon size={36} icon={icon} style={styles.sampleCardIcon} color={color.on} />
        <View style={styles.sampleCardText}>
          <Text variant="titleSmall" numberOfLines={2} style={{ color: color.on }}>
            {name}
          </Text>
          {subtitle ? (
            <Text
              variant="bodySmall"
              numberOfLines={2}
              style={[styles.sampleCardSubtitle, { color: color.on }]}
            >
              {subtitle}
            </Text>
          ) : null}
        </View>
      </Card.Content>
    </Card>
  );
}

/** "3 items · 12 materials"; a tile without tabs counts as 1 item. */
const tileSubtitle = ({ count, tabCount }: GridGroup) =>
  `${plural(Math.max(tabCount, 1), "item")} · ${plural(count, "material")}`;

export default function HomeScreen() {
  const { user } = useAuth();
  // Already de-duplicated by SampleId in SampleContext.
  const {
    samples,
    loading,
    error,
    refresh,
    recentSamples: last7DaysResults,
    recentSamplesLoading: last7DaysLoading,
  } = useSampleContext();
  const { width } = useWindowDimensions();

  // Only samples with a result in the last 7 days count, like on the group page,
  // so departments without any recent data don't get a tile.
  const samplesWithResults = useMemo(() => {
    const ids = new Set(
      last7DaysResults.map((r) => r.Sample_Id?.trim().toLowerCase()).filter(Boolean),
    );
    return samples.filter((s) => ids.has(s.SampleId.trim().toLowerCase()));
  }, [samples, last7DaysResults]);

  const groups = useMemo(() => groupByTitle(samplesWithResults), [samplesWithResults]);
  // Tiles can still appear while older days load.
  const waiting = loading || last7DaysLoading;

  // ─── Search ─────────────────────────────────────────────────────────────
  const [query, setQuery] = useState("");
  const { setSampleRange } = useSampleContext();

  // Newest result per sample in the last 7 days, to open its detail on the right range.
  const latestById = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of last7DaysResults) {
      const id = r.Sample_Id?.trim().toLowerCase();
      if (!id) continue;
      const time = resultTime(r);
      if (!map.has(id) || time > (map.get(id) ?? 0)) map.set(id, time);
    }
    return map;
  }, [last7DaysResults]);

  // Every material, with the names it can be found by.
  const searchIndex = useMemo<SearchEntry[]>(
    () =>
      samples.map((sample) => {
        const { tile, tab } = samplePlacement(sample);
        const name = materialNameOf(sample);
        return {
          sample,
          name,
          department: tile,
          item: tab,
          haystack: [name, sample.SampleName, tab, tile].filter(Boolean).join(" ").toLowerCase(),
        };
      }),
    [samples],
  );

  const trimmedQuery = query.trim().toLowerCase();
  const searchResults = useMemo(() => {
    if (!trimmedQuery) return [];
    // Every word must match somewhere: "bf2 slag" finds Slag under BF 2.
    const words = trimmedQuery.split(/\s+/);
    const hasRecent = (e: SearchEntry) => latestById.has(e.sample.SampleId.trim().toLowerCase());
    return searchIndex
      .filter((e) => words.every((w) => e.haystack.includes(w)))
      .sort(
        (a, b) =>
          // Names starting with the query first, then ones with recent results, then A–Z.
          Number(b.name.toLowerCase().startsWith(trimmedQuery)) -
            Number(a.name.toLowerCase().startsWith(trimmedQuery)) ||
          Number(hasRecent(b)) - Number(hasRecent(a)) ||
          a.name.localeCompare(b.name),
      );
  }, [trimmedQuery, searchIndex, latestById]);

  // Recently opened samples, newest first.
  const recentSamples = useRecentSamples(user?.userName);
  // Settings › Display.
  const { showRecent } = useSettings();

  // A sample's card takes its department tile's color from the grid.
  const colorIndexOfDepartment = (department: string, fallbackIndex: number) => {
    const index = groups.findIndex((g) => g.title === department);
    return (index >= 0 ? index : fallbackIndex) % tilePalette.length;
  };

  // The tile's color index goes along so the next screens' headers match it.
  const openTile = (group: GridGroup, colorIndex: number) =>
    router.push({
      pathname: "/group/[title]",
      params: { title: group.title, color: String(colorIndex) },
    });

  const openRecentSample = (sample: RecentSample, colorIndex: number) =>
    router.push({
      pathname: "/sample/[sampleId]",
      params: {
        sampleId: sample.sampleId,
        name: sample.name,
        department: sample.department,
        color: String(colorIndex),
        ...(sample.item ? { item: sample.item } : {}),
      },
    });

  const openSearchResult = (entry: SearchEntry, colorIndex: number) => {
    // Open on the smallest range that includes its latest result, like the department page.
    const latest = latestById.get(entry.sample.SampleId.trim().toLowerCase());
    if (latest !== undefined) setSampleRange(presetRange(presetForTime(latest).days));
    router.push({
      pathname: "/sample/[sampleId]",
      params: {
        sampleId: entry.sample.SampleId,
        name: entry.name,
        department: entry.department,
        color: String(colorIndex),
        ...(entry.item ? { item: entry.item } : {}),
      },
    });
  };

  // Shows the exact tile titles (hidden characters included) to check the
  // names in COMBINED_GROUPS against. Remove once the grouping is confirmed.
  useEffect(() => {
    if (__DEV__ && groups.length > 0) {
      console.log("Home tile titles:", JSON.stringify(groups.map((g) => g.title)));
    }
  }, [groups]);

  // The route guard keeps this screen unreachable while logged out.
  if (!user) return null;

  // 2 columns on phones, 3 on wider screens.
  const contentWidth = Math.min(width, layout.maxWidth) - layout.gutter * 2;
  const columns = contentWidth >= 600 ? 3 : 2;
  const tileWidth = (contentWidth - GRID_GAP * (columns - 1)) / columns;

  return (
    // The stack header covers the top inset; logout lives in its profile menu.
    <SafeAreaView style={styles.root} edges={["bottom", "left", "right"]}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={<RefreshControl refreshing={false} onRefresh={refresh} />}
      >
        <GreetingCard userName={user.userName} role={user.role} />

        <Searchbar
          placeholder="Search materials"
          value={query}
          onChangeText={setQuery}
          style={styles.search}
          inputStyle={styles.searchInput}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
        />

        {trimmedQuery ? (
          <>
            <Text variant="titleMedium" style={styles.sectionTitle}>
              {searchResults.length > 0
                ? `${plural(searchResults.length, "material")} found`
                : "Search results"}
            </Text>
            {searchResults.length > 0 ? (
              <View style={styles.grid}>
                {searchResults.slice(0, MAX_RESULTS).map((entry, index) => {
                  const colorIndex = colorIndexOfDepartment(entry.department, index);
                  return (
                    <SampleCard
                      key={entry.sample.SampleId}
                      name={entry.name}
                      // "BF 2 · Blast Furnace", or just the department when it has no tabs.
                      subtitle={[entry.item, entry.department].filter(Boolean).join(" · ")}
                      icon={iconForTitle(entry.department)}
                      color={tilePalette[colorIndex]}
                      width={tileWidth}
                      onPress={() => openSearchResult(entry, colorIndex)}
                    />
                  );
                })}
              </View>
            ) : waiting && samples.length === 0 ? (
              <ActivityIndicator style={styles.loader} />
            ) : (
              <EmptyState
                icon="magnify-close"
                title="No materials found"
                message={`Nothing matches "${query.trim()}".`}
              />
            )}
            {searchResults.length > MAX_RESULTS ? (
              <Text variant="bodySmall" style={styles.loadingMore}>
                Showing the first {MAX_RESULTS}. Type more to narrow it down.
              </Text>
            ) : null}
          </>
        ) : null}

        {!trimmedQuery && showRecent && recentSamples.length > 0 ? (
          <>
            <Text variant="titleMedium" style={styles.sectionTitle}>
              Recently viewed
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              snapToInterval={RECENT_CARD_WIDTH + GRID_GAP}
              decelerationRate="fast"
              contentContainerStyle={styles.slider}
            >
              {recentSamples.map((sample, index) => {
                const colorIndex = colorIndexOfDepartment(sample.department, index);
                const color = tilePalette[colorIndex];
                // "BF 2 · Blast Furnace", or just the department when it has no tabs.
                const subtitle = [sample.item, sample.department].filter(Boolean).join(" · ");
                return (
                  <SampleCard
                    key={sample.sampleId}
                    name={sample.name}
                    subtitle={subtitle}
                    icon={iconForTitle(sample.department)}
                    color={color}
                    width={RECENT_CARD_WIDTH}
                    onPress={() => openRecentSample(sample, colorIndex)}
                  />
                );
              })}
            </ScrollView>
          </>
        ) : null}

        {trimmedQuery ? null : (
          <>
            <Text variant="titleMedium" style={styles.sectionTitle}>
              Departments
            </Text>

            {groups.length > 0 ? (
              <View style={styles.grid}>
                {groups.map((group, index) => {
                  // Each tile's icon gets the next color, so neighbours differ.
                  const colorIndex = index % tilePalette.length;
                  const color = tilePalette[colorIndex];
                  return (
                    <Card
                      key={group.title}
                      mode="outlined"
                      style={[styles.gridCard, { width: tileWidth }]}
                      onPress={() => openTile(group, colorIndex)}
                      accessibilityLabel={`${group.title}, ${tileSubtitle(group)}`}
                    >
                      <Card.Content style={styles.tile}>
                        <Avatar.Icon
                          size={44}
                          icon={iconForTitle(group.title)}
                          style={{ backgroundColor: color.fill }}
                          color={color.on}
                        />
                        <Text variant="titleMedium" numberOfLines={2} style={styles.tileTitle}>
                          {group.title}
                        </Text>
                        <Text variant="bodySmall" style={styles.muted}>
                          {tileSubtitle(group)}
                        </Text>
                      </Card.Content>
                    </Card>
                  );
                })}
              </View>
            ) : waiting ? (
              <ActivityIndicator style={styles.loader} />
            ) : error ? (
              <EmptyState
                icon="alert-circle-outline"
                title="Couldn't load samples"
                message={error}
              />
            ) : (
              <EmptyState
                icon="calendar-blank-outline"
                title="No recent results"
                message="No department has results from the last 7 days."
              />
            )}

            {groups.length > 0 && waiting ? (
              <Text variant="bodySmall" style={styles.loadingMore}>
                Loading older results…
              </Text>
            ) : null}
          </>
        )}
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
    padding: layout.gutter,
    width: "100%",
    maxWidth: layout.maxWidth,
    alignSelf: "center",
  },
  muted: {
    color: theme.colors.onSurfaceVariant,
  },
  sectionTitle: {
    marginTop: 24,
    marginBottom: 12,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: GRID_GAP,
  },
  gridCard: {
    backgroundColor: theme.colors.surface,
    borderColor: theme.colors.outline,
  },
  slider: {
    gap: GRID_GAP,
    // Room for the card outlines at the edges.
    paddingVertical: 2,
  },
  search: {
    marginTop: 16,
    backgroundColor: theme.colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.outline,
  },
  searchInput: {
    minHeight: 0,
  },
  sampleCardContent: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 12,
  },
  sampleCardText: {
    flex: 1,
  },
  // A soft white circle on the colored card, so the icon reads as a badge.
  sampleCardIcon: {
    backgroundColor: "rgba(255, 255, 255, 0.55)",
  },
  sampleCardSubtitle: {
    opacity: 0.85,
  },
  tile: {
    alignItems: "center",
    gap: 4,
    paddingVertical: 16,
  },
  tileTitle: {
    marginTop: 8,
    textAlign: "center",
  },
  loader: {
    marginTop: 32,
  },
  loadingMore: {
    marginTop: 12,
    textAlign: "center",
    color: theme.colors.onSurfaceVariant,
  },
});
