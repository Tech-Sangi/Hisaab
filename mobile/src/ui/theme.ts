/*
 * Hisaab's colours, taken from the website (web/style.css) so the app and the site read as one product:
 * a mint ledger-paper background, forest-green ink and actions, and the lime "stamp" kept for one job only:
 * marking the money that has landed (the bill total and today's takings). Dark mode follows the site's.
 */
export type Palette = {
  paper: string; paper2: string; paper3: string; card: string; ink: string; ink2: string; muted: string;
  rule: string; rule2: string; forest: string; forestPressed: string; onForest: string; onForestMuted: string;
  stamp: string; onStamp: string; mint: string; success: string; successBg: string; error: string; errorBg: string;
  warning: string; warningBg: string; backdrop: string; chartSales: string; chartProfit: string;
};

export const light: Palette = {
  paper: '#ecf4e8', paper2: '#f4f8f1', paper3: '#e2eddc', card: '#ffffff', ink: '#163a2b', ink2: '#2d4e3f', muted: '#587063',
  rule: '#e3ecdf', rule2: '#cbdac5', forest: '#1f5f41', forestPressed: '#17503a', onForest: '#ffffff', onForestMuted: '#cfe5d6',
  stamp: '#c3ef4d', onStamp: '#163a2b', mint: '#e8f3e1', success: '#23794a', successBg: '#e0f2e4', error: '#c03a2b', errorBg: '#fdeceb',
  warning: '#8f6200', warningBg: '#fbf1d3', backdrop: '#0f2a1e80', chartSales: '#cfe3c7', chartProfit: '#1f5f41',
};

export const dark: Palette = {
  paper: '#0d1913', paper2: '#12211a', paper3: '#1a2d23', card: '#15261d', ink: '#e4efe7', ink2: '#c2d5c8', muted: '#94ab9c',
  rule: '#24392d', rule2: '#33503f', forest: '#2a7a54', forestPressed: '#246b4a', onForest: '#ffffff', onForestMuted: '#cfe5d6',
  stamp: '#c3ef4d', onStamp: '#163a2b', mint: '#1c3328', success: '#79d39a', successBg: '#173a26', error: '#ff8b7b', errorBg: '#3b1e1a',
  warning: '#eec15a', warningBg: '#3a3014', backdrop: '#000000a6', chartSales: '#2c4a39', chartProfit: '#5fb07f',
};

export const space = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 8, md: 12, lg: 18, pill: 999 } as const;

/* Plus Jakarta Sans for English and figures; Anek Devanagari when the app is in Nepali. */
export const fonts = {
  en: { regular: 'PlusJakartaSans_400Regular', medium: 'PlusJakartaSans_500Medium', semibold: 'PlusJakartaSans_600SemiBold', bold: 'PlusJakartaSans_700Bold', heavy: 'PlusJakartaSans_800ExtraBold' },
  ne: { regular: 'AnekDevanagari_400Regular', medium: 'AnekDevanagari_500Medium', semibold: 'AnekDevanagari_600SemiBold', bold: 'AnekDevanagari_700Bold', heavy: 'AnekDevanagari_800ExtraBold' },
} as const;

export const type = {
  display: { size: 28, line: 34 },
  title: { size: 21, line: 27 },
  heading: { size: 17, line: 23 },
  body: { size: 15, line: 21 },
  small: { size: 13, line: 18 },
  tiny: { size: 11.5, line: 15 },
} as const;
