import { MD3LightTheme, useTheme, type MD3Theme } from "react-native-paper";

import { palette } from "@/constants/colors";

/**
 * The app's React Native Paper theme: Material 3, light only, one blue accent
 * with slate neutrals: white surfaces on a light grey background. Every MD3 color role is overridden so none of
 * Paper's default purples leak through.
 */
export const theme = {
  ...MD3LightTheme,
  roundness: 3,
  colors: {
    ...MD3LightTheme.colors,

    primary: palette.blue600,
    onPrimary: palette.white,
    // Containers are mid-tone fills with dark content of the same hue:
    // clearly colored, lighter than solid, readable (7:1 or more).
    primaryContainer: palette.blue200,
    onPrimaryContainer: palette.blue900,

    // Selected chips, segmented buttons and the active drawer item.
    secondary: palette.slate700,
    onSecondary: palette.white,
    secondaryContainer: palette.blue200,
    onSecondaryContainer: palette.blue900,

    tertiary: palette.green700,
    onTertiary: palette.white,
    tertiaryContainer: palette.green200,
    onTertiaryContainer: palette.green900,

    error: palette.red600,
    onError: palette.white,
    errorContainer: palette.red200,
    onErrorContainer: palette.red900,

    // Light grey behind every screen; cards, headers and the drawer stay white.
    background: palette.slate100,
    onBackground: palette.slate900,
    surface: palette.white,
    onSurface: palette.slate900,
    surfaceVariant: palette.slate100,
    onSurfaceVariant: palette.slate500,
    outline: palette.slate300,
    outlineVariant: palette.slate200,

    inverseSurface: palette.slate900,
    inverseOnSurface: palette.slate50,
    inversePrimary: palette.blue100,

    surfaceDisabled: "rgba(15, 23, 42, 0.12)",
    onSurfaceDisabled: "rgba(15, 23, 42, 0.38)",
    backdrop: "rgba(15, 23, 42, 0.4)",
    shadow: palette.slate900,
    scrim: palette.slate900,

    // MD3 tints raised surfaces with the primary color; keep them neutral.
    elevation: {
      level0: "transparent",
      level1: palette.white,
      level2: palette.slate50,
      level3: palette.slate50,
      level4: palette.slate100,
      level5: palette.slate100,
    },
  },
} satisfies MD3Theme;

export type AppTheme = typeof theme;

export const useAppTheme = () => useTheme<AppTheme>();

/** Horizontal padding and max width shared by every screen's content. */
export const layout = {
  gutter: 16,
  maxWidth: 640,
} as const;
