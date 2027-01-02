/**
 * picX design tokens — single source of truth for brand colors, spacing,
 * typography and radii shared by web and mobile clients.
 */

export const brand = {
  blue: {
    50: "#f0f6ff",
    100: "#dcebff",
    200: "#bfdcfe",
    300: "#93c5fd",
    400: "#63a3f9",
    500: "#2784f5",
    600: "#1769e8",
    700: "#1458c9",
    800: "#1648a3",
    900: "#173d84",
    950: "#102a5e",
  },
  white: "#ffffff",
} as const;

/** Semantic surfaces / ink for light and dark themes. */
export const theme = {
  light: {
    canvas: "#f6f8fc",
    surface: "#ffffff",
    surface2: "#f6f8fc",
    ink: "#172033",
    inkMuted: "#788397",
    inkFaint: "#a3abbc",
    line: "#e8edf5",
  },
  dark: {
    canvas: "#101827",
    surface: "#172033",
    surface2: "#1c2637",
    ink: "#e8edf5",
    inkMuted: "#8b96ab",
    inkFaint: "#5d6980",
    line: "#26324a",
  },
} as const;

export const accent = "#2784f5";

export const neutral = {
  0: "#ffffff",
  50: "#f8fafc",
  100: "#f1f5f9",
  200: "#e2e8f0",
  300: "#cbd5e1",
  400: "#94a3b8",
  500: "#64748b",
  600: "#475569",
  700: "#334155",
  800: "#1e293b",
  900: "#0f172a",
  950: "#020617",
} as const;

export const semantic = {
  success: "#16a34a",
  warning: "#d97706",
  danger: "#dc2626",
  info: brand.blue[600],
} as const;

export const spacing = {
  0: "0px",
  1: "4px",
  2: "8px",
  3: "12px",
  4: "16px",
  5: "20px",
  6: "24px",
  8: "32px",
  10: "40px",
  12: "48px",
  16: "64px",
} as const;

export const radius = {
  none: "0px",
  sm: "6px",
  md: "10px",
  lg: "14px",
  xl: "20px",
  full: "9999px",
} as const;

export const typography = {
  fontFamily: {
    sans: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
    mono: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
  },
  fontSize: {
    xs: "12px",
    sm: "14px",
    base: "16px",
    lg: "18px",
    xl: "20px",
    "2xl": "24px",
    "3xl": "30px",
  },
  fontWeight: {
    regular: "400",
    medium: "500",
    semibold: "600",
    bold: "700",
  },
  lineHeight: {
    tight: "1.25",
    normal: "1.5",
    relaxed: "1.65",
  },
} as const;

export const shadows = {
  sm: "0 1px 2px 0 rgb(0 0 0 / 0.05)",
  md: "0 4px 12px -2px rgb(0 0 0 / 0.10)",
  lg: "0 12px 32px -8px rgb(0 0 0 / 0.16)",
} as const;

export const motion = {
  duration: {
    fast: "120ms",
    base: "200ms",
    slow: "320ms",
  },
  easing: {
    standard: "cubic-bezier(0.2, 0, 0, 1)",
    decelerate: "cubic-bezier(0, 0, 0, 1)",
    accelerate: "cubic-bezier(0.3, 0, 1, 1)",
  },
} as const;

export const breakpoints = {
  sm: "640px",
  md: "768px",
  lg: "1024px",
  xl: "1280px",
} as const;

/** CSS custom property names + values for the web app's global stylesheet. */
export const cssVariables: Record<string, string> = {
  "--picx-color-brand-50": brand.blue[50],
  "--picx-color-brand-100": brand.blue[100],
  "--picx-color-brand-200": brand.blue[200],
  "--picx-color-brand-300": brand.blue[300],
  "--picx-color-brand-400": brand.blue[400],
  "--picx-color-brand-500": brand.blue[500],
  "--picx-color-brand-600": brand.blue[600],
  "--picx-color-brand-700": brand.blue[700],
  "--picx-color-brand-800": brand.blue[800],
  "--picx-color-brand-900": brand.blue[900],
  "--picx-color-brand-950": brand.blue[950],
  "--picx-color-white": brand.white,
  "--picx-color-success": semantic.success,
  "--picx-color-warning": semantic.warning,
  "--picx-color-danger": semantic.danger,
  "--picx-radius-md": radius.md,
  "--picx-radius-lg": radius.lg,
  "--picx-shadow-md": shadows.md,
};

export const tokens = {
  brand,
  neutral,
  semantic,
  spacing,
  radius,
  typography,
  shadows,
  motion,
  breakpoints,
} as const;

export type Tokens = typeof tokens;
