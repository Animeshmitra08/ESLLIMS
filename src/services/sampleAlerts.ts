import { Platform } from "react-native";
import { Directory, File, Paths } from "expo-file-system";

import { fetchLims } from "@/services/ApiServices";
import { displayGroupSummary, saveAndDisplay } from "@/services/notificationHandlers";
import { addNotification, type AppNotification } from "@/services/notificationStore";
import { ensureSettingsLoaded } from "@/services/settingsStore";
import type { SampleParameter, SampleResponse, SubSbuDataTypes } from "@/types/SampleDataTypes";
import { toDateParam } from "@/utils/dateParam";
import { materialNameOf, samplePlacement } from "@/utils/displayName";
import {
  formatNumber,
  formatParamValue,
  formatShortDateTime,
  numericValue,
  resultTime,
  specLimits,
  specStatus,
} from "@/utils/sampleResults";

/**
 * New-sample alerts: checks the API for sample results that weren't there at
 * the last check and shows a notification for them.
 *
 * Runs from the app while it's open (every 3–30 min, see Settings) and from a
 * background task (see sampleAlertTask). The results already seen are kept in
 * a small file per user so the two never alert for the same result twice.
 */

/** Choices for Settings › Notifications › Check every. */
export const SAMPLE_CHECK_MINUTES = [3, 5, 15, 30] as const;
export const DEFAULT_SAMPLE_CHECK_MINUTES = 15;

/** Most notifications shown for one check; the rest only go to the list. */
const MAX_SHOWN_ALERTS = 20;
/** Results remembered as seen (today's are re-read at every check). */
const MAX_SEEN = 3000;
/** Sample names are fetched again after this long. */
const NAMES_TTL_MS = 24 * 60 * 60 * 1000;

const SAMPLE_ALL_METHOD = "uspExternalExposeGETALL";
const SUBSBU_METHOD = "uspExternalExposeGETSMP";

type SampleInfo = { name: string; department: string; item: string | null };

type AlertState = {
  /** Result ids already seen. */
  seen: string[];
  /** SampleId (lowercase) → where it's shown in the app. */
  names: Record<string, SampleInfo>;
  namesAt: number;
};

// No file system on web; alerts aren't checked there.
const isSupported = Platform.OS !== "web";

const ROOT = "esllims-alerts";
const safe = (value: string) => value.replace(/[^A-Za-z0-9._-]/g, "_");
const rootDir = () => new Directory(Paths.document, ROOT);
const fileFor = (userName: string) => new File(rootDir(), `${safe(userName)}.json`);

const readState = async (userName: string): Promise<AlertState | null> => {
  try {
    const file = fileFor(userName);
    if (!file.exists) return null;
    const state = JSON.parse(await file.text()) as AlertState;
    return Array.isArray(state?.seen) ? state : null;
  } catch {
    return null;
  }
};

const writeState = (userName: string, state: AlertState) => {
  const dir = rootDir();
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const file = fileFor(userName);
  if (!file.exists) file.create();
  file.write(JSON.stringify(state));
};

/** Forget what was seen (e.g. on logout). */
export const clearSampleAlertState = () => {
  if (!isSupported) return;
  try {
    const dir = rootDir();
    if (dir.exists) dir.delete();
  } catch (e) {
    console.warn("Failed to clear sample alert state", e);
  }
};

const isOutOfSpec = (r: SampleResponse) => (r.Data ?? []).some((p) => specStatus(p) === "out");

const resultId = (r: SampleResponse) => String(r.Id ?? `${r.Sample_Id}|${r.DateTime}`);
const sampleKey = (id: string | null | undefined) => (id ?? "").trim().toLowerCase();

/** First and last day of the current month, like SampleContext. */
const currentMonthRange = () => {
  const now = new Date();
  return {
    fdt: toDateParam(new Date(now.getFullYear(), now.getMonth(), 1)),
    tdt: toDateParam(new Date(now.getFullYear(), now.getMonth() + 1, 0)),
  };
};

const fetchNames = async (): Promise<Record<string, SampleInfo>> => {
  const samples = await fetchLims<SubSbuDataTypes[]>(SUBSBU_METHOD, currentMonthRange());
  const names: Record<string, SampleInfo> = {};
  for (const sample of Array.isArray(samples) ? samples : []) {
    if (!sample?.SampleId) continue;
    const { tile, tab } = samplePlacement(sample);
    names[sampleKey(sample.SampleId)] = {
      name: materialNameOf(sample),
      department: tile,
      item: tab,
    };
  }
  return names;
};

const describe = (info: SampleInfo | undefined, r: SampleResponse): SampleInfo =>
  info ?? { name: r.SampleCode || r.Sample_Id || "Sample", department: "", item: null };

/** Out-of-spec parameter lines shown in one notification. */
const MAX_PARAM_LINES = 6;

const outOfSpecParams = (r: SampleResponse) =>
  (r.Data ?? []).filter((p) => specStatus(p) === "out");

/** Rounds away float noise (0.12000000001) before formatting. */
const fmt = (n: number, p: SampleParameter) =>
  formatNumber(Math.round(n * 1e6) / 1e6, p.Precision);

/**
 * "Si: 0.92 % ↑ 0.12 above max (min 0.20, max 0.80)" — the value, how far it
 * is past the limit it broke, and the spec limits.
 */
const outOfSpecLine = (p: SampleParameter) => {
  const value = numericValue(p);
  const { min, max } = specLimits(p);
  const unit = p.Uom ? ` ${p.Uom}` : "";
  const limits = [
    min !== null ? `min ${fmt(min, p)}` : "",
    max !== null ? `max ${fmt(max, p)}` : "",
  ]
    .filter(Boolean)
    .join(", ");
  let by = "";
  if (value !== null && max !== null && value > max) {
    by = ` ↑ ${fmt(value - max, p)} above max`;
  } else if (value !== null && min !== null && value < min) {
    by = ` ↓ ${fmt(min - value, p)} below min`;
  }
  return `• ${p.Param}: ${formatParamValue(p)}${unit}${by}${limits ? ` (${limits})` : ""}`;
};

const singleAlert = (r: SampleResponse, info: SampleInfo): AppNotification => {
  const outOfSpec = (r.Data ?? []).filter((p) => specStatus(p) === "out").length;
  const path = [info.item, info.department].filter(Boolean).join(" · ");
  const time = resultTime(r);
  const details = [
    path,
    r.SampleCode,
    Number.isFinite(time) ? formatShortDateTime(time) : "",
  ].filter(Boolean);
  // One line per out-of-spec parameter, under the sample details.
  const lines = outOfSpecParams(r).map(outOfSpecLine);
  const shownLines = lines.slice(0, MAX_PARAM_LINES);
  if (lines.length > shownLines.length) {
    shownLines.push(`…and ${lines.length - shownLines.length} more out of spec`);
  }
  return {
    id: `sample_${safe(resultId(r))}`,
    title: outOfSpec > 0 ? `⚠ ${info.name}: ${outOfSpec} out of spec` : `New result: ${info.name}`,
    body: [details.join(" · "), ...shownLines].join("\n"),
    data: {
      type: "sample",
      sampleId: r.Sample_Id ?? "",
      name: info.name,
      department: info.department,
      ...(info.item ? { item: info.item } : {}),
      // So opening it shows a date range that includes this result.
      ...(Number.isFinite(time) ? { resultAt: String(time) } : {}),
    },
    receivedAt: Date.now(),
    read: false,
  };
};

type AlertItem = { r: SampleResponse; info: SampleInfo };

/**
 * One notification per new result. Two or more from the same check are
 * grouped: Android stacks them under one header that expands to show each
 * one, iOS stacks them by thread. The batch alerts (sound/vibration) once.
 */
const showAlerts = async (items: AlertItem[]) => {
  if (items.length === 1) {
    await saveAndDisplay(singleAlert(items[0].r, items[0].info));
    return;
  }

  const groupId = `esllims_samples_${Date.now()}`;
  // Phones hide notifications past a limit, so only the newest are shown;
  // the rest still go to the Notifications list.
  const shown = items.slice(-MAX_SHOWN_ALERTS);
  for (const { r, info } of items.slice(0, items.length - shown.length)) {
    await addNotification(singleAlert(r, info));
  }
  for (const [index, { r, info }] of shown.entries()) {
    // Android: the group header alerts. iOS has no header, so the newest one does.
    const quiet = Platform.OS === "android" || index < shown.length - 1;
    await saveAndDisplay(singleAlert(r, info), { id: groupId, quiet });
  }

  const outOfSpec = items.filter(({ r }) => isOutOfSpec(r)).length;
  const lines = [...items].reverse().map(({ r, info }) => {
    const n = outOfSpecParams(r).length;
    return n > 0 ? `⚠ ${info.name}: ${n} out of spec` : info.name;
  });
  await displayGroupSummary(
    groupId,
    `${items.length} new sample results${outOfSpec > 0 ? ` · ${outOfSpec} out of spec` : ""}`,
    lines
  );
};

let running: Promise<number> | null = null;

/**
 * Look for results that are new since the last check and notify about them.
 * The first check for a user only remembers what's there. Returns how many
 * new results were found. Only one check runs at a time.
 */
export const checkForNewSamples = (userName: string): Promise<number> => {
  if (!isSupported) return Promise.resolve(0);
  running ??= (async () => {
    const settings = await ensureSettingsLoaded();

    const today = toDateParam(new Date());
    const results = await fetchLims<SampleResponse[]>(SAMPLE_ALL_METHOD, {
      fdt: today,
      tdt: today,
    });
    const list = Array.isArray(results) ? results : [];

    const state = await readState(userName);
    const seen = new Set(state?.seen ?? []);
    // Every new result is remembered as seen; with "Out of spec only", only
    // those with an out-of-spec value are notified.
    const fresh = list
      .filter((r) => !seen.has(resultId(r)))
      .filter((r) => settings.sampleAlertType !== "outOfSpec" || isOutOfSpec(r));

    // Today's results first, so they're the ones kept when trimming.
    const nextSeen = [...new Set([...list.map(resultId), ...(state?.seen ?? [])])].slice(
      0,
      MAX_SEEN
    );
    let names = state?.names ?? {};
    let namesAt = state?.namesAt ?? 0;

    if (state && fresh.length > 0) {
      const unknown = fresh.some((r) => !names[sampleKey(r.Sample_Id)]);
      if (unknown || Date.now() - namesAt > NAMES_TTL_MS) {
        try {
          names = await fetchNames();
          namesAt = Date.now();
        } catch (e) {
          console.warn("Failed to load sample names for alerts", e);
        }
      }

      // Oldest first, so the newest ends up on top of the list.
      const items = [...fresh]
        .sort((a, b) => resultTime(a) - resultTime(b))
        .map((r) => ({ r, info: describe(names[sampleKey(r.Sample_Id)], r) }));
      await showAlerts(items);
    }

    writeState(userName, { seen: nextSeen, names, namesAt });
    return state ? fresh.length : 0;
  })().finally(() => {
    running = null;
  });
  return running;
};
