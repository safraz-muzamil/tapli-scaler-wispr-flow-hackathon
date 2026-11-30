import animate from 'tailwindcss-animate'

/** Tapli tokens merged from brand/tailwind.snippet.js + PRD semantic colors. */
export default {
  future: { hoverOnlyWhenSupported: true }, // hover colours only where there is a mouse, so nothing stays highlighted after a tap
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        tapli: { blue: '#2547E8', navy: '#0B1B4D', amber: '#F59E0B', white: '#FFFFFF' },
        blue: { 50: '#F2F4FE', 100: '#DFE4FC', 200: '#BAC5F8', 300: '#95A5F4', 400: '#7086F0', 500: '#4A66EC', 600: '#2547E8', 700: '#1C36B0', 800: '#132579', 900: '#0A1441' },
        navy: { 50: '#F0F1F4', 100: '#E3E5EA', 200: '#C8CBD7', 300: '#ADB2C3', 400: '#9299AF', 500: '#77809C', 600: '#5C6788', 700: '#414D74', 800: '#263461', 900: '#0B1B4D' },
        amber: { 50: '#FEF9F0', 100: '#FDEFD7', 200: '#FBDBA4', 300: '#F9C771', 400: '#F7B23E', 500: '#F59E0B', 600: '#C98209', 700: '#9D6507', 800: '#714905', 900: '#452C03' },
        ink: { 50: '#F5F7FC', 100: '#EBEEF7', 200: '#DCE1EE', 300: '#C3CADB', 400: '#9AA3BB', 500: '#6C7694', 600: '#4F5876', 700: '#373F5A', 800: '#222845', 900: '#0B1B4D' },
        surface: { DEFAULT: '#F5F7FC', 2: '#EBEEF7' },
        muted: '#4F5876',
        'primary-soft': '#E8ECFD',
        success: '#0F7B4A',
        warning: '#B45309',
        error: '#C42B2B',
        wa: '#25D366',
      },
      fontFamily: { brand: ['Outfit', 'Poppins', 'Noto Sans Devanagari', 'Noto Sans Tamil', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'] },
      // Sizes come from CSS variables (src/index.css): a smaller, tighter scale on phones, the full scale from 640px up.
      fontSize: {
        xs: ['var(--fs-xs)', 'var(--lh-xs)'], sm: ['var(--fs-sm)', 'var(--lh-sm)'], base: ['var(--fs-base)', 'var(--lh-base)'], md: ['var(--fs-md)', 'var(--lh-md)'],
        lg: ['var(--fs-lg)', 'var(--lh-lg)'], xl: ['var(--fs-xl)', 'var(--lh-xl)'], '2xl': ['var(--fs-2xl)', 'var(--lh-2xl)'],
        // the six names the design uses
        caption: ['var(--fs-xs)', 'var(--lh-xs)'], 'body-sm': ['var(--fs-sm)', 'var(--lh-sm)'], body: ['var(--fs-md)', 'var(--lh-md)'],
        title: ['var(--fs-lg)', 'var(--lh-lg)'], heading: ['var(--fs-xl)', 'var(--lh-xl)'], display: ['var(--fs-2xl)', 'var(--lh-2xl)'],
      },
      borderRadius: { xs: '6px', sm: '10px', md: '14px', lg: '22px', xl: '32px', icon: '22.66%' },
      boxShadow: {
        sm: '0 1px 3px rgba(11,27,77,.05)',
        DEFAULT: '0 6px 24px rgba(11,27,77,.10)',
        lg: '0 12px 40px rgba(11,27,77,.15)',
      },
      transitionTimingFunction: { tap: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      keyframes: {
        'slide-in-right': { from: { transform: 'translateX(100%)' }, to: { transform: 'translateX(0)' } },
        'slide-out-right': { from: { transform: 'translateX(0)' }, to: { transform: 'translateX(100%)' } },
      },
      animation: {
        'slide-in-right': 'slide-in-right 250ms cubic-bezier(0.22,1,0.36,1)',
        'slide-out-right': 'slide-out-right 200ms cubic-bezier(0.22,1,0.36,1)',
      },
    },
  },
  plugins: [animate],
}
