import { useEffect, useSyncExternalStore } from "react";
import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";

/**
 * Samples the user opened recently (the detail screen), newest first. Saved
 * per user on the device so each login sees its own list.
 */

export type RecentSample = {
  sampleId: string;
  /** Material name, e.g. "Hot Metal". */
  name: string;
  /** Home tile, e.g. "Blast Furnace". */
  department: string;
  /** Tab inside the department, e.g. "BF 2"; absent for tiles without tabs. */
  item?: string;
};

const MAX_RECENT = 8;

// SecureStore has no web implementation; on web the list lives in memory only.
const isSupported = Platform.OS !== "web";

// SecureStore keys allow only letters, digits, ".", "-" and "_".
const safeUser = (userName: string) => userName.replace(/[^A-Za-z0-9._-]/g, "_");
const keyFor = (userName: string) => `esllims.recentSamples.${safeUser(userName)}`;
/** The earlier list of recently viewed tiles; deleted once it is no longer used. */
const legacyKeyFor = (userName: string) => `esllims.recentTiles.${safeUser(userName)}`;

const EMPTY: RecentSample[] = [];

let currentUser: string | null = null;
let recent: RecentSample[] = EMPTY;
const listeners = new Set<() => void>();

const setRecent = (next: RecentSample[]) => {
  recent = next;
  listeners.forEach((listener) => listener());
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const getSnapshot = () => recent;

const isRecentSample = (v: unknown): v is RecentSample => {
  const r = v as RecentSample;
  return (
    !!r &&
    typeof r.sampleId === "string" &&
    typeof r.name === "string" &&
    typeof r.department === "string" &&
    (r.item === undefined || typeof r.item === "string")
  );
};

/** Load the saved list for this user (replaces any other user's list). */
const loadRecentSamples = async (userName: string) => {
  if (currentUser === userName) return;
  currentUser = userName;
  setRecent(EMPTY);
  if (!isSupported) return;
  try {
    const json = await SecureStore.getItemAsync(keyFor(userName));
    const saved = json ? JSON.parse(json) : [];
    if (currentUser === userName && Array.isArray(saved)) {
      setRecent(saved.filter(isRecentSample).slice(0, MAX_RECENT));
    }
    SecureStore.deleteItemAsync(legacyKeyFor(userName)).catch(() => {});
  } catch (e) {
    console.warn("Failed to read recently viewed samples", e);
  }
};

/** Move a sample to the front of the current user's list. */
export const addRecentSample = async (sample: RecentSample) => {
  const userName = currentUser;
  if (!userName) return;
  const next = [sample, ...recent.filter((r) => r.sampleId !== sample.sampleId)].slice(
    0,
    MAX_RECENT
  );
  setRecent(next);
  if (isSupported) {
    try {
      await SecureStore.setItemAsync(keyFor(userName), JSON.stringify(next));
    } catch (e) {
      console.warn("Failed to save recently viewed samples", e);
    }
  }
};

/** Empty the current user's list. */
export const clearRecentSamples = async () => {
  const userName = currentUser;
  setRecent(EMPTY);
  if (userName && isSupported) {
    try {
      await SecureStore.deleteItemAsync(keyFor(userName));
    } catch (e) {
      console.warn("Failed to clear recently viewed samples", e);
    }
  }
};

/** Whether the current user has any recently viewed samples. */
export const useHasRecentSamples = () => useSyncExternalStore(subscribe, getSnapshot).length > 0;

/** The user's recently viewed samples, newest first. */
export const useRecentSamples = (userName: string | undefined) => {
  useEffect(() => {
    if (userName) loadRecentSamples(userName);
  }, [userName]);
  return useSyncExternalStore(subscribe, getSnapshot);
};
