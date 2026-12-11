import { useEffect, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { router } from "expo-router";

import {
  setNotificationOpenListener,
  type OpenedNotification,
} from "@/services/notificationHandlers";
import {
  getNotificationsSnapshot,
  loadNotifications,
  subscribeNotifications,
} from "@/services/notificationStore";

/** Saved notifications (newest first) and the unread count; updates live. */
export function useNotifications() {
  const notifications = useSyncExternalStore(
    subscribeNotifications,
    getNotificationsSnapshot,
    getNotificationsSnapshot
  );
  const unreadCount = notifications.filter((n) => !n.read).length;
  return { notifications, unreadCount };
}

// A tapped notification opens the notifications list.
const openNotificationTarget = (_notification: OpenedNotification) => {
  router.push("/notifications");
};

/**
 * Keeps the saved list in sync and opens tapped notifications. Mount once,
 * in a layout that only renders while the user is logged in.
 */
export function useNotificationSync() {
  // Reload on start and whenever the app returns to the foreground, to pick
  // up notifications the background handler saved in the meantime.
  useEffect(() => {
    const reload = () =>
      loadNotifications().catch((e) => console.warn("Failed to load notifications", e));
    reload();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") reload();
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => setNotificationOpenListener(openNotificationTarget), []);
}
