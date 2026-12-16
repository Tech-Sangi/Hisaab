import { Platform } from 'react-native';
/*
 * Hisaab's colours, taken from the website (web/style.css) so the app and the site read as one product:
 * a mint ledger-paper background, forest-green ink and actions, and the lime "stamp" kept for one job only:
 * marking the money that has landed (the bill total and today's takings). Dark mode follows the site's.
 */
export type Palette = {
  paper: string; paper2: string; paper3: string; card: string; ink: string; ink2: string; muted: string;
  rule: string; rule2: string; link: string; forest: string; forestPressed: string; onForest: string; onForestMuted: string;
  stamp: string; onStamp: string; mint: string; success: string; successBg: string; error: string; errorBg: string;
  warning: string; warningBg: string; backdrop: string; chartSales: string; chartProfit: string;
};

/* forest fills buttons and cards (white text on it); link is the green for text and icons on a plain
   surface. In dark mode they differ, because the button green is too dim to read as text (2.9:1 vs 7.7:1). */

/* Light: white surfaces on a pale ledger-paper ground. Surfaces carry no outline; the ground alone separates them. */
export const light: Palette = {
  paper: '#f2f6f0', paper2: '#f8faf6', paper3: '#e4ebe0', card: '#ffffff', ink: '#0f2a1e', ink2: '#38503f', muted: '#56695d',
  rule: '#e8eee5', rule2: '#d2ddce', link: '#1b5e3f', forest: '#1b5e3f', forestPressed: '#144a31', onForest: '#ffffff', onForestMuted: '#bfdccb',
  stamp: '#c3ef4d', onStamp: '#0f2a1e', mint: '#e5f0de', success: '#1e7a47', successBg: '#e1f3e6', error: '#b42318', errorBg: '#fdecea',
  warning: '#8a5a00', warningBg: '#fcf1d6', backdrop: '#0b1a1299', chartSales: '#cfe3c7', chartProfit: '#1b5e3f',
};

/* Dark: a neutral near-black with a green cast, so the phone's dark mode is readable at the counter at night.
   Contrast comes from lighter surfaces, not from coloured glows. */
export const dark: Palette = {
  paper: '#0b100d', paper2: '#111814', paper3: '#1c2620', card: '#151d18', ink: '#edf3ef', ink2: '#c4d2c8', muted: '#93a399',
  rule: '#1f2a23', rule2: '#2d3a32', link: '#74c795', forest: '#21704a', forestPressed: '#1a5c3c', onForest: '#ffffff', onForestMuted: '#cfe5d6',
  stamp: '#c3ef4d', onStamp: '#0f2a1e', mint: '#16241c', success: '#6fd39a', successBg: '#12301f', error: '#ff8a7a', errorBg: '#3a1a16',
  warning: '#f0c35c', warningBg: '#352b12', backdrop: '#000000b3', chartSales: '#2c4a39', chartProfit: '#5fb07f',
};

/*
 * Monogram tones for people (customers, suppliers). Muted inks a stationer might sell, so a long list of
 * names is easy to scan without any of them shouting. Picked from the name, so a person keeps their colour.
 */
export const avatarTones = {
  light: [['#dcebd8', '#1b5e3f'], ['#e3e6f3', '#33407a'], ['#f3e4d6', '#7a4a1f'], ['#e9dff0', '#5c3a76'], ['#dbeaea', '#1f5c60'], ['#f1e1e1', '#7a2e2e']],
  dark: [['#1d3326', '#9fd8b4'], ['#20253d', '#aab5ec'], ['#3a2b1d', '#e8c39d'], ['#2e2238', '#cfb0e6'], ['#18302f', '#9fd6d6'], ['#3a2020', '#eaa9a9']],
} as const;

export const space = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 8, md: 12, lg: 16, pill: 999 } as const;

/*
 * English uses the phone's own system font (SF Pro on iPhone, Roboto on Android). This is deliberate, not a
 * default: Apple's HIG recommends the system font because it carries Dynamic Type, Bold Text and optical sizing,
 * and it is what makes text read as native rather than as a web page. Weight comes from fontWeight.
 * Nepali keeps Anek Devanagari, whose files carry the weight in the family name.
 */
const system = Platform.select({ ios: 'System', android: 'sans-serif', default: 'system-ui' });
export const fonts = {
  en: { regular: system, medium: system, semibold: system, bold: system, heavy: system },
  ne: { regular: 'AnekDevanagari_400Regular', medium: 'AnekDevanagari_500Medium', semibold: 'AnekDevanagari_600SemiBold', bold: 'AnekDevanagari_700Bold', heavy: 'AnekDevanagari_800ExtraBold' },
} as const;
export const weights = { regular: '400', medium: '500', semibold: '600', bold: '700', heavy: '800' } as const;

/* Apple's text styles at the default size: Large Title 34/41, Title 1 28/34, Title 2 22/28, Headline and Body
   17/22, Subheadline 15/20, Footnote 13/18. hero is the money figure, a step above Large Title. */
export const type = {
  hero: { size: 40, line: 46 },
  display: { size: 28, line: 34 },
  title: { size: 22, line: 28 },
  heading: { size: 17, line: 22 },
  body: { size: 17, line: 22 },
  small: { size: 15, line: 20 },
  tiny: { size: 13, line: 18 },
} as const;
