import { fetchLims } from "@/services/ApiServices";
import type { SampleParameter, SampleResponse } from "@/types/SampleDataTypes";
import { toDateParam } from "@/utils/dateParam";

/**
 * In-memory cache of fetchSampleAllData results, one entry per day.
 *
 * Ranges overlap (today ⊂ 3 days ⊂ 7 days), so each day is downloaded once
 * and reused by every range that contains it. Today's entry is refreshed
 * after TODAY_TTL_MS since new results keep arriving; past days are kept
 * longer. Results are trimmed to the fields the app shows to save memory.
 * The cache belongs to one user and is cleared when the user changes.
 */

const SAMPLE_ALL_METHOD = "uspExternalExposeGETALL";

/** Days kept after they leave the selected range (the 7-day window). */
export const PREFETCH_DAYS = 7;
const TODAY_TTL_MS = 3 * 60 * 1000;
const PAST_TTL_MS = 30 * 60 * 1000;
/** Days downloaded at the same time. */
const CONCURRENCY = 3;
/** Longest range allowed, as a safety net. */
const MAX_DAYS = 92;

type Entry = { results: SampleResponse[]; fetchedAt: number };

let owner: string | null = null;
const cache = new Map<string, Entry>();
const inFlight = new Map<string, Promise<void>>();

// ─── Days ───────────────────────────────────────────────────────────────────

const parseDay = (value: string) => {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};

/** Every yyyy-MM-dd from fdt to tdt, inclusive. */
export const daysBetween = (fdt: string, tdt: string) => {
  const days: string[] = [];
  const end = parseDay(tdt);
  for (let day = parseDay(fdt); day <= end && days.length < MAX_DAYS; ) {
    days.push(toDateParam(day));
    day = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
  }
  return days;
};

/** The last `count` days, ending today. */
export const recentDays = (count: number) => {
  const now = new Date();
  return daysBetween(
    toDateParam(new Date(now.getFullYear(), now.getMonth(), now.getDate() - (count - 1))),
    toDateParam(now)
  );
};

const isFresh = (day: string, entry: Entry) => {
  const ttl = day === toDateParam(new Date()) ? TODAY_TTL_MS : PAST_TTL_MS;
  return Date.now() - entry.fetchedAt < ttl;
};

// ─── Trimming ───────────────────────────────────────────────────────────────

const NO_STRINGS: string[] = [];

/** Keeps only the fields the app shows; the rest are emptied to free memory. */
const slimParameter = (p: SampleParameter): SampleParameter => ({
  Param: p.Param,
  Tag: p.Tag,
  Uom: p.Uom,
  Min: p.Min,
  Max: p.Max,
  Seq: p.Seq,
  Precision: p.Precision,
  DataType: p.DataType,
  Value: p.Value,
  Sap: null,
  Source: "",
  Attributes: NO_STRINGS,
  ReportAttributes: NO_STRINGS,
  PublishedBy: "",
  PublishedOn: "",
});

const slimResult = (r: SampleResponse): SampleResponse => ({
  Id: r.Id,
  Sample_Id: r.Sample_Id,
  SampleCode: r.SampleCode,
  SampleCollectionDate: r.SampleCollectionDate,
  DateTime: r.DateTime,
  Status: r.Status,
  Data: Array.isArray(r.Data) ? r.Data.map(slimParameter) : [],
  HeaderData: [],
});

// ─── Reading ────────────────────────────────────────────────────────────────

/** Drops another user's cache. */
export const setCacheOwner = (userName: string | null) => {
  if (owner === userName) return;
  owner = userName;
  cache.clear();
  inFlight.clear();
};

export type RangeView = {
  /**
   * Results for the days. null while some day hasn't been loaded yet, unless
   * read with `partial`, which returns whatever days are loaded so far.
   */
  results: SampleResponse[] | null;
  /** Days to download: missing ones, and loaded ones that are out of date. */
  toFetch: string[];
  /** Days not loaded yet. */
  missing: number;
};

/** What the cache has for these days. Out-of-date days are still returned. */
export const readDays = (days: string[], { partial = false } = {}): RangeView => {
  const toFetch: string[] = [];
  let missing = 0;
  for (const day of days) {
    const entry = cache.get(day);
    if (!entry) missing += 1;
    if (!entry || !isFresh(day, entry)) toFetch.push(day);
  }
  if (missing > 0 && !partial) return { results: null, toFetch, missing };

  const seen = new Set<string>();
  const results: SampleResponse[] = [];
  for (const day of days) {
    for (const r of cache.get(day)?.results ?? []) {
      // A result near midnight can come back for two days; keep it once.
      const id = r.Id ?? `${r.Sample_Id}|${r.DateTime}`;
      if (seen.has(id)) continue;
      seen.add(id);
      results.push(r);
    }
  }
  return { results, toFetch, missing };
};

// ─── Fetching ───────────────────────────────────────────────────────────────

const fetchDay = (day: string) => {
  const running = inFlight.get(day);
  if (running) return running;

  const forOwner = owner;
  const task = (async () => {
    if (__DEV__) console.log("fetchSampleAllData day:", day);
    const data = await fetchLims<SampleResponse[]>(SAMPLE_ALL_METHOD, { fdt: day, tdt: day });
    // Ignore the answer if the user changed while it was loading.
    if (owner !== forOwner) return;
    cache.set(day, {
      results: Array.isArray(data) ? data.map(slimResult) : [],
      fetchedAt: Date.now(),
    });
  })().finally(() => {
    if (inFlight.get(day) === task) inFlight.delete(day);
  });
  inFlight.set(day, task);
  return task;
};

/**
 * Download these days, a few at a time, in the order given. `onDay` runs as
 * each one is cached. Rejects with the first error once every day has
 * finished, so days that did load are still cached.
 */
export const fetchDays = async (
  days: string[],
  {
    concurrency = CONCURRENCY,
    onDay,
    shouldStop,
  }: {
    concurrency?: number;
    onDay?: () => void;
    /** Checked before each day; true stops the remaining downloads (the caller moved on). */
    shouldStop?: () => boolean;
  } = {}
) => {
  const queue = [...days];
  let firstError: unknown = null;
  const worker = async () => {
    for (let day = queue.shift(); day; day = queue.shift()) {
      if (shouldStop?.()) return;
      // Another caller may have loaded it meanwhile.
      const entry = cache.get(day);
      if (entry && isFresh(day, entry)) continue;
      try {
        await fetchDay(day);
        onDay?.();
      } catch (e) {
        firstError ??= e;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, days.length) }, worker));
  if (firstError !== null) throw firstError;
};

/** Mark days out of date so they are downloaded again (pull to refresh). */
export const invalidateDays = (days: string[]) => {
  for (const day of days) {
    const entry = cache.get(day);
    if (entry) cache.set(day, { ...entry, fetchedAt: 0 });
  }
};

/** These days' cached entries, for saving on the device. */
export const exportDays = (days: string[]) => {
  const out: Record<string, Entry> = {};
  for (const day of days) {
    const entry = cache.get(day);
    if (entry) out[day] = entry;
  }
  return out;
};

/**
 * Put saved days back into the cache for `userName`. Days already in the
 * cache are kept (they're newer). Saved days keep their old fetch time, so
 * they are shown at once and then downloaded again in the background.
 * Returns whether anything was added.
 */
export const importDays = (userName: string, days: Record<string, Entry>) => {
  if (owner !== userName) return false;
  let added = false;
  for (const [day, entry] of Object.entries(days)) {
    if (cache.has(day) || !Array.isArray(entry?.results)) continue;
    cache.set(day, { results: entry.results, fetchedAt: Number(entry.fetchedAt) || 0 });
    added = true;
  }
  return added;
};

/** Free days outside the 7-day window and the range being viewed. */
export const pruneCache = (keep: string[]) => {
  const keepSet = new Set([...recentDays(PREFETCH_DAYS), ...keep]);
  for (const day of [...cache.keys()]) {
    if (!keepSet.has(day)) cache.delete(day);
  }
};
