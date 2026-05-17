import type { Config } from 'tailwindcss';

// ─── Design tokens ────────────────────────────────────────────────────────────
// All UI components must use these tokens — no arbitrary color values.

const tokens = {
  // Brand: single hue, 10 stops
  brand: {
    50:  '#f0f9ff', 100: '#e0f2fe', 200: '#bae6fd',
    300: '#7dd3fc', 400: '#38bdf8', 500: '#0ea5e9',
    600: '#0284c7', 700: '#0369a1', 800: '#075985', 900: '#0c4a6e',
  },
  // Semantic surfaces
  surface: {
    DEFAULT: '#ffffff',
    muted:   '#f8fafc',
    elevated: '#f1f5f9',
  },
  // Semantic borders
  border: {
    DEFAULT: '#e2e8f0',
    strong:  '#cbd5e1',
    focus:   '#0ea5e9',
  },
  // Semantic text
  text: {
    primary:   '#0f172a',
    secondary: '#475569',
    muted:     '#94a3b8',
    inverse:   '#ffffff',
    link:      '#0284c7',
  },
  // Semantic status
  status: {
    success: { bg: '#f0fdf4', text: '#15803d', border: '#bbf7d0' },
    warning: { bg: '#fffbeb', text: '#b45309', border: '#fde68a' },
    error:   { bg: '#fef2f2', text: '#dc2626', border: '#fecaca' },
    info:    { bg: '#eff6ff', text: '#1d4ed8', border: '#bfdbfe' },
  },
} as const;

// ─── Booking status colors (semantic aliases) ─────────────────────────────────

const bookingStatus = {
  'pending-payment': { bg: '#fefce8', text: '#a16207', border: '#fef08a' },
  'confirmed':       { bg: '#f0fdf4', text: '#15803d', border: '#bbf7d0' },
  'completed':       { bg: '#f0f9ff', text: '#0369a1', border: '#bae6fd' },
  'cancelled':       { bg: '#fef2f2', text: '#dc2626', border: '#fecaca' },
  'no-show':         { bg: '#faf5ff', text: '#7c3aed', border: '#ddd6fe' },
} as const;

const config: Config = {
  darkMode: 'class',
  content:  ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors:  { ...tokens, 'booking-status': bookingStatus },

      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace'],
      },

      fontSize: {
        // Type scale: 12/14/16/18/20/24/30/36
        xs:   ['0.75rem',  { lineHeight: '1rem' }],
        sm:   ['0.875rem', { lineHeight: '1.25rem' }],
        base: ['1rem',     { lineHeight: '1.5rem' }],
        lg:   ['1.125rem', { lineHeight: '1.75rem' }],
        xl:   ['1.25rem',  { lineHeight: '1.75rem' }],
        '2xl':['1.5rem',   { lineHeight: '2rem' }],
        '3xl':['1.875rem', { lineHeight: '2.25rem' }],
      },

      spacing: {
        // 4-pt grid: 4 8 12 16 20 24 32 40 48 64
        '4.5': '1.125rem',
        '18':  '4.5rem',
        '22':  '5.5rem',
      },

      borderRadius: {
        sm: '0.25rem', DEFAULT: '0.375rem',
        md: '0.5rem',  lg: '0.75rem',
        xl: '1rem',    '2xl': '1.5rem',
      },

      boxShadow: {
        card:   '0 1px 3px 0 rgb(0 0 0 / 0.06), 0 1px 2px -1px rgb(0 0 0 / 0.06)',
        modal:  '0 20px 60px -10px rgb(0 0 0 / 0.18)',
        input:  '0 0 0 3px rgb(14 165 233 / 0.15)',
      },

      // Consistent animation curve across all transitions
      transitionTimingFunction: {
        smooth: 'cubic-bezier(0.4, 0, 0.2, 1)',
      },
    },
  },
  plugins: [
    require('@tailwindcss/forms')({ strategy: 'class' }),
    require('tailwindcss-animate'),
  ],
};

export default config;
