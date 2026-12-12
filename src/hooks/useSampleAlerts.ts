import { useEffect } from "react";
import { AppState } from "react-native";

import { useAuth } from "@/context/AuthContext";
import { useSettings } from "@/hooks/useSettings";
import { checkForNewSamples } from "@/services/sampleAlerts";
import { registerSampleAlertTask } from "@/services/sampleAlertTask";

/**
 * New-sample alerts while logged in: checks every few minutes (Settings ›
 * Notifications › Check every) while the app is open, and keeps the background
 * task registered for when it isn't. Mount once, in the logged-in layout.
 */
export function useSampleAlerts() {
  const { user } = useAuth();
  const { sampleCheckMinutes } = useSettings();
  const userName = user?.userName ?? null;

  // While the app is open.
  useEffect(() => {
    if (!userName) return;
    const check = () =>
      checkForNewSamples(userName).catch((e) => console.warn("Sample check failed", e));

    let timer: ReturnType<typeof setInterval> | null = null;
    const start = () => {
      if (timer) return;
      check();
      timer = setInterval(check, sampleCheckMinutes * 60_000);
    };
    const stop = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };

    if (AppState.currentState === "active") start();
    // In the background the OS task takes over; on return, check at once.
    const subscription = AppState.addEventListener("change", (state) =>
      state === "active" ? start() : stop()
    );
    return () => {
      stop();
      subscription.remove();
    };
  }, [userName, sampleCheckMinutes]);

  // While the app is in the background or closed: the same interval as above,
  // as far as the OS allows (see sampleAlertTask).
  useEffect(() => {
    if (!userName) return;
    registerSampleAlertTask(sampleCheckMinutes).catch((e) =>
      console.warn("Failed to update the background sample check", e)
    );
  }, [userName, sampleCheckMinutes]);
}
