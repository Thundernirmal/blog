// @ts-check
import { defineEcConfig } from 'astro-expressive-code';

export default defineEcConfig({
  // Latte first so it is the default; the site's data-theme attribute selects a flavour, and
  // without one (no JavaScript yet) the dark-mode media query picks Mocha.
  themes: ['catppuccin-latte', 'catppuccin-mocha'],
  themeCssSelector: (theme) => `[data-theme="${theme.name.replace('catppuccin-', '')}"]`,
  useDarkModeMediaQuery: true,
  defaultLocale: 'en-US',
  // A wrapped command continues two columns in, so it never reads as the next one.
  defaultProps: { wrap: true, hangingIndent: 2 },
  // In the page itself: the router does not wait for a stylesheet inside the text, so a followed section
  // link would scroll first and the code blocks would then grow and push the section away.
  emitExternalStylesheet: false,
  styleOverrides: {
    borderRadius: '0',
    codeFontFamily: 'var(--font-mono)',
    codeFontSize: '0.875rem',
    codeLineHeight: '1.7',
    borderColor: 'var(--border)',
    frames: {
      shadowColor: 'transparent',
    },
  },
});
