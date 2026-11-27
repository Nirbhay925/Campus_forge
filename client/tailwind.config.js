/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        gehu: {
          blue: '#0F2C59',
          gold: '#C5A880',
          dark: '#0B192C',
          light: '#F8F9FA',
          accent: '#1E3E62'
        }
      },
      fontSize: {
        '3xs': ['0.625rem', { lineHeight: '0.875rem' }]
      },
      boxShadow: {
        '2xs': '0 1px rgb(0 0 0 / 0.05)',
        'xs': '0 1px 2px 0 rgb(0 0 0 / 0.05)'
      },
      blur: {
        '2xs': '2px'
      },
      backdropBlur: {
        'xs': '2px'
      },
      borderWidth: {
        '3': '3px'
      },
      spacing: {
        '0.2': '0.05rem',
        '4.5': '1.125rem'
      }
    },
  },
  plugins: [],
}
