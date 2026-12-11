import type { ComponentProps } from "react";
import type MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";

/**
 * A Material Community Icons name, the icon set React Native Paper uses.
 * Browse them at https://pictogrammers.com/library/mdi/
 */
export type IconName = ComponentProps<typeof MaterialCommunityIcons>["name"];
