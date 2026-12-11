import { useState } from "react";
import { ScrollView, StyleSheet } from "react-native";
import { Chip } from "react-native-paper";
import { DatePickerModal, en, registerTranslation } from "react-native-paper-dates";

import { theme } from "@/constants/theme";
import { toDateParam, type DateRange } from "@/context/SampleContext";
import {
  RANGE_PRESETS,
  formatDayParam,
  paramToDate,
  presetRange,
  sameRange,
} from "@/utils/sampleResults";

registerTranslation("en", en);

type Props = {
  range: DateRange;
  onChange: (range: DateRange) => void;
};

/** Today / 3 / 7 / 30 days, plus a calendar for any other range. */
export default function RangeSelector({ range, onChange }: Props) {
  const [pickerOpen, setPickerOpen] = useState(false);

  const activePreset = RANGE_PRESETS.find((p) => sameRange(presetRange(p.days), range));
  const rangeLabel =
    range.fdt === range.tdt
      ? formatDayParam(range.fdt)
      : `${formatDayParam(range.fdt)} – ${formatDayParam(range.tdt)}`;

  return (
    <>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
      >
        {RANGE_PRESETS.map((preset) => {
          const selected = preset === activePreset;
          return (
            <Chip
              key={preset.key}
              mode={selected ? "flat" : "outlined"}
              selected={selected}
              showSelectedCheck={false}
              onPress={() => onChange(presetRange(preset.days))}
              style={[styles.chip, selected && styles.chipSelected]}
              textStyle={selected ? styles.chipSelectedText : undefined}
            >
              {preset.label}
            </Chip>
          );
        })}
        <Chip
          icon="calendar-month-outline"
          mode={activePreset ? "outlined" : "flat"}
          selected={!activePreset}
          showSelectedCheck={false}
          onPress={() => setPickerOpen(true)}
          style={[styles.chip, !activePreset && styles.chipSelected]}
          textStyle={!activePreset ? styles.chipSelectedText : undefined}
          accessibilityLabel={`Pick dates, currently ${rangeLabel}`}
        >
          {rangeLabel}
        </Chip>
      </ScrollView>

      <DatePickerModal
        locale="en"
        mode="range"
        visible={pickerOpen}
        startDate={paramToDate(range.fdt)}
        endDate={paramToDate(range.tdt)}
        validRange={{ endDate: new Date() }}
        onDismiss={() => setPickerOpen(false)}
        onConfirm={({ startDate, endDate }) => {
          setPickerOpen(false);
          if (!startDate) return;
          onChange({ fdt: toDateParam(startDate), tdt: toDateParam(endDate ?? startDate) });
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  row: {
    gap: 8,
    paddingVertical: 12,
  },
  chip: {
    backgroundColor: theme.colors.surface,
  },
  chipSelected: {
    backgroundColor: theme.colors.primaryContainer,
  },
  chipSelectedText: {
    color: theme.colors.onPrimaryContainer,
  },
});
