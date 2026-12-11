import { Image, StyleSheet, View } from "react-native";
import {
  Drawer,
  DrawerContentScrollView,
  type DrawerContentComponentProps,
  type DrawerHeaderProps,
} from "expo-router/drawer";
import { router } from "expo-router";
import { Appbar, Badge, Button, Divider, Drawer as PaperDrawer, Text } from "react-native-paper";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { IconName } from "@/constants/icons";
import { theme } from "@/constants/theme";
import { useAuth } from "@/context/AuthContext";
import { useConfirmLogout } from "@/hooks/useConfirmLogout";
import { useNotifications, useNotificationSync } from "@/hooks/useNotifications";

type DrawerScreen = {
  /** Route file name in src/app/(drawer), without the extension. */
  name: string;
  title: string;
  /** Outlined icon, and the filled one shown while the screen is active. */
  icon: IconName;
  activeIcon: IconName;
  /** Show the unread notification count next to the label. */
  showUnreadCount?: boolean;
};

/**
 * Screens shown in the drawer — one entry per screen in src/Screens.
 *
 * To add a screen:
 *   1. Create it in src/Screens (e.g. src/Screens/ReportsScreen.tsx).
 *   2. Add a route file src/app/(drawer)/reports.tsx containing
 *      `export { default } from "@/Screens/ReportsScreen";`
 *   3. Add an entry here with name "reports".
 */
const DRAWER_SCREENS: DrawerScreen[] = [
  { name: "home", title: "Home", icon: "home-outline", activeIcon: "home" },
  {
    name: "notifications",
    title: "Notifications",
    icon: "bell-outline",
    activeIcon: "bell",
    showUnreadCount: true,
  },
  {
    name: "send-notification",
    title: "Send Notification",
    icon: "send-outline",
    activeIcon: "send",
  },
  { name: "settings", title: "Settings", icon: "cog-outline", activeIcon: "cog" },
];

export default function DrawerNavigation() {
  // This layout only renders while logged in.
  useNotificationSync();

  return (
    <Drawer
      drawerContent={(props) => <DrawerContent {...props} />}
      screenOptions={{
        header: (props) => <DrawerHeader {...props} />,
        sceneStyle: { backgroundColor: theme.colors.background },
        drawerStyle: { backgroundColor: theme.colors.surface },
      }}
    >
      {DRAWER_SCREENS.map((screen) => (
        <Drawer.Screen key={screen.name} name={screen.name} options={{ title: screen.title }} />
      ))}
    </Drawer>
  );
}

const formatCount = (count: number) => (count > 99 ? "99+" : String(count));

function DrawerHeader({ navigation, options, route }: DrawerHeaderProps) {
  const { unreadCount } = useNotifications();
  // The bell would just link to the screen you're on.
  const showBell = route.name !== "notifications";

  return (
    <Appbar.Header>
      <Appbar.Action icon="menu" onPress={navigation.openDrawer} accessibilityLabel="Open menu" />
      <Appbar.Content title={options.title ?? route.name} />
      {showBell && (
        <View>
          <Appbar.Action
            icon="bell-outline"
            onPress={() => router.push("/notifications")}
            accessibilityLabel={
              unreadCount ? `Notifications, ${unreadCount} unread` : "Notifications"
            }
          />
          <Badge visible={unreadCount > 0} size={16} style={styles.bellBadge}>
            {formatCount(unreadCount)}
          </Badge>
        </View>
      )}
    </Appbar.Header>
  );
}

function DrawerContent({ state, navigation }: DrawerContentComponentProps) {
  const { user } = useAuth();
  const { unreadCount } = useNotifications();
  const insets = useSafeAreaInsets();
  const confirmLogout = useConfirmLogout();
  const activeRoute = state.routes[state.index]?.name;

  return (
    <View style={styles.root}>
      <DrawerContentScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.profile}>
          <Image
            source={require("@/assets/images/esl_logo.png")}
            style={styles.logo}
            accessibilityLabel="ESL logo"
          />
          <Text variant="labelLarge" style={styles.brand}>
            ESL LIMS
          </Text>
          {user && (
            <>
              <Text variant="titleMedium" numberOfLines={1} style={styles.userName}>
                {user.userName}
              </Text>
              <Text variant="bodySmall" numberOfLines={2} style={styles.muted}>
                {user.role}
              </Text>
            </>
          )}
        </View>

        <Divider style={styles.divider} />

        {DRAWER_SCREENS.map((screen) => {
          const active = activeRoute === screen.name;
          return (
            <PaperDrawer.Item
              key={screen.name}
              label={screen.title}
              icon={active ? screen.activeIcon : screen.icon}
              active={active}
              onPress={() => navigation.navigate(screen.name)}
              right={
                screen.showUnreadCount && unreadCount > 0
                  ? () => <Badge>{formatCount(unreadCount)}</Badge>
                  : undefined
              }
            />
          );
        })}
      </DrawerContentScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
        <Button
          icon="logout"
          mode="text"
          textColor={theme.colors.error}
          onPress={confirmLogout}
          contentStyle={styles.logoutContent}
        >
          Log out
        </Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: theme.colors.surface,
  },
  scroll: {
    paddingHorizontal: 0,
  },
  profile: {
    paddingHorizontal: 28,
    paddingTop: 8,
    paddingBottom: 20,
  },
  logo: {
    width: 48,
    height: 48,
    borderRadius: 12,
    marginBottom: 16,
  },
  brand: {
    color: theme.colors.primary,
    letterSpacing: 1,
  },
  userName: {
    marginTop: 2,
  },
  muted: {
    color: theme.colors.onSurfaceVariant,
  },
  divider: {
    marginHorizontal: 28,
    marginBottom: 12,
  },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.colors.outlineVariant,
  },
  logoutContent: {
    justifyContent: "flex-start",
    paddingLeft: 4,
  },
  bellBadge: {
    position: "absolute",
    top: 6,
    right: 6,
  },
});
