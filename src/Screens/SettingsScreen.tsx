import { Alert, Linking, Platform, ScrollView, StyleSheet } from "react-native";
import notifee, { AuthorizationStatus } from "@notifee/react-native";
import { Divider, List, Switch } from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";

import { layout, theme } from "@/constants/theme";
import { useAuth } from "@/context/AuthContext";
import { useConfirmLogout } from "@/hooks/useConfirmLogout";
import { useSettings } from "@/hooks/useSettings";
import { updateSettings, type AppSettings } from "@/services/settingsStore";

// iOS doesn't let apps turn vibration on or off; it follows the system settings.
const canControlVibration = Platform.OS === "android";

const save = (changes: Partial<AppSettings>) =>
  updateSettings(changes).catch((e) => console.warn("Failed to save settings", e));

/**
 * Turning notifications on needs the OS permission. If the user denied it
 * earlier, the app can't ask again, so offer to open the system settings.
 */
const enableNotifications = async () => {
  if (Platform.OS !== "web") {
    const { authorizationStatus } = await notifee.requestPermission();
    if (authorizationStatus === AuthorizationStatus.DENIED) {
      Alert.alert(
        "Notifications are blocked",
        "Allow notifications for ESL LIMS in your device settings.",
        [
          { text: "Cancel", style: "cancel" },
          { text: "Open Settings", onPress: () => Linking.openSettings() },
        ]
      );
      return;
    }
  }
  await save({ notifications: true });
};

export default function SettingsScreen() {
  const { user } = useAuth();
  const settings = useSettings();
  const confirmLogout = useConfirmLogout();

  const onToggleNotifications = (value: boolean) => {
    if (value) {
      enableNotifications().catch((e) => console.warn("Failed to enable notifications", e));
    } else {
      save({ notifications: false });
    }
  };

  const soundDisabled = !settings.notifications;
  const vibrateDisabled = !settings.notifications || !canControlVibration;

  return (
    // The drawer header covers the top inset.
    <SafeAreaView style={styles.root} edges={["bottom", "left", "right"]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <List.Section>
          <List.Subheader>Notifications</List.Subheader>
          <List.Item
            title="Notifications"
            description="Show alerts for new messages. When off, they're still listed under Notifications."
            descriptionNumberOfLines={3}
            left={(props) => <List.Icon {...props} icon="bell-outline" />}
            right={() => (
              <Switch value={settings.notifications} onValueChange={onToggleNotifications} />
            )}
          />
          <List.Item
            title="Sound"
            description="Play a sound when a notification arrives."
            disabled={soundDisabled}
            style={soundDisabled && styles.disabled}
            left={(props) => <List.Icon {...props} icon="volume-high" />}
            right={() => (
              <Switch
                value={settings.sound}
                onValueChange={(sound) => save({ sound })}
                disabled={soundDisabled}
              />
            )}
          />
          <List.Item
            title="Vibrate"
            description={
              canControlVibration
                ? "Vibrate when a notification arrives."
                : "On iPhone, vibration follows Settings › Sounds & Haptics."
            }
            descriptionNumberOfLines={2}
            disabled={vibrateDisabled}
            style={vibrateDisabled && styles.disabled}
            left={(props) => <List.Icon {...props} icon="vibrate" />}
            right={() => (
              <Switch
                value={canControlVibration ? settings.vibrate : true}
                onValueChange={(vibrate) => save({ vibrate })}
                disabled={vibrateDisabled}
              />
            )}
          />
        </List.Section>

        <Divider />

        <List.Section>
          <List.Subheader>Account</List.Subheader>
          {user && (
            <List.Item
              title={user.userName}
              description={user.role}
              left={(props) => <List.Icon {...props} icon="account-circle-outline" />}
            />
          )}
          <List.Item
            title="Log out"
            titleStyle={styles.danger}
            onPress={confirmLogout}
            left={(props) => <List.Icon {...props} icon="logout" color={theme.colors.error} />}
          />
        </List.Section>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  scroll: {
    width: "100%",
    maxWidth: layout.maxWidth,
    alignSelf: "center",
  },
  disabled: {
    opacity: 0.5,
  },
  danger: {
    color: theme.colors.error,
  },
});
