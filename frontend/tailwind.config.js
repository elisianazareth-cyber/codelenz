/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        clWhite: '#F9FAFB',
        clColdBlue: '#7DE2DF',
        clLaguna: '#35ACBE',
        clDarkKnight: '#1A1D2E',
        clBg: 'var(--cl-bg-solid)',
        clSurface: 'var(--cl-surface)',
        clBorder: 'var(--cl-border)',
        clAccent: 'var(--cl-accent)',
        clText: 'var(--cl-text)',
        clSuccess: 'var(--cl-accent)',
        clError: 'var(--cl-danger)',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        neon: '0 0 18px rgba(125, 226, 223, 0.28)',
        neonStrong: '0 0 26px rgba(53, 172, 190, 0.42)',
      },
    },
  },
  plugins: [],
};
