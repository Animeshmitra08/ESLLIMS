import { useState } from "react";
import { Alert, FlatList, Platform, RefreshControl, StyleSheet, View } from "react-native";
import { Button, Divider, IconButton, List, SegmentedButtons, Text } from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";

import EmptyState from "@/components/EmptyState";
import { layout, theme } from "@/constants/theme";
import { useSampleContext } from "@/context/SampleContext";
import { openNotificationData, useNotifications } from "@/hooks/useNotifications";
import {
  clearNotifications,
  deleteNotification,
  loadNotifications,
  markAllNotificationsRead,
  setNotificationRead,
  type AppNotification,
} from "@/services/notificationStore";

type Filter = "all" | "unread";

const formatTime = (timestamp: number) => {
  const minutes = Math.floor((Date.now() - timestamp) / 60000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(timestamp).toLocaleDateString();
};

const confirm = (title: string, message: string, action: string, onConfirm: () => void) => {
  // Alert.alert has no web implementation.
  if (Platform.OS === "web") {
    if (window.confirm(message)) onConfirm();
    return;
  }
  Alert.alert(title, message, [
    { text: "Cancel", style: "cancel" },
    { text: action, style: "destructive", onPress: onConfirm },
  ]);
};

const logError = (e: unknown) => console.warn("Notification update failed", e);

export default function NotificationsScreen() {
  const { notifications, unreadCount } = useNotifications();
  const { setSampleRange } = useSampleContext();
  const [filter, setFilter] = useState<Filter>("all");
  const [refreshing, setRefreshing] = useState(false);

  const visible = filter === "unread" ? notifications.filter((n) => !n.read) : notifications;

  const refresh = async () => {
    setRefreshing(true);
    await loadNotifications().catch(logError);
    setRefreshing(false);
  };

  const open = (item: AppNotification) => {
    setNotificationRead(item.id, true).catch(logError);
    // Notifications about a sample open Sample Details.
    openNotificationData(item.data, setSampleRange, item.receivedAt);
  };

  const confirmDelete = (item: AppNotification) => {
    confirm("Delete notification", `Delete "${item.title}"?`, "Delete", () =>
      deleteNotification(item.id).catch(logError)
    );
  };

  return (
    <SafeAreaView style={styles.root} edges={["bottom", "left", "right"]}>
      <FlatList
        data={visible}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        ItemSeparatorComponent={Divider}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            tintColor={theme.colors.primary}
            colors={[theme.colors.primary]}
          />
        }
        ListHeaderComponent={
          <View style={styles.headerBlock}>
            <SegmentedButtons
              value={filter}
              onValueChange={(value) => setFilter(value as Filter)}
              buttons={[
                { value: "all", label: "All", showSelectedCheck: true },
                {
                  value: "unread",
                  label: unreadCount ? `Unread (${unreadCount})` : "Unread",
                  showSelectedCheck: true,
                },
              ]}
            />
            {notifications.length > 0 && (
              <View style={styles.actions}>
                {unreadCount > 0 && (
                  <Button compact onPress={() => markAllNotificationsRead().catch(logError)}>
                    Mark all read
                  </Button>
                )}
                <Button
                  compact
                  textColor={theme.colors.error}
                  onPress={() =>
                    confirm("Clear all", "Delete all notifications?", "Clear all", () =>
                      clearNotifications().catch(logError)
                    )
                  }
                >
                  Clear all
                </Button>
              </View>
            )}
          </View>
        }
        ListEmptyComponent={
          <EmptyState
            title={filter === "unread" ? "No unread notifications" : "No notifications yet"}
            message="New notifications will appear here."
            icon="bell-off-outline"
          />
        }
        renderItem={({ item }) => (
          <List.Item
            title={item.title}
            titleNumberOfLines={2}
            titleStyle={!item.read && styles.titleUnread}
            description={() => (
              <View>
                {!!item.body && (
                  <Text
                    variant="bodyMedium"
                    // Sample alerts list their out-of-spec values, one per line.
                    numberOfLines={item.data?.type?.startsWith("sample") ? 8 : 3}
                    style={styles.muted}
                  >
                    {item.body}
                  </Text>
                )}
                <Text variant="bodySmall" style={styles.time}>
                  {formatTime(item.receivedAt)}
                </Text>
              </View>
            )}
            onPress={() => open(item)}
            onLongPress={() => confirmDelete(item)}
            accessibilityHint="Long press to delete"
            left={() => (
              <View style={styles.dotColumn}>{!item.read && <View style={styles.dot} />}</View>
            )}
            right={() => (
              <IconButton
                icon={item.read ? "email-mark-as-unread" : "email-open-outline"}
                size={20}
                iconColor={item.read ? theme.colors.onSurfaceVariant : theme.colors.primary}
                onPress={() => setNotificationRead(item.id, !item.read).catch(logError)}
                accessibilityLabel={item.read ? "Mark as unread" : "Mark as read"}
                style={styles.toggle}
              />
            )}
            style={styles.item}
          />
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  list: {
    flexGrow: 1,
    paddingBottom: 8,
    width: "100%",
    maxWidth: layout.maxWidth,
    alignSelf: "center",
  },
  headerBlock: {
    paddingHorizontal: layout.gutter,
    paddingTop: 12,
    paddingBottom: 4,
  },
  actions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    marginTop: 4,
  },
  item: {
    paddingLeft: 0,
  },
  dotColumn: {
    width: 24,
    alignItems: "center",
    paddingTop: 8,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: theme.colors.primary,
  },
  titleUnread: {
    fontWeight: "700",
  },
  muted: {
    color: theme.colors.onSurfaceVariant,
    marginTop: 2,
  },
  time: {
    color: theme.colors.outline,
    marginTop: 6,
  },
  toggle: {
    margin: 0,
    alignSelf: "center",
  },
});
