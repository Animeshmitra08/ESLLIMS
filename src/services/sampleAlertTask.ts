import { Platform } from "react-native";
import * as BackgroundTask from "expo-background-task";
import * as TaskManager from "expo-task-manager";

import { setAuthToken } from "@/services/ApiServices";
import { isTokenExpired } from "@/services/auth";
import { checkForNewSamples } from "@/services/sampleAlerts";
import { loadSession } from "@/services/session";

/**
 * Checks for new samples while the app is in the background or closed.
 *
 * The OS decides when this runs: never more often than every 15 minutes, and
 * often less (iOS especially, which favours times the phone is charging).
 * Shorter intervals only apply while the app is open (see useSampleAlerts).
 *
 * defineTask must run when the app starts, so this file is imported from index.ts.
 */

export const SAMPLE_ALERT_TASK = "esllims-sample-alerts";
/** The shortest interval the OS allows for background tasks. */
export const MIN_BACKGROUND_MINUTES = 15;

const isSupported = Platform.OS !== "web";

if (isSupported) {
  TaskManager.defineTask(SAMPLE_ALERT_TASK, async () => {
    try {
      // The app may not be running, so the token comes from the saved session.
      const session = await loadSession();
      if (!session || isTokenExpired(session.tokenExpiry)) {
        return BackgroundTask.BackgroundTaskResult.Success;
      }
      setAuthToken(session.token);
      await checkForNewSamples(session.user.userName);
      return BackgroundTask.BackgroundTaskResult.Success;
    } catch (e) {
      console.warn("Background sample check failed", e);
      return BackgroundTask.BackgroundTaskResult.Failed;
    }
  });
}

/** Run the background check about every `minutes` (at least 15). */
export const registerSampleAlertTask = async (minutes: number) => {
  if (!isSupported) return;
  const status = await BackgroundTask.getStatusAsync();
  if (status !== BackgroundTask.BackgroundTaskStatus.Available) return;
  // Registering again replaces the interval.
  await BackgroundTask.registerTaskAsync(SAMPLE_ALERT_TASK, {
    minimumInterval: Math.max(MIN_BACKGROUND_MINUTES, minutes),
  });
};

export const unregisterSampleAlertTask = async () => {
  if (!isSupported) return;
  if (await TaskManager.isTaskRegisteredAsync(SAMPLE_ALERT_TASK)) {
    await BackgroundTask.unregisterTaskAsync(SAMPLE_ALERT_TASK);
  }
};
