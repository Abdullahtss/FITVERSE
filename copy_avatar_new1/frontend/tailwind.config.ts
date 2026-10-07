import type { Config } from 'tailwindcss'

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          50:  '#fff4ee',
          100: '#ffd8c4',
          200: '#ffb089',
          300: '#ff8a5b',
          400: '#f46c38',
          500: '#e4572e',
          600: '#c4451c',
          700: '#9c3616',
          800: '#6f2610',
          900: '#3d1509',
        },
        accent: {
          green:  '#b5d16a',
          yellow: '#e2b03a',
          red:    '#d4543a',
          purple: '#8a6b52',
        },
        dark: {
          900: '#141210',
          800: '#1c1916',
          700: '#26221d',
          600: '#342e27',
          500: '#4a4238',
        },
      },
      fontFamily: {
        sans: ['var(--font-sans)', 'IBM Plex Sans', 'system-ui', 'sans-serif'],
        display: ['var(--font-display)', 'Oswald', 'sans-serif'],
        mono: ['ui-monospace', 'IBM Plex Mono', 'monospace'],
      },
      borderRadius: {
        DEFAULT: '3px',
      },
    },
  },
  plugins: [],
}
export default config
