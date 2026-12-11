import { useEffect, useMemo } from "react";
import { RefreshControl, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { ActivityIndicator, Avatar, Card, Text } from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";

import EmptyState from "@/components/EmptyState";
import { tilePalette } from "@/constants/colors";
import { layout, theme } from "@/constants/theme";
import { useAuth } from "@/context/AuthContext";
import { useSampleContext } from "@/context/SampleContext";
import type { SubSbuDataTypes } from "@/types/SampleDataTypes";
import { compareTiles, iconForTitle } from "@/constants/sampleGroups";
import { useRecentSamples, type RecentSample } from "@/services/recentSamplesStore";
import { samplePlacement } from "@/utils/displayName";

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
      last7DaysResults.map((r) => r.Sample_Id?.trim().toLowerCase()).filter(Boolean)
    );
    return samples.filter((s) => ids.has(s.SampleId.trim().toLowerCase()));
  }, [samples, last7DaysResults]);

  const groups = useMemo(() => groupByTitle(samplesWithResults), [samplesWithResults]);
  // Tiles can still appear while older days load.
  const waiting = loading || last7DaysLoading;

  // Recently opened samples, newest first.
  const recentSamples = useRecentSamples(user?.userName);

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

  // Shows the exact tile titles (hidden characters included) to check the
  // names in COMBINED_GROUPS against. Remove once the grouping is confirmed.
  useEffect(() => {
    if (__DEV__ && groups.length > 0) {
      console.log("Home tile titles:", JSON.stringify(groups.map((g) => g.title)));
    }
  }, [groups]);

  // The route guard keeps this screen unreachable while logged out.
  if (!user) return null;

  const initials = user.userName.slice(0, 2).toUpperCase();

  // 2 columns on phones, 3 on wider screens.
  const contentWidth = Math.min(width, layout.maxWidth) - layout.gutter * 2;
  const columns = contentWidth >= 600 ? 3 : 2;
  const tileWidth = (contentWidth - GRID_GAP * (columns - 1)) / columns;

  return (
    // The drawer header covers the top inset; logout lives in the drawer.
    <SafeAreaView style={styles.root} edges={["bottom", "left", "right"]}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={false} onRefresh={refresh} />}
      >
        <View style={styles.greeting}>
          <Avatar.Text
            size={48}
            label={initials}
            style={styles.avatar}
            color={theme.colors.onPrimaryContainer}
          />
          <View style={styles.greetingText}>
            <Text variant="bodyMedium" style={styles.muted}>
              Welcome back
            </Text>
            <Text variant="titleLarge" numberOfLines={1}>
              {user.userName}
            </Text>
            {user.role ? (
              <Text variant="bodySmall" numberOfLines={1} style={styles.muted}>
                {user.role}
              </Text>
            ) : null}
          </View>
        </View>

        {recentSamples.length > 0 ? (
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
                  <Card
                    key={sample.sampleId}
                    mode="contained"
                    style={[styles.recentCard, { backgroundColor: color.fill }]}
                    onPress={() => openRecentSample(sample, colorIndex)}
                    accessibilityLabel={`${sample.name}, ${subtitle}`}
                  >
                    <Card.Content style={styles.recentContent}>
                      <Avatar.Icon
                        size={36}
                        icon={iconForTitle(sample.department)}
                        style={styles.recentIcon}
                        color={color.on}
                      />
                      <View style={styles.recentText}>
                        <Text variant="titleSmall" numberOfLines={1} style={{ color: color.on }}>
                          {sample.name}
                        </Text>
                        {subtitle ? (
                          <Text
                            variant="bodySmall"
                            numberOfLines={1}
                            style={[styles.recentSubtitle, { color: color.on }]}
                          >
                            {subtitle}
                          </Text>
                        ) : null}
                      </View>
                    </Card.Content>
                  </Card>
                );
              })}
            </ScrollView>
          </>
        ) : null}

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
          <EmptyState icon="alert-circle-outline" title="Couldn't load samples" message={error} />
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
  greeting: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    paddingVertical: 8,
  },
  avatar: {
    backgroundColor: theme.colors.primaryContainer,
  },
  greetingText: {
    flex: 1,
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
  recentCard: {
    width: RECENT_CARD_WIDTH,
  },
  recentContent: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 12,
  },
  recentText: {
    flex: 1,
  },
  // A soft white circle on the colored card, so the icon reads as a badge.
  recentIcon: {
    backgroundColor: "rgba(255, 255, 255, 0.55)",
  },
  recentSubtitle: {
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
