import { Platform } from "react-native";
import notifee, {
  AndroidGroupAlertBehavior,
  AndroidImportance,
  AndroidStyle,
  type Notification,
} from "@notifee/react-native";
import type { RemoteMessage } from "@react-native-firebase/messaging";

import {
  addNotification,
  setNotificationRead,
  type AppNotification,
} from "@/services/notificationStore";
import { ensureSettingsLoaded, type AppSettings } from "@/services/settingsStore";

/**
 * Logic shared by the in-app handlers (NotificationService) and the background
 * handlers (backgroundNotifications), which run before React has loaded.
 */

/**
 * Android channel for push notifications. Send this as `channelId` from the
 * backend; it's also FCM's default channel (firebase.json), so pushes without
 * a channelId use it too. High importance, so they pop up with sound.
 */
export const NOTIFICATION_CHANNEL_ID = "esllims_alerts";

/**
 * Channels from earlier versions. Android never lets an app change a
 * channel's sound or importance once created, and these were created without
 * an explicit sound, so they're deleted and replaced.
 */
const OLD_CHANNEL_IDS = [
  "esllims_default",
  "esllims_sound_vibrate",
  "esllims_sound_novibrate",
  "esllims_silent_vibrate",
  "esllims_silent_novibrate",
];

/** Key in a Notifee notification's data that links it to the saved notification. */
const STORED_ID_KEY = "notificationId";

let oldChannelsDeleted = false;
const deleteOldChannels = async () => {
  if (oldChannelsDeleted || Platform.OS !== "android") return;
  oldChannelsDeleted = true;
  await Promise.all(OLD_CHANNEL_IDS.map((id) => notifee.deleteChannel(id).catch(() => {})));
};

export const ensureNotificationChannel = async () => {
  await deleteOldChannels();
  await notifee.createChannel({
    id: NOTIFICATION_CHANNEL_ID,
    name: "ESL LIMS Notifications",
    importance: AndroidImportance.HIGH,
    sound: "default",
    vibration: true,
  });
};

/**
 * Android fixes a channel's sound and vibration once it's created, so each
 * combination of the Sound and Vibrate settings gets its own channel.
 * All are high importance, which is what makes Android show the banner.
 */
const ensureSettingsChannel = async ({ sound, vibrate }: AppSettings) => {
  await deleteOldChannels();
  const id = `esllims_v2_${sound ? "sound" : "silent"}_${vibrate ? "vibrate" : "novibrate"}`;
  await notifee.createChannel({
    id,
    name: `ESL LIMS alerts (${sound ? "sound" : "silent"}, ${vibrate ? "vibrate" : "no vibration"})`,
    importance: AndroidImportance.HIGH,
    ...(sound ? { sound: "default" } : {}),
    vibration: vibrate,
  });
  return id;
};

const toStringRecord = (data: Record<string, unknown> | undefined) => {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(data ?? {})) {
    result[key] = typeof value === "string" ? value : JSON.stringify(value);
  }
  return result;
};

// Short, stable ID (djb2 hash) so the same message gets the same ID whichever
// handler sees it first, and so the SecureStore index stays small.
const hashId = (input: string) => {
  let hash = 5381;
  for (let i = 0; i < input.length; i++) hash = ((hash << 5) + hash + input.charCodeAt(i)) | 0;
  return (hash >>> 0).toString(36);
};

export const fromRemoteMessage = (message: RemoteMessage): AppNotification => {
  const data = toStringRecord(message.data);
  const title = message.notification?.title ?? data.title ?? "";
  const body = message.notification?.body ?? data.body ?? "";
  const sentTime = message.sentTime ?? Date.now();
  return {
    id: hashId(message.messageId ?? `${title}|${body}|${sentTime}`),
    title: title || "ESL LIMS",
    body,
    data,
    receivedAt: sentTime,
    read: false,
  };
};

/**
 * Save the message and show it with Notifee (FCM doesn't show data-only
 * messages), following the Notification, Sound and Vibrate settings. With
 * notifications off it's only saved to the list. A notification that's
 * already saved isn't shown again.
 */
export type DisplayGroup = {
  /** Notifications with the same id are stacked together. */
  id: string;
  /**
   * Don't alert (sound/vibration) for this one — used for all but the first of
   * a batch, so a batch alerts once instead of once per notification.
   */
  quiet: boolean;
};

export const saveAndDisplay = async (notification: AppNotification, group?: DisplayGroup) => {
  const isNew = await addNotification(notification);
  if (!isNew) return;

  // May run in the background handler before the app has loaded settings.
  const settings = await ensureSettingsLoaded();
  if (!settings.notifications) return;

  const channelId = await ensureSettingsChannel(settings);
  const sound = settings.sound && !group?.quiet;
  await notifee.displayNotification({
    id: notification.id,
    title: notification.title,
    body: notification.body,
    data: { ...notification.data, [STORED_ID_KEY]: notification.id },
    android: {
      channelId,
      // Heads-up banner and sound on Android 7 and older; newer versions take
      // both from the channel.
      importance: AndroidImportance.HIGH,
      ...(sound ? { sound: "default" } : {}),
      pressAction: { id: "default", launchActivity: "default" },
      style: { type: AndroidStyle.BIGTEXT, text: notification.body },
      // In a group, only the group summary alerts (see displayGroupSummary).
      ...(group
        ? { groupId: group.id, groupAlertBehavior: AndroidGroupAlertBehavior.SUMMARY }
        : {}),
    },
    ios: {
      ...(sound ? { sound: "default" } : {}),
      // iOS stacks notifications with the same thread id.
      ...(group ? { threadId: group.id } : {}),
      foregroundPresentationOptions: {
        banner: true,
        list: true,
        badge: true,
        sound,
      },
    },
  });
};

/**
 * The header of a group of notifications on Android: collapsed it lists the
 * lines; tapping the arrow expands every notification in the group. Not saved
 * to the list (the notifications in it are). iOS stacks threads by itself,
 * so nothing is shown there.
 */
export const displayGroupSummary = async (
  groupId: string,
  title: string,
  lines: string[]
) => {
  if (Platform.OS !== "android") return;
  const settings = await ensureSettingsLoaded();
  if (!settings.notifications) return;
  const channelId = await ensureSettingsChannel(settings);
  await notifee.displayNotification({
    id: `${groupId}_summary`,
    title,
    body: lines.join(", "),
    android: {
      channelId,
      importance: AndroidImportance.HIGH,
      ...(settings.sound ? { sound: "default" } : {}),
      groupId,
      groupSummary: true,
      groupAlertBehavior: AndroidGroupAlertBehavior.SUMMARY,
      pressAction: { id: "default", launchActivity: "default" },
      style: { type: AndroidStyle.INBOX, lines, title, summary: "ESL LIMS" },
    },
  });
};

// ─── Opening a notification ──────────────────────────────────────────────────

export type OpenedNotification = { id: string; data: Record<string, string> };

let openListener: ((opened: OpenedNotification) => void) | null = null;
let pendingOpen: OpenedNotification | null = null;
let lastOpenedId: string | null = null;

/**
 * Called when the user taps a notification. Marks it read, then hands it to
 * the app's navigation, or holds it until the app is ready (after login).
 */
export const notifyOpened = (opened: OpenedNotification) => {
  // The same tap can be reported by more than one API (e.g. Notifee's
  // background event and getInitialNotification), so handle it once.
  if (opened.id === lastOpenedId) return;
  lastOpenedId = opened.id;

  setNotificationRead(opened.id, true).catch((e) =>
    console.warn("Failed to mark notification read", e)
  );
  if (openListener) openListener(opened);
  else pendingOpen = opened;
};

export const setNotificationOpenListener = (listener: (opened: OpenedNotification) => void) => {
  openListener = listener;
  if (pendingOpen) {
    const opened = pendingOpen;
    pendingOpen = null;
    listener(opened);
  }
  return () => {
    if (openListener === listener) openListener = null;
  };
};

/** Tap on a notification displayed by Android/iOS from an FCM notification payload. */
export const openRemoteMessage = async (message: RemoteMessage) => {
  const notification = fromRemoteMessage(message);
  // It may not be saved yet, e.g. on iOS where the background handler doesn't
  // run for notification messages.
  await addNotification(notification);
  notifyOpened({ id: notification.id, data: notification.data });
};

/** Tap on a notification displayed by Notifee. */
export const openNotifeeNotification = (notification: Notification | undefined) => {
  if (!notification) return;
  const data = toStringRecord(notification.data);
  const id = data[STORED_ID_KEY] ?? notification.id;
  if (!id) return;
  delete data[STORED_ID_KEY];
  notifyOpened({ id, data });
};
