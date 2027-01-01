/**
 * Theme helpers for the mobile app.
 */
import { Colors, type ThemeColors } from '@/theme/brand';
import { useColorScheme } from '@/hooks/use-color-scheme';

export { BorderRadius } from '@/theme/brand';

export function useThemeColors(): ThemeColors {
  const scheme = useColorScheme();
  return scheme === 'dark' ? Colors.dark : Colors.light;
}

/** Alias used by the themed-* components. */
export const useTheme = useThemeColors;
