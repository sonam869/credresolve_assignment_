import type { Config } from 'tailwindcss'

export default {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: { 900: '#0c1016', 800: '#12181f', 700: '#1a222c', 600: '#253040' },
        line: '#233041',
        mint: { 400: '#3ddc97', 500: '#22c98a' },
        amber: { 400: '#f5b942' },
        rose: { 400: '#f2647a' },
        sky: { 400: '#5aa9f7' },
      },
      fontFamily: {
        sans: ['ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', 'monospace'],
      },
    },
  },
  plugins: [],
} satisfies Config
