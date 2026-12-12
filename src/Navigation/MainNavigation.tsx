import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { router, Stack } from "expo-router";
import { Appbar, Avatar, Badge, Divider, Menu, Text, TouchableRipple } from "react-native-paper";

import { theme } from "@/constants/theme";
import { useAuth } from "@/context/AuthContext";
import { useConfirmLogout } from "@/hooks/useConfirmLogout";
import { useNotifications, useNotificationSync } from "@/hooks/useNotifications";
import { useSampleAlerts } from "@/hooks/useSampleAlerts";

/**
 * The logged-in screens. Home's header has settings, the notification bell
 * and the profile menu; the other screens get a back arrow.
 *
 * To add a screen:
 *   1. Create it in src/Screens (e.g. src/Screens/ReportsScreen.tsx).
 *   2. Add a route file src/app/(main)/reports.tsx containing
 *      `export { default } from "@/Screens/ReportsScreen";`
 *   3. Add a <Stack.Screen name="reports" options={{ title: "Reports" }} /> below.
 */
export default function MainNavigation() {
  // This layout only renders while logged in.
  useNotificationSync();
  useSampleAlerts();

  return (
    <Stack
      screenOptions={{
        header: (props) => <AppHeader {...props} />,
        contentStyle: { backgroundColor: theme.colors.background },
      }}
    >
      {/* First screen = the one shown after login. */}
      <Stack.Screen name="home" options={{ title: "ESL LIMS" }} />
      <Stack.Screen name="notifications" options={{ title: "Notifications" }} />
      <Stack.Screen name="send-notification" options={{ title: "Send Notification" }} />
      <Stack.Screen name="settings" options={{ title: "Settings" }} />
    </Stack>
  );
}

const formatCount = (count: number) => (count > 99 ? "99+" : String(count));

// The parts of the stack's header props that are used here.
type HeaderProps = { options: { title?: string }; route: { name: string } };

function AppHeader({ options, route }: HeaderProps) {
  const isHome = route.name === "home";
  const title = options.title ?? route.name;

  if (!isHome) {
    const goBack = () => (router.canGoBack() ? router.back() : router.replace("/home"));
    return (
      <Appbar.Header>
        <Appbar.BackAction onPress={goBack} />
        <Appbar.Content title={title} />
      </Appbar.Header>
    );
  }

  return (
    <Appbar.Header>
      <Appbar.Content title={title} titleStyle={styles.brand} />
      <Appbar.Action
        icon="cog-outline"
        onPress={() => router.push("/settings")}
        accessibilityLabel="Settings"
      />
      <NotificationBell />
      <ProfileMenu />
    </Appbar.Header>
  );
}

function NotificationBell() {
  const { unreadCount } = useNotifications();
  return (
    <View>
      <Appbar.Action
        icon="bell-outline"
        onPress={() => router.push("/notifications")}
        accessibilityLabel={unreadCount ? `Notifications, ${unreadCount} unread` : "Notifications"}
      />
      <Badge visible={unreadCount > 0} size={16} style={styles.bellBadge}>
        {formatCount(unreadCount)}
      </Badge>
    </View>
  );
}

/** Profile icon → who's logged in, Send Notification and Log out. */
function ProfileMenu() {
  const { user } = useAuth();
  const confirmLogout = useConfirmLogout();
  const [open, setOpen] = useState(false);
  const initials = (user?.userName ?? "?").slice(0, 2).toUpperCase();

  const close = () => setOpen(false);
  const go = (action: () => void) => {
    close();
    action();
  };

  return (
    <Menu
      visible={open}
      onDismiss={close}
      anchorPosition="bottom"
      anchor={
        <TouchableRipple
          onPress={() => setOpen(true)}
          borderless
          style={styles.profileButton}
          accessibilityRole="button"
          accessibilityLabel={`Profile, ${user?.userName ?? ""}`}
        >
          <Avatar.Text
            size={32}
            label={initials}
            style={styles.avatar}
            color={theme.colors.onPrimaryContainer}
          />
        </TouchableRipple>
      }
    >
      {user ? (
        <View style={styles.profileInfo}>
          <Text variant="titleSmall" numberOfLines={1}>
            {user.userName}
          </Text>
          {user.role ? (
            <Text variant="bodySmall" numberOfLines={2} style={styles.muted}>
              {user.role}
            </Text>
          ) : null}
        </View>
      ) : null}
      <Divider />
      <Menu.Item
        leadingIcon="send-outline"
        title="Send Notification"
        onPress={() => go(() => router.push("/send-notification"))}
      />
      <Menu.Item
        leadingIcon="logout"
        title="Log out"
        titleStyle={{ color: theme.colors.error }}
        onPress={() => go(confirmLogout)}
      />
    </Menu>
  );
}

const styles = StyleSheet.create({
  brand: {
    fontWeight: "600",
  },
  bellBadge: {
    position: "absolute",
    top: 6,
    right: 6,
  },
  profileButton: {
    borderRadius: 20,
    marginHorizontal: 8,
  },
  avatar: {
    backgroundColor: theme.colors.primaryContainer,
  },
  profileInfo: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    maxWidth: 260,
  },
  muted: {
    color: theme.colors.onSurfaceVariant,
  },
});
