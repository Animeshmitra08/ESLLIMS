import { Platform } from "react-native";
import { Directory, File, Paths } from "expo-file-system";

import type { SampleResponse, SubSbuDataTypes } from "@/types/SampleDataTypes";

/**
 * The last loaded data, saved on the device per user so the app can show it
 * instantly on the next start, while fresh data loads in the background.
 *
 * One JSON file per user under <documents>/esllims-offline/. Writes are
 * debounced because the 7-day results can be several MB.
 */

export type SavedDay = { results: SampleResponse[]; fetchedAt: number };

export type OfflineSnapshot = {
  savedAt: number;
  samples: SubSbuDataTypes[];
  /** yyyy-MM-dd → that day's results. */
  days: Record<string, SavedDay>;
};

const ROOT = "esllims-offline";
const SAVE_DELAY_MS = 3000;

// No file system on web; nothing is saved there.
const isSupported = Platform.OS !== "web";

const safeUser = (userName: string) => userName.replace(/[^A-Za-z0-9._-]/g, "_");
const rootDir = () => new Directory(Paths.document, ROOT);
const fileFor = (userName: string) => new File(rootDir(), `${safeUser(userName)}.json`);

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

/** Called after data is saved or cleared (e.g. to update the size shown in Settings). */
export const subscribeOffline = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const isSnapshot = (v: unknown): v is OfflineSnapshot => {
  const s = v as OfflineSnapshot;
  return (
    !!s &&
    typeof s.savedAt === "number" &&
    Array.isArray(s.samples) &&
    !!s.days &&
    typeof s.days === "object"
  );
};

/** The user's saved data, or null if there is none (or it can't be read). */
export const loadOffline = async (userName: string): Promise<OfflineSnapshot | null> => {
  if (!isSupported) return null;
  try {
    const file = fileFor(userName);
    if (!file.exists) return null;
    const saved: unknown = JSON.parse(await file.text());
    return isSnapshot(saved) ? saved : null;
  } catch (e) {
    console.warn("Failed to read saved data", e);
    return null;
  }
};

let pending: { userName: string; build: () => OfflineSnapshot | null } | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;

const writeNow = () => {
  timer = null;
  const job = pending;
  pending = null;
  if (!job || !isSupported) return;
  try {
    const snapshot = job.build();
    if (!snapshot) return;
    const dir = rootDir();
    if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
    const file = fileFor(job.userName);
    if (!file.exists) file.create();
    file.write(JSON.stringify(snapshot));
    notify();
  } catch (e) {
    console.warn("Failed to save data", e);
  }
};

/**
 * Save the user's data a few seconds from now. `build` runs at write time, so
 * repeated calls while data is still arriving write once, with the latest data.
 */
export const scheduleSaveOffline = (userName: string, build: () => OfflineSnapshot | null) => {
  if (!isSupported) return;
  pending = { userName, build };
  if (timer) clearTimeout(timer);
  timer = setTimeout(writeNow, SAVE_DELAY_MS);
};

/** Delete all saved data (every user). */
export const clearOffline = () => {
  if (timer) clearTimeout(timer);
  timer = null;
  pending = null;
  if (!isSupported) return;
  try {
    const dir = rootDir();
    if (dir.exists) dir.delete();
  } catch (e) {
    console.warn("Failed to clear saved data", e);
  }
  notify();
};

/** Bytes used by saved data on this device. */
export const offlineSize = (): number => {
  if (!isSupported) return 0;
  try {
    const dir = rootDir();
    return dir.exists ? (dir.size ?? 0) : 0;
  } catch {
    return 0;
  }
};

/** When the user's data was last saved, or null. */
export const offlineSavedAt = (userName: string): number | null => {
  if (!isSupported) return null;
  try {
    const file = fileFor(userName);
    return file.exists ? (file.lastModified ?? null) : null;
  } catch {
    return null;
  }
};
