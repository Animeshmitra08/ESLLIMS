import { useEffect, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { router } from "expo-router";

import { useSampleContext, type DateRange } from "@/context/SampleContext";
import {
  setNotificationOpenListener,
  type OpenedNotification,
} from "@/services/notificationHandlers";
import {
  getNotificationsSnapshot,
  loadNotifications,
  subscribeNotifications,
} from "@/services/notificationStore";
import { presetForTime, presetRange } from "@/utils/sampleResults";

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

/**
 * The sample a notification is about: new-sample alerts store `sampleId`;
 * pushes from the backend may use the API's `SampleId` / `Sample_Id`.
 */
const sampleIdOf = (data: Record<string, string> | undefined) =>
  (data?.sampleId || data?.SampleId || data?.Sample_Id || "").trim();

/**
 * Where a notification leads: one about a sample opens Sample Details, on the
 * smallest date range that includes its result (like opening it from Home).
 * Returns false when there's no sample to open.
 */
export const openNotificationData = (
  data: Record<string, string> | undefined,
  setSampleRange: (range: DateRange) => void,
  /** Fallback for the result's time, e.g. when the notification arrived. */
  receivedAt?: number
) => {
  const sampleId = sampleIdOf(data);
  if (!sampleId) return false;

  const resultAt = Number(data?.resultAt);
  const time = Number.isFinite(resultAt) && resultAt > 0 ? resultAt : (receivedAt ?? Date.now());
  setSampleRange(presetRange(presetForTime(time).days));

  router.push({
    pathname: "/sample/[sampleId]",
    params: {
      sampleId,
      ...(data?.name ? { name: data.name } : {}),
      ...(data?.department ? { department: data.department } : {}),
      ...(data?.item ? { item: data.item } : {}),
    },
  });
  return true;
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

  // A tapped banner opens its sample, or the notifications list.
  const { setSampleRange } = useSampleContext();
  useEffect(
    () =>
      setNotificationOpenListener((opened: OpenedNotification) => {
        if (!openNotificationData(opened.data, setSampleRange)) router.push("/notifications");
      }),
    [setSampleRange]
  );
}
