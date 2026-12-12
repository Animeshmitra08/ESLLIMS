import { useState, useSyncExternalStore } from "react";
import { Alert, Linking, Platform, ScrollView, StyleSheet, View } from "react-native";
import * as Application from "expo-application";
import notifee, { AuthorizationStatus } from "@notifee/react-native";
import {
  Avatar,
  Button,
  Dialog,
  Icon,
  List,
  Portal,
  RadioButton,
  SegmentedButtons,
  Switch,
  Text,
} from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";

import type { IconName } from "@/constants/icons";
import { layout, theme } from "@/constants/theme";
import { useAuth } from "@/context/AuthContext";
import { useConfirmLogout } from "@/hooks/useConfirmLogout";
import { useNotifications } from "@/hooks/useNotifications";
import { useSettings } from "@/hooks/useSettings";
import { clearNotifications, markAllNotificationsRead } from "@/services/notificationStore";
import {
  clearOffline,
  offlineSavedAt,
  offlineSize,
  subscribeOffline,
} from "@/services/offlineStore";
import { clearRecentSamples, useHasRecentSamples } from "@/services/recentSamplesStore";
import { SAMPLE_CHECK_MINUTES } from "@/services/sampleAlerts";
import { MIN_BACKGROUND_MINUTES } from "@/services/sampleAlertTask";
import {
  updateSettings,
  type AppSettings,
  type SampleAlertType,
} from "@/services/settingsStore";
import { formatShortDateTime } from "@/utils/sampleResults";

// iOS doesn't let apps turn vibration on or off; it follows the system settings.
const canControlVibration = Platform.OS === "android";

const save = (changes: Partial<AppSettings>) =>
  updateSettings(changes).catch((e) => console.warn("Failed to save settings", e));

/** Ask first, then run `action`. Uses window.confirm on web (no Alert there). */
const confirm = (title: string, message: string, actionLabel: string, action: () => void) => {
  if (Platform.OS === "web") {
    if (window.confirm(message)) action();
    return;
  }
  Alert.alert(title, message, [
    { text: "Cancel", style: "cancel" },
    { text: actionLabel, style: "destructive", onPress: action },
  ]);
};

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

const ALERT_TYPES: { value: SampleAlertType; label: string; description: string }[] = [
  {
    value: "all",
    label: "For every new result",
    description: "Notify me about each new sample result.",
  },
  {
    value: "outOfSpec",
    label: "Out of spec results only",
    description: "Notify me only when a new result has a value outside its spec.",
  },
];

const formatBytes = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

// Re-read the saved size whenever data is saved or cleared.
let offlineVersion = 0;
const subscribeOfflineVersion = (listener: () => void) =>
  subscribeOffline(() => {
    offlineVersion += 1;
    listener();
  });
const getOfflineVersion = () => offlineVersion;

/** One labelled row in the profile card, with an icon in a tinted circle. */
function ProfileDetail({
  icon,
  label,
  value,
}: {
  icon: IconName;
  label: string;
  value: string | null | undefined;
}) {
  return (
    <View style={styles.detailRow}>
      <View style={styles.detailIcon}>
        <Icon source={icon} size={18} color={theme.colors.primary} />
      </View>
      <View style={styles.flex}>
        <Text variant="labelMedium" style={styles.muted}>
          {label}
        </Text>
        <Text variant="bodyLarge" numberOfLines={2}>
          {value || "—"}
        </Text>
      </View>
    </View>
  );
}

/** Profile → Notifications → Display → Data & storage → About → Log out. */
export default function SettingsScreen() {
  const { user } = useAuth();
  const settings = useSettings();
  const confirmLogout = useConfirmLogout();
  const { notifications, unreadCount } = useNotifications();
  const hasRecent = useHasRecentSamples();
  const [alertTypeOpen, setAlertTypeOpen] = useState(false);

  // Size and save time of the data kept on the device.
  // `offlineVersion` changes after each save/clear, so these are read again.
  useSyncExternalStore(subscribeOfflineVersion, getOfflineVersion);
  const savedBytes = offlineSize();
  const savedAt = user ? offlineSavedAt(user.userName) : null;

  const onToggleNotifications = (value: boolean) => {
    if (value) {
      enableNotifications().catch((e) => console.warn("Failed to enable notifications", e));
    } else {
      save({ notifications: false });
    }
  };

  const onToggleSaveOffline = (value: boolean) => {
    if (value) {
      save({ saveOffline: true });
      return;
    }
    confirm(
      "Stop saving data?",
      "The app will load everything from the server each time it opens, and the data saved on this device will be deleted.",
      "Turn off",
      () => {
        save({ saveOffline: false });
        clearOffline();
      }
    );
  };

  const soundDisabled = !settings.notifications;
  const vibrateDisabled = !settings.notifications || !canControlVibration;
  const initials = (user?.userName ?? "?").slice(0, 2).toUpperCase();
  // e.g. "1.0.0 (build 12)".
  const { nativeApplicationVersion: appVersion, nativeBuildVersion: build } = Application;
  const versionText = appVersion ? `${appVersion}${build ? ` (build ${build})` : ""}` : "—";

  return (
    // The stack header covers the top inset.
    <SafeAreaView style={styles.root} edges={["bottom", "left", "right"]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        {/* ─── Profile ─────────────────────────────────────────────── */}
        {user ? (
          <View
            style={styles.profileCard}
            accessible
            accessibilityLabel={[user.userName, user.role, user.companyName]
              .filter(Boolean)
              .join(", ")}
          >
            {/* Avatar on the left, name and role on the right, on a soft blue band. */}
            <View style={styles.profileHeader}>
              <Avatar.Text
                size={64}
                label={initials}
                style={styles.profileAvatar}
                labelStyle={styles.profileInitials}
                color={theme.colors.onPrimaryContainer}
              />
              <View style={styles.profileText}>
                <Text variant="titleLarge" numberOfLines={1} style={styles.profileName}>
                  {user.userName}
                </Text>
                {user.role ? (
                  <View style={styles.rolePill}>
                    <Icon
                      source="shield-account"
                      size={14}
                      color={theme.colors.onPrimaryContainer}
                    />
                    <Text variant="labelMedium" numberOfLines={1} style={styles.rolePillText}>
                      {user.role}
                    </Text>
                  </View>
                ) : null}
              </View>
            </View>

            <View style={styles.profileDetails}>
              <ProfileDetail icon="domain" label="Company" value={user.companyName} />
              <ProfileDetail icon="shield-account-outline" label="Role" value={user.role} />
            </View>
          </View>
        ) : null}

        {/* ─── Notifications ───────────────────────────────────────── */}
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
          <List.Item
            title="Sample alert type"
            description={ALERT_TYPES.find((t) => t.value === settings.sampleAlertType)?.label}
            onPress={() => setAlertTypeOpen(true)}
            left={(props) => <List.Icon {...props} icon="test-tube" />}
            right={(props) => <List.Icon {...props} icon="chevron-right" />}
          />
          <View style={styles.checkEvery}>
            <View style={styles.checkEveryLabel}>
              <List.Icon icon="timer-outline" color={theme.colors.onSurfaceVariant} />
              <View style={styles.flex}>
                <Text variant="bodyLarge">Check for new samples every</Text>
                <Text variant="bodySmall" style={styles.muted}>
                  {settings.sampleCheckMinutes < MIN_BACKGROUND_MINUTES
                    ? `Every ${settings.sampleCheckMinutes} min while the app is open. When it's closed, Android and iPhone allow at most one check every 15 min.`
                    : `Every ${settings.sampleCheckMinutes} min while the app is open. When it's closed, your phone may check less often to save battery.`}
                </Text>
              </View>
            </View>
            <SegmentedButtons
              value={String(settings.sampleCheckMinutes)}
              onValueChange={(value) => save({ sampleCheckMinutes: Number(value) })}
              buttons={SAMPLE_CHECK_MINUTES.map((minutes) => ({
                value: String(minutes),
                label: `${minutes} min`,
              }))}
              density="small"
            />
          </View>
          {Platform.OS !== "web" ? (
            <List.Item
              title="Device notification settings"
              description="Banners, lock screen and Do Not Disturb are set on the device."
              descriptionNumberOfLines={2}
              onPress={() => Linking.openSettings()}
              left={(props) => <List.Icon {...props} icon="cellphone-cog" />}
              right={(props) => <List.Icon {...props} icon="open-in-new" />}
            />
          ) : null}
          <List.Item
            title="Mark all as read"
            description={unreadCount > 0 ? `${unreadCount} unread` : "Nothing unread"}
            disabled={unreadCount === 0}
            style={unreadCount === 0 && styles.disabled}
            onPress={() =>
              markAllNotificationsRead().catch((e) => console.warn("Failed to mark read", e))
            }
            left={(props) => <List.Icon {...props} icon="email-open-outline" />}
          />
          <List.Item
            title="Clear notification history"
            description={
              notifications.length > 0
                ? `${notifications.length} saved on this device`
                : "No saved notifications"
            }
            disabled={notifications.length === 0}
            style={notifications.length === 0 && styles.disabled}
            onPress={() =>
              confirm(
                "Clear notifications?",
                "All saved notifications will be deleted from this device.",
                "Clear",
                () => {
                  clearNotifications().catch((e) =>
                    console.warn("Failed to clear notifications", e)
                  );
                }
              )
            }
            left={(props) => <List.Icon {...props} icon="delete-sweep-outline" />}
          />
        </List.Section>

        {/* ─── Display ─────────────────────────────────────────────── */}
        <List.Section>
          <List.Subheader>Display</List.Subheader>
          <List.Item
            title="Recently viewed on Home"
            description="Show the samples you opened recently at the top of Home."
            descriptionNumberOfLines={2}
            left={(props) => <List.Icon {...props} icon="history" />}
            right={() => (
              <Switch
                value={settings.showRecent}
                onValueChange={(showRecent) => save({ showRecent })}
              />
            )}
          />
          <List.Item
            title="Clear recently viewed"
            disabled={!hasRecent}
            style={!hasRecent && styles.disabled}
            onPress={() => clearRecentSamples()}
            left={(props) => <List.Icon {...props} icon="playlist-remove" />}
          />
          <List.Item
            title="Department colors"
            description="Color a department's screens with its Home tile color."
            descriptionNumberOfLines={2}
            left={(props) => <List.Icon {...props} icon="palette-outline" />}
            right={() => (
              <Switch
                value={settings.coloredHeaders}
                onValueChange={(coloredHeaders) => save({ coloredHeaders })}
              />
            )}
          />
        </List.Section>

        {/* ─── Data & storage ──────────────────────────────────────── */}
        <List.Section>
          <List.Subheader>Data & storage</List.Subheader>
          <List.Item
            title="Save data on this device"
            description="Opens the app instantly with the last loaded results, then updates them."
            descriptionNumberOfLines={3}
            disabled={Platform.OS === "web"}
            left={(props) => <List.Icon {...props} icon="lightning-bolt-outline" />}
            right={() => (
              <Switch
                value={settings.saveOffline && Platform.OS !== "web"}
                onValueChange={onToggleSaveOffline}
                disabled={Platform.OS === "web"}
              />
            )}
          />
          <List.Item
            title="Saved data"
            description={
              savedBytes > 0
                ? `${formatBytes(savedBytes)}${savedAt ? ` · saved ${formatShortDateTime(savedAt)}` : ""}`
                : "Nothing saved yet"
            }
            left={(props) => <List.Icon {...props} icon="database-outline" />}
          />
          <List.Item
            title="Clear saved data"
            description="Deletes it from this device. The app loads it again from the server."
            descriptionNumberOfLines={2}
            disabled={savedBytes === 0}
            style={savedBytes === 0 && styles.disabled}
            onPress={() =>
              confirm(
                "Clear saved data?",
                "The next start will load everything from the server.",
                "Clear",
                clearOffline
              )
            }
            left={(props) => <List.Icon {...props} icon="broom" />}
          />
        </List.Section>

        {/* ─── About ───────────────────────────────────────────────── */}
        <List.Section>
          <List.Subheader>About</List.Subheader>
          <List.Item
            title="ESL LIMS"
            description="Laboratory Information Management System"
            descriptionNumberOfLines={2}
            left={(props) => <List.Icon {...props} icon="flask-outline" />}
          />
          <List.Item
            title="Version"
            description={versionText}
            left={(props) => <List.Icon {...props} icon="information-outline" />}
          />
        </List.Section>

        {/* ─── Log out ─────────────────────────────────────────────── */}
        <Button
          mode="outlined"
          icon="logout"
          textColor={theme.colors.error}
          style={styles.logout}
          contentStyle={styles.logoutContent}
          onPress={confirmLogout}
        >
          Log out
        </Button>
      </ScrollView>

      {/* Sample alert type: pick one; choosing closes the dialog. */}
      <Portal>
        <Dialog visible={alertTypeOpen} onDismiss={() => setAlertTypeOpen(false)}>
          <Dialog.Title>Sample alert type</Dialog.Title>
          <Dialog.Content style={styles.dialogContent}>
            <RadioButton.Group
              value={settings.sampleAlertType}
              onValueChange={(value) => {
                save({ sampleAlertType: value as SampleAlertType });
                setAlertTypeOpen(false);
              }}
            >
              {ALERT_TYPES.map((type) => (
                <RadioButton.Item
                  key={type.value}
                  value={type.value}
                  label={`${type.label}\n${type.description}`}
                  labelVariant="bodyLarge"
                  labelStyle={styles.radioLabel}
                  position="leading"
                  style={styles.radioItem}
                />
              ))}
            </RadioButton.Group>
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setAlertTypeOpen(false)}>Close</Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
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
    paddingBottom: 32,
  },
  profileCard: {
    marginHorizontal: layout.gutter,
    marginTop: layout.gutter,
    marginBottom: 8,
    backgroundColor: theme.colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.outline,
    borderRadius: 20,
    overflow: "hidden",
  },
  profileHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    padding: 16,
    backgroundColor: theme.colors.primaryContainer,
  },
  // White ring so the avatar stands out on the blue band.
  profileAvatar: {
    backgroundColor: theme.colors.surface,
    borderWidth: 3,
    borderColor: theme.colors.surface,
  },
  profileInitials: {
    fontWeight: "700",
  },
  profileText: {
    flex: 1,
    alignItems: "flex-start",
    gap: 6,
  },
  profileName: {
    fontWeight: "700",
    color: theme.colors.onPrimaryContainer,
  },
  // White pill on the blue band.
  rolePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    maxWidth: "100%",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: theme.colors.surface,
  },
  rolePillText: {
    color: theme.colors.onPrimaryContainer,
    flexShrink: 1,
  },
  profileDetails: {
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  detailRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingVertical: 8,
  },
  detailIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.background,
  },
  flex: {
    flex: 1,
  },
  muted: {
    color: theme.colors.onSurfaceVariant,
  },
  disabled: {
    opacity: 0.5,
  },
  dialogContent: {
    paddingHorizontal: 8,
  },
  radioItem: {
    paddingVertical: 4,
  },
  radioLabel: {
    textAlign: "left",
  },
  checkEvery: {
    paddingLeft: 16,
    paddingRight: 24,
    paddingVertical: 8,
    gap: 10,
  },
  checkEveryLabel: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 16,
  },
  logout: {
    marginHorizontal: layout.gutter,
    marginTop: 8,
    borderColor: theme.colors.error,
  },
  logoutContent: {
    height: 48,
  },
});
