import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

import { useAuth } from "@/context/AuthContext";
import { fetchLims } from "@/services/ApiServices";
import { useSettings } from "@/hooks/useSettings";
import { loadOffline, scheduleSaveOffline } from "@/services/offlineStore";
import {
  PREFETCH_DAYS,
  daysBetween,
  exportDays,
  fetchDays,
  importDays,
  invalidateDays,
  pruneCache,
  readDays,
  recentDays,
  setCacheOwner,
} from "@/services/sampleResultsCache";
import { ensureSettingsLoaded } from "@/services/settingsStore";
import { toDateParam } from "@/utils/dateParam";
import type { SampleResponse, SubSbuDataTypes } from "@/types/SampleDataTypes";

/** A date range as yyyy-MM-dd strings, as the LIMS API expects. */
export interface DateRange {
  fdt: string;
  tdt: string;
}

interface SampleContextType {
  samples: SubSbuDataTypes[];
  loading: boolean;
  error: string | null;
  /** Fetch the samples again. */
  refresh: () => void;
  /** Fetch today's and yesterday's results again, keeping what's shown meanwhile. */
  refreshResults: () => void;

  /** Range used by fetchSampleAllData. Today by default. */
  sampleRange: DateRange;
  /** Change the range. Days already loaded come from the cache; only missing days are fetched. */
  setSampleRange: (range: DateRange) => void;
  /** Go back to today. */
  resetSampleRange: () => void;
  /** fetchSampleAllData result for sampleRange. */
  allSamples: SampleResponse[];
  allSamplesLoading: boolean;
  allSamplesError: string | null;

  /**
   * fetchSampleAllData results for the last 7 days, whatever the selected
   * range. Fills in day by day (newest first) while loading.
   */
  recentSamples: SampleResponse[];
  /** Some of the last 7 days haven't loaded yet. */
  recentSamplesLoading: boolean;
}

const SampleContext = createContext<SampleContextType | undefined>(undefined);

const SUBSBU_METHOD = "uspExternalExposeGETSMP";

// Re-exported so screens can build a DateRange from a Date.
export { toDateParam };

/** First and last day of the current month. */
const currentMonthRange = () => {
  const now = new Date();
  return {
    fdt: toDateParam(new Date(now.getFullYear(), now.getMonth(), 1)),
    tdt: toDateParam(new Date(now.getFullYear(), now.getMonth() + 1, 0)),
  };
};

const currentDayRange = (): DateRange => {
  const today = toDateParam(new Date());
  return { fdt: today, tdt: today };
};

async function fetchSubSubAllData(): Promise<SubSbuDataTypes[]> {
  const data = await fetchLims<SubSbuDataTypes[]>(SUBSBU_METHOD, currentMonthRange());
  console.log("fetchSubSubAllData response:", JSON.stringify(data, null, 2));
  return Array.isArray(data) ? uniqueBySampleId(data) : [];
}

/** Keeps the first entry for each SampleId, in the original order. */
const uniqueBySampleId = (list: SubSbuDataTypes[]) => {
  const byId = new Map<string, SubSbuDataTypes>();
  for (const item of list) {
    if (item?.SampleId != null && !byId.has(item.SampleId)) byId.set(item.SampleId, item);
  }
  return [...byId.values()];
};

type Result = {
  /** Which request this result belongs to (user + refresh count). */
  key: string;
  samples: SubSbuDataTypes[];
  error: string | null;
};

const EMPTY_RESULTS: SampleResponse[] = [];

/**
 * Results for some days from the per-day cache, downloading the days that are
 * missing or out of date. The view is re-read whenever `cacheVersion` changes.
 */
function useCachedDays(
  userName: string | null,
  days: string[],
  cacheVersion: number,
  reloadCount: number,
  bumpCache: () => void,
  { partial, concurrency }: { partial: boolean; concurrency: number }
) {
  const [error, setError] = useState<{ key: string; error: string } | null>(null);

  const view = useMemo(() => {
    setCacheOwner(userName);
    return userName ? readDays(days, { partial }) : { results: null, toFetch: [], missing: 0 };
    // cacheVersion: re-read after the cache changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userName, days, partial, cacheVersion]);

  // Newest day first, so today shows up before older days.
  const toFetchKey = [...view.toFetch].reverse().join(",");
  // Includes the refresh count so pull-to-refresh retries after a failed load.
  const fetchKey = userName && toFetchKey ? `${userName}:${reloadCount}:${toFetchKey}` : null;

  useEffect(() => {
    if (!fetchKey || !toFetchKey) return;
    let cancelled = false;
    const toFetch = toFetchKey.split(",");
    fetchDays(toFetch, {
      concurrency,
      // When the days to fetch change, this run stops and a new one takes over.
      shouldStop: () => cancelled,
      // Partial views update as each day arrives; full views once all are in.
      onDay: partial ? () => !cancelled && bumpCache() : undefined,
    })
      .catch((e) => {
        console.warn("fetchSampleAllData failed", e);
        if (!cancelled) {
          setError({ key: fetchKey, error: typeof e === "string" ? e : "Couldn't load samples." });
        }
      })
      .finally(() => {
        if (!cancelled) {
          pruneCache(toFetch);
          bumpCache();
        }
      });
    return () => {
      cancelled = true;
    };
  }, [fetchKey, toFetchKey, concurrency, partial, bumpCache]);

  return { view, error: fetchKey && error?.key === fetchKey ? error.error : null };
}

export const SampleProvider = ({ children }: { children: React.ReactNode }) => {
  const { user } = useAuth();
  const [reloadCount, setReloadCount] = useState(0);
  const [result, setResult] = useState<Result | null>(null);

  // The API needs the login token, so only fetch while logged in.
  const requestKey = user ? `${user.userName}:${reloadCount}` : null;

  useEffect(() => {
    if (!requestKey) return;
    let cancelled = false;

    fetchSubSubAllData()
      .then((samples) => {
        if (!cancelled) setResult({ key: requestKey, samples, error: null });
      })
      .catch((e) => {
        console.warn("fetchSubSubAllData failed", e);
        if (!cancelled) {
          setResult({
            key: requestKey,
            samples: [],
            error: typeof e === "string" ? e : "Couldn't load samples.",
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [requestKey]);

  // ─── fetchSampleAllData, cached per day (see sampleResultsCache) ──────────
  // Samples for the chosen range (today unless a screen changes it).
  const [sampleRange, setSampleRange] = useState<DateRange>(currentDayRange);
  const { fdt, tdt } = sampleRange;
  const userName = user?.userName ?? null;
  const days = useMemo(() => daysBetween(fdt, tdt), [fdt, tdt]);
  // Bumped whenever the cache gains data, so the view below is read again.
  const [cacheVersion, setCacheVersion] = useState(0);
  const bumpCache = useCallback(() => setCacheVersion((v) => v + 1), []);

  // The selected range: shown once every day in it is loaded.
  const range = useCachedDays(userName, days, cacheVersion, reloadCount, bumpCache, {
    partial: false,
    concurrency: 3,
  });

  // The last 7 days: shown as days arrive (newest first), one download at a
  // time in the background. This also fills the cache, so switching between
  // Today / 3 days / 7 days is instant.
  const last7Days = useMemo(() => recentDays(PREFETCH_DAYS), []);
  const recent = useCachedDays(userName, last7Days, cacheVersion, reloadCount, bumpCache, {
    partial: true,
    concurrency: 1,
  });

  const refresh = useCallback(() => {
    setReloadCount((n) => n + 1);
    // New results arrive for today (and late ones for yesterday).
    invalidateDays(recentDays(2));
    setCacheVersion((v) => v + 1);
  }, []);
  // Lighter than refresh: only today's (and yesterday's) results are fetched
  // again, behind the data already shown — no spinner.
  const refreshResults = useCallback(() => {
    invalidateDays(recentDays(2));
    setCacheVersion((v) => v + 1);
  }, []);
  const resetSampleRange = useCallback(() => setSampleRange(currentDayRange()), []);

  // Results from a previous user or an older request are not shown.
  const current = requestKey && result?.key === requestKey ? result : null;

  // ─── Saved on the device (Settings › Data & storage) ─────────────────────
  // On start-up, show the last saved data at once; fresh data replaces it as
  // it loads. Saved days count as out of date, so they're downloaded again.
  const { saveOffline } = useSettings();
  const [offline, setOffline] = useState<{ user: string; samples: SubSbuDataTypes[] } | null>(
    null
  );

  useEffect(() => {
    if (!userName) return;
    let cancelled = false;
    (async () => {
      // The saved setting, not the default, decides whether to read the file.
      const settings = await ensureSettingsLoaded();
      if (cancelled || !settings.saveOffline) return;
      const snapshot = await loadOffline(userName);
      if (cancelled || !snapshot) return;
      setCacheOwner(userName);
      if (importDays(userName, snapshot.days)) bumpCache();
      setOffline({ user: userName, samples: snapshot.samples });
    })().catch((e) => console.warn("Failed to load saved data", e));
    return () => {
      cancelled = true;
    };
  }, [userName, bumpCache]);

  const offlineSamples = offline && offline.user === userName ? offline.samples : null;
  const liveSamples = current && current.error === null ? current.samples : null;

  // Save after new data arrives (debounced, see offlineStore).
  useEffect(() => {
    if (!userName || !saveOffline) return;
    const samplesToSave = liveSamples ?? offlineSamples;
    scheduleSaveOffline(userName, () => {
      const savedDays = exportDays(recentDays(PREFETCH_DAYS));
      if (!samplesToSave?.length && Object.keys(savedDays).length === 0) return null;
      return { savedAt: Date.now(), samples: samplesToSave ?? [], days: savedDays };
    });
  }, [userName, saveOffline, liveSamples, offlineSamples, cacheVersion]);

  return (
    <SampleContext.Provider
      value={{
        samples: liveSamples ?? offlineSamples ?? current?.samples ?? [],
        loading: requestKey !== null && current === null && offlineSamples === null,
        // With saved data on screen, a failed refresh isn't shown as an error.
        error: offlineSamples && !liveSamples ? null : (current?.error ?? null),
        refresh,
        refreshResults,
        sampleRange,
        setSampleRange,
        resetSampleRange,
        allSamples: range.view.results ?? EMPTY_RESULTS,
        // Only while a day is missing; out-of-date days refresh behind the shown data.
        allSamplesLoading: userName !== null && range.view.results === null && range.error === null,
        allSamplesError: range.view.results === null ? range.error : null,
        recentSamples: recent.view.results ?? EMPTY_RESULTS,
        recentSamplesLoading: userName !== null && recent.view.missing > 0 && recent.error === null,
      }}
    >
      {children}
    </SampleContext.Provider>
  );
};

export const useSampleContext = () => {
  const context = useContext(SampleContext);
  if (!context) {
    throw new Error("useSampleContext must be used within a SampleProvider");
  }
  return context;
};
