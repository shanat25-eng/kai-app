/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        // צבע מותג/פעולה מרכזי — Dark Teal #0F766E
        brand: {
          50: '#f0fdfa',
          100: '#ccfbf1',
          200: '#99f6e4',
          500: '#14b8a6',
          600: '#0f766e',
          700: '#115e59',
          900: '#134e4a',
        },
        // צבע סטטוס "מאושר" — מחובר ישירות ל-Audit Trail (generated -> reviewed -> approved)
        success: {
          50: '#ecfdf5',
          100: '#d1fae5',
          200: '#a7f3d0',
          500: '#10b981',
          600: '#059669',
          700: '#047857',
        },
        // צבע פונקציונלי לאזהרות (בעיקר באנר הפרטיות) — מכוון שלא יתבלבל עם success
        caution: {
          50: '#fffbeb',
          100: '#fef3c7',
          200: '#fde68a',
          500: '#f59e0b',
          600: '#d97706',
          700: '#b45309',
        },
      },
      fontFamily: {
        sans: ['Heebo', 'system-ui', 'sans-serif'],
        heading: ['"Varela Round"', 'Heebo', 'system-ui', 'sans-serif'],
      },
      fontSize: {
        xs:   ['13px', { lineHeight: '20px' }],
        sm:   ['16px', { lineHeight: '26px' }],
        base: ['18px', { lineHeight: '28px' }],
        lg:   ['20px', { lineHeight: '30px' }],
        xl:   ['22px', { lineHeight: '32px' }],
        '2xl': ['26px', { lineHeight: '36px' }],
        '3xl': ['30px', { lineHeight: '40px' }],
      },
    },
  },
  plugins: [],
}
