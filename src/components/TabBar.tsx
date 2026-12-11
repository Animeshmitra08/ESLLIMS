import { useEffect, useRef } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { Text, TouchableRipple } from "react-native-paper";

import { theme } from "@/constants/theme";

type Props = {
  tabs: { key: string; label: string }[];
  activeKey: string | undefined;
  onChange: (key: string) => void;
  /** Spread the tabs over the full width instead of scrolling. */
  fill?: boolean;
};

/** Underlined text tabs on a white bar; scrolls sideways when there are many. */
export default function TabBar({ tabs, activeKey, onChange, fill = false }: Props) {
  const scrollRef = useRef<ScrollView>(null);
  // Each tab's x position, so the active tab can be scrolled into view.
  const tabX = useRef(new Map<string, number>());

  // When the tab changes (e.g. by swiping the page), bring it into view.
  useEffect(() => {
    const x = activeKey !== undefined ? tabX.current.get(activeKey) : undefined;
    if (x !== undefined) scrollRef.current?.scrollTo({ x: Math.max(0, x - 48), animated: true });
  }, [activeKey]);

  const items = tabs.map((tab) => {
    const active = tab.key === activeKey;
    return (
      <TouchableRipple
        key={tab.key}
        onLayout={(e) => tabX.current.set(tab.key, e.nativeEvent.layout.x)}
        onPress={() => onChange(tab.key)}
        accessibilityRole="tab"
        accessibilityState={{ selected: active }}
        style={[styles.tab, fill && styles.tabFill, active && styles.tabActive]}
      >
        <Text
          variant="labelLarge"
          numberOfLines={1}
          style={{ color: active ? theme.colors.primary : theme.colors.onSurfaceVariant }}
        >
          {tab.label}
        </Text>
      </TouchableRipple>
    );
  });

  return (
    <View style={styles.bar} accessibilityRole="tablist">
      {fill ? (
        <View style={styles.fillRow}>{items}</View>
      ) : (
        <ScrollView
          ref={scrollRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
        >
          {items}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: theme.colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.outlineVariant,
  },
  scrollContent: {
    paddingHorizontal: 8,
  },
  fillRow: {
    flexDirection: "row",
  },
  tab: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
  },
  tabFill: {
    flex: 1,
    alignItems: "center",
  },
  tabActive: {
    borderBottomColor: theme.colors.primary,
  },
});
