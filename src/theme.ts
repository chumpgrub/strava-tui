import { createContext, useContext } from "react";
import { FALLBACK_DARK, highlightFor } from "./terminal/background.js";

export interface Theme {
  /** Background of the selected row: a subtle variation of the terminal background. */
  selectedBg: string;
}

export const DEFAULT_THEME: Theme = { selectedBg: highlightFor(FALLBACK_DARK) };

export const ThemeContext = createContext<Theme>(DEFAULT_THEME);

export const useTheme = (): Theme => useContext(ThemeContext);
