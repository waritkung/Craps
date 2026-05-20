/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Classic Vegas felt palette
        felt: {
          900: '#0a3d2c',
          800: '#0f4d38',
          700: '#136045',
          600: '#187452',
          500: '#1d8a60',
          DEFAULT: '#0f4d38',
        },
        gold: {
          400: '#f6d36b',
          500: '#e6b94a',
          600: '#c79a32',
          700: '#9c7621',
        },
        chip: {
          white: '#f5f5f0',
          red: '#c0392b',
          blue: '#2c3e9c',
          green: '#1f8a4c',
          black: '#1a1a1a',
          purple: '#6a1b9a',
          orange: '#e67e22',
          pink: '#e91e63',
          yellow: '#f1c40f',
        },
      },
      fontFamily: {
        display: ['"Cinzel"', 'Georgia', 'serif'],
        body: ['"Inter"', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        'felt-inset': 'inset 0 0 80px rgba(0,0,0,0.45)',
        'chip': '0 3px 0 rgba(0,0,0,0.35), 0 1px 2px rgba(0,0,0,0.4)',
        'chip-stack': '0 6px 14px rgba(0,0,0,0.45)',
        'gold-glow': '0 0 0 1px rgba(230,185,74,0.6), 0 0 12px rgba(230,185,74,0.35)',
      },
      keyframes: {
        diceRoll: {
          '0%': { transform: 'rotate(0deg) translateY(0)' },
          '25%': { transform: 'rotate(180deg) translateY(-10px)' },
          '50%': { transform: 'rotate(360deg) translateY(0)' },
          '75%': { transform: 'rotate(540deg) translateY(-6px)' },
          '100%': { transform: 'rotate(720deg) translateY(0)' },
        },
        chipDrop: {
          '0%': { transform: 'translateY(-30px) scale(0.7)', opacity: '0' },
          '100%': { transform: 'translateY(0) scale(1)', opacity: '1' },
        },
      },
      animation: {
        'dice-roll': 'diceRoll 0.6s ease-in-out',
        'chip-drop': 'chipDrop 0.25s ease-out',
      },
    },
  },
  plugins: [],
}
