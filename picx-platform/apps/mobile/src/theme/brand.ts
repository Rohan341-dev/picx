/**
 * picX brand palette shared with the web app via @picx/design-tokens.
 */
import { brand, neutral, radius, spacing, typography } from '@picx/design-tokens';

export { brand, neutral, radius, spacing, typography };

export const Colors = {
  light: {
    text: '#0f172a',
    background: '#ffffff',
    backgroundElement: '#f8fafc',
    backgroundSelected: '#dbeafe',
    textSecondary: '#475569',
    border: '#e2e8f0',
    primary: brand.blue[600],
    primaryText: '#ffffff',
    danger: '#dc2626',
    success: '#16a34a',
  },
  dark: {
    text: '#e2e8f0',
    background: '#020617',
    backgroundElement: '#0f172a',
    backgroundSelected: '#1e3a8a',
    textSecondary: '#94a3b8',
    border: '#1e293b',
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
