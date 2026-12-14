import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

/* The Hisaab mark from the website (public/hisaab.svg): a ledger page with binder rings and rising bars. */
export function Logo({ size = 40 }: { size?: number }) {
  return <Svg width={size} height={size} viewBox="0 0 64 64" accessibilityLabel="Hisaab">
    <Defs>
      <LinearGradient id="tile" x1="0" y1="0" x2="1" y2="1">
        <Stop offset="0" stopColor="#21452c"/>
        <Stop offset="1" stopColor="#112a1a"/>
      </LinearGradient>
    </Defs>
    <Rect width="64" height="64" rx="16" fill="url(#tile)"/>
    <Path d="M27 48.5h-9.5a4 4 0 0 1-4-4v-21a4 4 0 0 1 4-4h29a4 4 0 0 1 4 4v21a4 4 0 0 1-4 4h-.5" fill="none" stroke="#f3f0e4" strokeWidth={3.4} strokeLinecap="round" strokeLinejoin="round"/>
    <Path d="M13.5 28h37M13.5 35.5h10M13.5 42h8" fill="none" stroke="#f3f0e4" strokeWidth={3} strokeLinecap="round"/>
    <Rect x="21" y="13.5" width="4.4" height="10" rx="2.2" fill="#b5e33c"/>
    <Rect x="38.6" y="13.5" width="4.4" height="10" rx="2.2" fill="#b5e33c"/>
    <Rect x="29.8" y="40.5" width="4.4" height="8.5" rx="2.2" fill="#b5e33c"/>
    <Rect x="36.4" y="36" width="4.4" height="13" rx="2.2" fill="#b5e33c"/>
    <Rect x="43" y="31" width="4.4" height="18" rx="2.2" fill="#b5e33c"/>
  </Svg>;
}
