/**
 * ESL LIMS raw color palette (light mode only).
 *
 * Screens should not use these directly: use the Paper theme in
 * `@/constants/theme` (`theme.colors.*` or `useAppTheme()`). The palette is
 * only for building that theme.
 */
export const palette = {
  white: "#FFFFFF",

  blue50: "#EFF6FF",
  blue100: "#DBEAFE",
  blue200: "#BFDBFE",
  blue600: "#2563EB",
  blue700: "#1D4ED8",
  blue900: "#1E3A8A",

  slate50: "#F8FAFC",
  slate100: "#F1F5F9",
  slate200: "#E2E8F0",
  slate300: "#CBD5E1",
  slate500: "#64748B",
  slate700: "#334155",
  slate900: "#0F172A",

  red50: "#FEF2F2",
  red200: "#FECACA",
  red600: "#DC2626",
  red900: "#7F1D1D",

  green50: "#F0FDF4",
  green200: "#BBF7D0",
  green700: "#15803D",
  green900: "#14532D",
} as const;

/**
 * Colors for the Home tiles, one hue per tile: a mid-tone fill (the icon
 * circle on grid tiles, the whole "Recently viewed" card) with a dark
 * foreground of the same hue for text and icons (at least 7:1).
 */
export type TileColor = { fill: string; on: string };

/**
 * A Home tile's color from its position, passed between screens as a route
 * param (e.g. "3"). Undefined when missing or invalid, so screens keep the
 * default header.
 */
export const tileColorAt = (index?: string | number): TileColor | undefined => {
  const n = Number(index);
  if (index === undefined || index === "" || !Number.isInteger(n) || n < 0) return undefined;
  return tilePalette[n % tilePalette.length];
};

export const tilePalette: TileColor[] = [
  { fill: "#FED7AA", on: "#7C2D12" }, // orange
  { fill: "#BFDBFE", on: "#1E3A8A" }, // blue
  { fill: "#BBF7D0", on: "#14532D" }, // green
  { fill: "#E9D5FF", on: "#581C87" }, // purple
  { fill: "#FDE68A", on: "#78350F" }, // amber
  { fill: "#A5F3FC", on: "#164E63" }, // cyan
  { fill: "#FECDD3", on: "#881337" }, // rose
  { fill: "#99F6E4", on: "#134E4A" }, // teal
  { fill: "#C7D2FE", on: "#312E81" }, // indigo
  { fill: "#D9F99D", on: "#365314" }, // lime
];
