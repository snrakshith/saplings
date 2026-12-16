import React, { createContext, useContext, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';
import {
  createTheme,
  type ColorMode,
  type DesignOverrides,
  type MurphUITheme,
} from '@saplings/uikit/core';
import type { NativeComponentStyles } from './component-styles.js';
export * from '@saplings/uikit/core';
export interface AppThemeContext {
  theme: MurphUITheme;
  componentStyles: NativeComponentStyles;
  mode: ColorMode;
  setMode: (mode: ColorMode) => void;
  toggleTheme: () => void;
}
const emptyStyles: NativeComponentStyles = {};
const Context = createContext<AppThemeContext | undefined>(undefined);
export interface MurphAppThemeProviderProps {
  children: React.ReactNode;
  defaultMode?: ColorMode | 'system';
  mode?: ColorMode | 'system';
  overrides?: DesignOverrides;
  componentStyles?: NativeComponentStyles;
}
/** No web/DOM access. System mode reads native OS preference; explicit mode overrides it. */
export function MurphAppThemeProvider({
  children,
  defaultMode = 'system',
  mode: controlledMode,
  overrides,
  componentStyles = emptyStyles,
}: MurphAppThemeProviderProps) {
  const system = useColorScheme() === 'dark' ? 'dark' : 'light';
  const [chosen, setChosen] = useState<ColorMode | 'system'>(defaultMode);
  const selected = controlledMode ?? chosen;
  const mode: ColorMode = selected === 'system' ? system : selected;
  const theme = useMemo(() => createTheme(mode, overrides), [mode, overrides]);
  const value = useMemo<AppThemeContext>(
    () => ({
      theme,
      componentStyles,
      mode,
      setMode: setChosen,
      toggleTheme: () => setChosen(mode === 'light' ? 'dark' : 'light'),
    }),
    [theme, mode, componentStyles],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useAppTheme() {
  const ctx = useContext(Context);
  if (!ctx) throw new Error('Wrap the native tree in MurphAppThemeProvider');
  return ctx;
}
/** Cross-platform parity for the source Murphi provider hook. */
export const useTheme = useAppTheme;
