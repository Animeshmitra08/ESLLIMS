import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { Icon, Text } from "react-native-paper";

import type { IconName } from "@/constants/icons";
import { theme } from "@/constants/theme";

type Props = {
  title: string;
  message?: string;
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
};

/** Centered icon and text standing in for a list or section with no data. */
export default function EmptyState({ title, message, icon = "magnify", style }: Props) {
  return (
    <View style={[styles.root, style]}>
      <Icon source={icon} size={40} color={theme.colors.outline} />
      <Text variant="titleMedium" style={styles.title}>
        {title}
      </Text>
      {message ? (
        <Text variant="bodyMedium" style={styles.message}>
          {message}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    alignItems: "center",
    paddingVertical: 48,
    paddingHorizontal: 24,
  },
  title: {
    marginTop: 12,
    textAlign: "center",
  },
  message: {
    marginTop: 4,
    textAlign: "center",
    color: theme.colors.onSurfaceVariant,
  },
});
