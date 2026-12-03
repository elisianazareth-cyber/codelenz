/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        clBg: '#0a013e',
        clSurface: '#120a52',
        clBorder: '#1f1a6b',
        clAccent: '#00ff9c',
        clText: '#e6e8ff',
        clSuccess: '#00ff9c',
        clError: '#ff4d5e',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        neon: '0 0 18px rgba(0, 255, 156, 0.25)',
        neonStrong: '0 0 26px rgba(0, 255, 156, 0.42)',
      },
    },
  },
  plugins: [],
};
