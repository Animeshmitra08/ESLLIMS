import type { IconName } from "@/constants/icons";

/**
 * Home grid tiles that combine several titles (DisplayName part 3) into one.
 * Opening a combined tile shows one tab per member, in this order.
 * Names are matched by letters and digits only (see normalizeTitle).
 *
 * A sample goes into a group and tab when:
 *   1. its title (part 3) is one of the members, or one of a member's
 *      aliases → that member's tab;
 *   2. its title is the group's own name (e.g. "Raw material") →
 *      the member matching its material name (part 4, e.g. "Secondary Sale"),
 *      otherwise the `defaultMember` tab.
 */
export type CombinedGroup = {
  name: string;
  icon: IconName;
  /** Tab names, in order. */
  members: string[];
  /** Other titles that go into a member's tab, e.g. "SMS" → "Steel Making". */
  aliases?: Record<string, string[]>;
  /** Tab for samples titled with the group's name whose material matches no member. */
  defaultMember?: string;
};

export const COMBINED_GROUPS: CombinedGroup[] = [
  {
    name: "Blast Furnace",
    icon: "fire",
    members: ["BF 2", "BF 3"],
  },
  {
    name: "Steel Melt Shop",
    icon: "pot-steam",
    members: ["Steel Making", "Shop Samples", "Slag & LRF Lime"],
    aliases: {
      "Steel Making": ["SMS"],
      "Slag & LRF Lime": ["LRF Slag", "LRF Lime"],
    },
  },
  {
    name: "Lime & Dolo Plant",
    icon: "silo",
    members: ["Lime plant", "Dolo Plant"],
  },
  {
    name: "Power plant",
    icon: "lightning-bolt",
    members: ["DMP-CFBC#1", "DMP-CFBC#2", "DMP-WHRB#1", "DMP-WHRB#2", "Power plant report"],
  },
  {
    name: "Raw Material",
    icon: "dump-truck",
    members: ["Raw Material (as Reciept)", "PV Sheet", "ILC Sample", "Secondary Sale"],
    defaultMember: "Raw Material (as Reciept)",
  },
  {
    name: "Gas",
    icon: "gas-cylinder",
    members: ["Gas Holder Samples", "Other Gas"],
    defaultMember: "Gas Holder Samples",
  },
  {
    name: "Others",
    icon: "flask-outline",
    members: ["Ld Slag"],
  }
];

/**
 * Home tiles shown under a different name than their title (DisplayName part 3).
 * Keys are matched like member names (see normalizeTitle).
 */
const TILE_RENAMES: Record<string, string> = {
  WTP: "Water & Environment",
};

const DEFAULT_ICON: IconName = "flask-outline";

/** Icons for tiles that aren't combined, picked by a word in the title. */
const KEYWORD_ICONS: [RegExp, IconName][] = [
  [/water|wtp|stp|etp/i, "water"],
  [/oil|fuel|diesel/i, "oil"],
  [/gas/i, "gas-cylinder"],
  [/coal|coke/i, "fire"],
];

/**
 * Compares titles by letters and digits only, so "BF 2", "BF-2", "bf2" and
 * names with hidden or non-breaking spaces all match.
 */
export const normalizeTitle = (title: string) =>
  title
    .toLowerCase()
    .replace(/&amp;/g, "&")
    .replace(/[^a-z0-9]/g, "");

/** Every member name and alias → its group and the member (tab) it belongs to. */
const memberByTitle = new Map<string, { group: CombinedGroup; member: string }>(
  COMBINED_GROUPS.flatMap((group) =>
    group.members.flatMap((member) =>
      [member, ...(group.aliases?.[member] ?? [])].map(
        (title) => [normalizeTitle(title), { group, member }] as const
      )
    )
  )
);

const renamedTile = new Map(
  Object.entries(TILE_RENAMES).map(([from, to]) => [normalizeTitle(from), to] as const)
);

/** A combined group by its own name (the Home tile / route title). */
export const combinedGroupNamed = (name: string) =>
  COMBINED_GROUPS.find((g) => normalizeTitle(g.name) === normalizeTitle(name));

/** Where a sample is shown: its Home tile and, in a combined group, its tab. */
export type Placement = { tile: string; tab: string | null };

/** See the rules on CombinedGroup. */
export const placementOf = (title: string, material: string): Placement => {
  const byTitle = memberByTitle.get(normalizeTitle(title));
  if (byTitle) return { tile: byTitle.group.name, tab: byTitle.member };

  const byName = combinedGroupNamed(title);
  if (byName) {
    // The material may also be a member name or alias of this group.
    const byMaterial = memberByTitle.get(normalizeTitle(material));
    const member = byMaterial?.group === byName ? byMaterial.member : undefined;
    return { tile: byName.name, tab: member ?? byName.defaultMember ?? title };
  }

  return { tile: renamedTile.get(normalizeTitle(title)) ?? title, tab: null };
};

/**
 * Order of the Home grid tiles. Use the name shown on the tile (after renames).
 * "*" marks where every tile not listed here goes (sorted A–Z); without it
 * they go at the end. Names are matched like member names (see normalizeTitle).
 */
export const TILE_ORDER: string[] = [
  "Blast Furnace",
  "Steel Melt Shop",
  "Lime & Dolo Plant",
  "Power plant",
  "Raw Material",
  "Gas",
  "Water & Environment",
  "*",
  "Others",
];

const REST_RANK = TILE_ORDER.includes("*") ? TILE_ORDER.indexOf("*") : TILE_ORDER.length;
const tileRank = new Map(
  TILE_ORDER.filter((t) => t !== "*").map((t) => [normalizeTitle(t), TILE_ORDER.indexOf(t)] as const)
);

/** Sorts Home tiles by TILE_ORDER, then A–Z. */
export const compareTiles = (a: string, b: string) =>
  (tileRank.get(normalizeTitle(a)) ?? REST_RANK) - (tileRank.get(normalizeTitle(b)) ?? REST_RANK) ||
  a.localeCompare(b);

export const iconForTitle = (title: string): IconName =>
  combinedGroupNamed(title)?.icon ??
  KEYWORD_ICONS.find(([pattern]) => pattern.test(title))?.[1] ??
  DEFAULT_ICON;
