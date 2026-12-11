import type { DateRange } from "@/context/SampleContext";
import { toDateParam } from "@/utils/dateParam";
import type { SampleParameter, SampleResponse } from "@/types/SampleDataTypes";

// ─── Ids and times ──────────────────────────────────────────────────────────

/** Sample ids from the two APIs, compared ignoring case and spaces. */
export const sameSampleId = (a: string | null | undefined, b: string | null | undefined) =>
  !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

/** When a result was reported, in ms; -Infinity if the API sent no usable date. */
export const resultTime = (result: SampleResponse) => {
  const t = Date.parse(result.DateTime ?? result.SampleCollectionDate ?? "");
  return Number.isNaN(t) ? -Infinity : t;
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pad = (n: number) => String(n).padStart(2, "0");

/** "10 Dec 2026, 18:08" in local time, or the raw text if it isn't a date. */
export const formatDateTime = (value: string | null | undefined) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}, ${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

/** "10 Dec 18:08" — compact, for table rows and chart labels. */
export const formatShortDateTime = (time: number) => {
  const date = new Date(time);
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

/** "08 Dec" from a yyyy-MM-dd range value. */
export const formatDayParam = (value: string) => {
  const [y, m, d] = value.split("-").map(Number);
  if (!y || !m || !d) return value;
  return `${pad(d)} ${MONTHS[m - 1]}`;
};

/** "just now", "12 min ago", "3 h ago", "2 days ago". */
export const formatRelative = (time: number, now = Date.now()) => {
  if (!Number.isFinite(time)) return "";
  const minutes = Math.round((now - time) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return `${days} ${days === 1 ? "day" : "days"} ago`;
};

// ─── Date range presets ─────────────────────────────────────────────────────

export type RangePreset = { key: string; label: string; days: number };

export const RANGE_PRESETS: RangePreset[] = [
  { key: "today", label: "Today", days: 1 },
  { key: "3d", label: "3 days", days: 3 },
  { key: "7d", label: "7 days", days: 7 },
  { key: "30d", label: "30 days", days: 30 },
];

/** The last `days` days, ending today. */
export const presetRange = (days: number): DateRange => {
  const end = new Date();
  const start = new Date(end.getFullYear(), end.getMonth(), end.getDate() - (days - 1));
  return { fdt: toDateParam(start), tdt: toDateParam(end) };
};

/**
 * The smallest preset that includes `time`: Today for a result from today,
 * 3 days if it's from the last 3 days, and so on. Uses calendar days.
 */
export const presetForTime = (time: number, now = new Date()): RangePreset => {
  const fallback = RANGE_PRESETS[RANGE_PRESETS.length - 1];
  if (!Number.isFinite(time)) return fallback;
  const day = new Date(time);
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const daysAgo = Math.round((startOfDay(now) - startOfDay(day)) / 86_400_000);
  return RANGE_PRESETS.find((p) => daysAgo < p.days) ?? fallback;
};

export const sameRange = (a: DateRange, b: DateRange) => a.fdt === b.fdt && a.tdt === b.tdt;

/** yyyy-MM-dd → local Date at midnight. */
export const paramToDate = (value: string) => {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};

// ─── Parameter values and specs ─────────────────────────────────────────────

const isFiniteNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** The value as a number, if it is one ("4.47" counts). */
export const numericValue = (p: SampleParameter): number | null => {
  if (isFiniteNumber(p.Value)) return p.Value;
  if (typeof p.Value === "string" && p.Value.trim() !== "") {
    const n = Number(p.Value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
};

export const isReported = (p: SampleParameter) =>
  p.Value !== null && p.Value !== undefined && String(p.Value).trim() !== "";

/** A limit as a number: numbers and numeric text count; null, "" and other text don't. */
const toLimit = (v: unknown): number | null => {
  if (isFiniteNumber(v)) return v;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
};

/**
 * The parameter's spec limits; null where there is none. A 0 limit counts as
 * "no limit" unless the other limit is set, since LIMS sends 0/0 (or 0 and
 * null) for parameters without specs. A real range such as 0 – 4.8 is kept.
 */
export const specLimits = (p: SampleParameter): { min: number | null; max: number | null } => {
  let min = toLimit(p.Min);
  let max = toLimit(p.Max);
  if (min === 0 && (max === null || max === 0)) min = null;
  if (max === 0 && min === null) max = null;
  return { min, max };
};

export const hasSpec = (p: SampleParameter) => {
  const { min, max } = specLimits(p);
  return min !== null || max !== null;
};

/** "4.47", using the parameter's precision for numbers. */
export const formatNumber = (value: number, precision: number | null | undefined) =>
  isFiniteNumber(precision) && precision >= 0 && precision <= 10
    ? value.toFixed(precision)
    : String(value);

/** The value as shown, without the unit. "—" when not reported. */
export const formatParamValue = (p: SampleParameter) => {
  if (!isReported(p)) return "—";
  const n = numericValue(p);
  return n === null ? String(p.Value) : formatNumber(n, p.Precision);
};

export const NO_SPECS = "No specs";

/** "Spec ≤ 4.8", "Spec ≥ 1.2", "Spec 6.5 – 8.5" or "No specs". */
export const formatSpec = (p: SampleParameter) => {
  const { min, max } = specLimits(p);
  if (min !== null && max !== null) return `Spec ${min} – ${max}`;
  if (max !== null) return `Spec ≤ ${max}`;
  if (min !== null) return `Spec ≥ ${min}`;
  return NO_SPECS;
};

export type SpecStatus = "in" | "near" | "out" | "none";

/** Within this share of the spec width (or of the limit) from a limit counts as "near". */
const NEAR_LIMIT = 0.1;

/**
 * Where a value sits against its spec:
 *   out  → outside Min/Max
 *   near → inside, but within 10% of a limit
 *   in   → comfortably inside
 *   none → no spec, or not a number
 */
export const specStatus = (p: SampleParameter): SpecStatus => {
  const value = numericValue(p);
  const { min, max } = specLimits(p);
  // No specs → never "out of spec".
  if (value === null || (min === null && max === null)) return "none";
  if ((min !== null && value < min) || (max !== null && value > max)) return "out";

  const margin =
    min !== null && max !== null
      ? (max - min) * NEAR_LIMIT
      : Math.abs((max ?? min) as number) * NEAR_LIMIT;
  if ((max !== null && max - value <= margin) || (min !== null && value - min <= margin)) {
    return "near";
  }
  return "in";
};

/** Parameters in the order the lab defines (Seq). */
export const sortedParameters = (result: SampleResponse | undefined) =>
  [...(result?.Data ?? [])].sort((a, b) => (a.Seq ?? 0) - (b.Seq ?? 0));

/** Key for one parameter across results. */
export const paramKey = (p: SampleParameter) => p.Tag || p.Param;
