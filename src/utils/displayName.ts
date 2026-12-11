import { placementOf } from "@/constants/sampleGroups";
import type { SubSbuDataTypes } from "@/types/SampleDataTypes";

/**
 * DisplayName looks like "ESL|ESL|WTP LAB|WTP|STP Outlet Water Analysis".
 * Indexes are 0-based:
 *   3 → title ("WTP")
 *   4 → material name ("STP Outlet Water Analysis")
 */
const GROUP_PART_INDEX = 3;
const MATERIAL_PART_INDEX = 4;

const partsOf = (sample: SubSbuDataTypes) =>
  (sample.DisplayName ?? "").split("|").map((p) => p.trim());

/** The sample's own title (part 3). */
export const groupTitleOf = (sample: SubSbuDataTypes) => {
  const parts = partsOf(sample);
  // Fall back to the last part (or the sample name) for shorter names.
  return parts[GROUP_PART_INDEX] || parts.filter(Boolean).pop() || sample.SampleName || "Other";
};

/** The name shown for a sample inside its group. */
export const materialNameOf = (sample: SubSbuDataTypes) =>
  partsOf(sample)[MATERIAL_PART_INDEX] || sample.SampleName || sample.DisplayName || sample.SampleId;

/** The Home tile a sample is shown in and, for combined tiles, its tab. */
export const samplePlacement = (sample: SubSbuDataTypes) =>
  placementOf(groupTitleOf(sample), partsOf(sample)[MATERIAL_PART_INDEX] ?? "");

/** The Home grid tile a sample is shown in. */
export const tileTitleOf = (sample: SubSbuDataTypes) => samplePlacement(sample).tile;
