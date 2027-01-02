/**
 * picX brand palette shared with the web app via @picx/design-tokens.
 */
import { brand, neutral, radius, spacing, typography } from '@picx/design-tokens';

export { brand, neutral, radius, spacing, typography };

export const Colors = {
  light: {
    text: '#172033',
    background: '#f6f8fc',
    backgroundElement: '#ffffff',
    backgroundSelected: '#dcebff',
    textSecondary: '#788397',
    border: '#e8edf5',
    primary: brand.blue[600],
    primaryText: '#ffffff',
    danger: '#dc2626',
    success: '#16a34a',
  },
  dark: {
    text: '#e8edf5',
    background: '#101827',
    backgroundElement: '#172033',
    backgroundSelected: '#1648a3',
    textSecondary: '#8b96ab',
    border: '#26324a',
    primary: brand.blue[500],
    primaryText: '#ffffff',
    danger: '#f87171',
    success: '#4ade80',
  },
} as const;

export type ThemeColors = Record<keyof typeof Colors.light, string>;

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const BorderRadius = {
  sm: radius.sm,
  md: radius.md,
  lg: radius.lg,
  full: radius.full,
} as const;
