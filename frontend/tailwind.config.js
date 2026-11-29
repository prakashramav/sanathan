/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: [
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    './pages/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        parchment: {
          50: '#FDFBF7',
          100: '#FAF6F0',
          200: '#F5EFEB',
          300: '#EDE4DB',
          400: '#DECFC1',
          500: '#C7B29E',
          900: '#1C1917',
        },
        saffron: {
          50: '#FFF7ED',
          100: '#FFEDD5',
          200: '#FED7AA',
          300: '#FDBA74',
          400: '#FB923C',
          500: '#EA580C',
          600: '#D9531E',
          700: '#C2410C',
          800: '#9A3412',
          900: '#7C2D12',
        },
        gold: {
          50: '#FFFBEB',
          100: '#FEF3C7',
          200: '#FDE68A',
          300: '#FCD34D',
          400: '#FBBF24',
          500: '#D97706',
          600: '#B45309',
          700: '#92400E',
          800: '#78350F',
          900: '#451A03',
        },
        sacred: {
          charcoal: '#181615',
          night: '#100E0D',
          ivory: '#FDFBF7',
          sand: '#EFEAE2',
          border: '#E2DBD2',
          card: '#FFFFFF',
          darkCard: '#1C1A18',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        sanskrit: ['"Noto Serif Devanagari"', 'Mangal', 'Georgia', 'serif'],
        hindi: ['"Noto Sans Devanagari"', 'system-ui', 'sans-serif'],
        telugu: ['"Noto Serif Telugu"', 'Gautami', 'serif'],
      },
      boxShadow: {
        subtle: '0 2px 10px rgba(0, 0, 0, 0.04)',
        card: '0 4px 20px -2px rgba(180, 83, 9, 0.06)',
        sacred: '0 8px 30px rgba(217, 83, 30, 0.12)',
      },
    },
  },
  plugins: [],
};
