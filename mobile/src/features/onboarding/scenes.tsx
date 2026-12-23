import { useEffect, useState } from 'react';
import { Animated, Easing, Platform, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import Svg, { Path } from 'react-native-svg';
import { Check, Wifi, WifiOff } from 'lucide-react-native';
import { useSession } from '../../lib/session';
import { Txt } from '../../ui/kit';
import { space } from '../../ui/theme';
import { easeOut, useReduceMotion } from '../auth/motion';

/*
 * The three onboarding pictures, drawn from the counter rather than from stock art: a bill slip with its
 * tear edge, the PAID stamp, a phone next to the website's ledger, and a pile of bills waiting for signal.
 * Each plays once when its page comes into view (`active`), on the native driver, and shows its last frame
 * straight away when the phone asks for reduced motion. The cover behind them is forest green.
 */

const native = Platform.OS !== 'web';
const CREAM = '#f3f0e4';
const INK = '#0f2a1e';
const LIME = '#c3ef4d';
export const SCENE_H = 236;

/* A value that runs 0 → 1 with a delay each time the page becomes active; held at 1 when motion is reduced. */
function useBeat(active: boolean, delay: number, duration = 420, easing = easeOut) {
  const reduce = useReduceMotion();
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduce) { v.setValue(1); return; }
    if (!active) { v.setValue(0); return; }
    const a = Animated.timing(v, { toValue: 1, duration, delay, easing, useNativeDriver: native });
    a.start();
    return () => a.stop();
  }, [active, reduce, v, delay, duration, easing]);
  return v;
}

const rise = (v: Animated.Value, by = 14) => ({ opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [by, 0] }) }] });

/* The tear line along the bottom of a slip: small half-circles bitten out of the paper. */
function TearEdge({ width, color }: { width: number; color: string }) {
  const r = 5, n = Math.floor(width / (r * 2.6));
  const step = width / n;
  let d = `M0 0 H${width} V${r} `;
  for (let i = n - 1; i >= 0; i--) d += `L${i * step + step / 2 + r} ${r} A${r} ${r} 0 0 0 ${i * step + step / 2 - r} ${r} `;
  d += 'L0 ' + r + ' Z';
  return <Svg width={width} height={r} viewBox={`0 0 ${width} ${r}`}><Path d={d} fill={color}/></Svg>;
}

/* Page 1: a bill slip fills in line by line, the total lands, then the lime PAID stamp. */
export function BillScene({ active }: { active: boolean }) {
  const { t } = useSession();
  const reduce = useReduceMotion();
  const slip = useBeat(active, 80, 520);
  const l1 = useBeat(active, 420), l2 = useBeat(active, 560), l3 = useBeat(active, 700);
  const total = useBeat(active, 900);
  const stamp = useBeat(active, 1250, 260, Easing.out(Easing.back(2.2)));
  useEffect(() => {
    if (!active || reduce) return;
    const id = setTimeout(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined), 1430);
    return () => clearTimeout(id);
  }, [active, reduce]);
  const W = 210;
  const lines: [string, string, Animated.Value][] = [
    [t('Basmati rice, 5 kg', 'बासमती चामल, ५ केजी'), '1,250', l1],
    [t('Mustard oil, 1 L', 'तोरीको तेल, १ लिटर'), '340', l2],
    [t('Wai Wai, 10 packs', 'वाइवाइ, १० प्याकेट'), '250', l3],
  ];
  return <View style={{ height: SCENE_H, alignItems: 'center', justifyContent: 'center' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <Animated.View style={[{ width: W }, rise(slip, 40)]}>
      <View style={{ backgroundColor: CREAM, borderTopLeftRadius: 6, borderTopRightRadius: 6, padding: space.md, gap: 6 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Txt size="tiny" weight="bold" color={INK}>{t('Ram Kirana Pasal', 'राम किराना पसल')}</Txt>
          <Txt size="tiny" numeric color="#56695d">#0142</Txt>
        </View>
        <View style={{ height: 1, backgroundColor: '#d2ddce', marginVertical: 2 }}/>
        {lines.map(([name, amount, v]) => <Animated.View key={amount} style={[{ flexDirection: 'row', justifyContent: 'space-between' }, rise(v, 6)]}>
          <Txt size="tiny" color={INK} numberOfLines={1} style={{ flex: 1 }}>{name}</Txt>
          <Txt size="tiny" numeric color={INK}>{amount}</Txt>
        </Animated.View>)}
        <View style={{ height: 1, backgroundColor: '#d2ddce', marginVertical: 2 }}/>
        <Animated.View style={[{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }, rise(total, 6)]}>
          <Txt size="small" weight="heavy" color={INK}>{t('Total', 'जम्मा')}</Txt>
          <Txt size="heading" weight="heavy" numeric color={INK}>Rs 1,840</Txt>
        </Animated.View>
      </View>
      <TearEdge width={W} color={CREAM}/>
      <Animated.View style={{ position: 'absolute', right: -22, top: 58, opacity: stamp,
        transform: [{ rotate: '-9deg' }, { scale: stamp.interpolate({ inputRange: [0, 1], outputRange: [2, 1] }) }] }}>
        <View style={{ backgroundColor: LIME, borderRadius: 6, borderWidth: 2, borderColor: INK, paddingHorizontal: space.md, paddingVertical: 3 }}>
          <Txt weight="heavy" color={INK} style={{ letterSpacing: 1.5 }}>{t('PAID', 'भुक्तानी भयो')}</Txt>
        </View>
      </Animated.View>
    </Animated.View>
  </View>;
}

/* Page 2: a bill leaves the phone and lands as a new row in the website's ledger. */
export function SyncScene({ active }: { active: boolean }) {
  const { t } = useSession();
  const phone = useBeat(active, 60, 460);
  const page = useBeat(active, 200, 460);
  const travel = useBeat(active, 760, 820, Easing.inOut(Easing.cubic));
  const row = useBeat(active, 1500, 380);
  const rows: [string, string][] = [['0140', '2,300'], ['0141', '615']];
  return <View style={{ height: SCENE_H, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 28 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <Animated.View style={[{ width: 86, height: 160, borderRadius: 16, borderWidth: 3, borderColor: CREAM, padding: 8, gap: 6 }, rise(phone, 20)]}>
      <View style={{ alignSelf: 'center', width: 26, height: 4, borderRadius: 2, backgroundColor: CREAM, opacity: 0.6 }}/>
      <View style={{ backgroundColor: CREAM, borderRadius: 6, padding: 6, gap: 2 }}>
        <Txt size="tiny" numeric weight="bold" color={INK}>#0142</Txt>
        <Txt size="tiny" numeric color={INK}>1,840</Txt>
      </View>
      <View style={{ height: 6, borderRadius: 3, backgroundColor: CREAM, opacity: 0.35, width: '80%' }}/>
      <View style={{ height: 6, borderRadius: 3, backgroundColor: CREAM, opacity: 0.35, width: '60%' }}/>
    </Animated.View>
    <View style={{ position: 'absolute', top: SCENE_H / 2 - 40, left: 0, right: 0, alignItems: 'center' }} pointerEvents="none">
      <Svg width={120} height={30}><Path d="M4 26 Q60 -8 116 26" stroke={CREAM} strokeOpacity={0.45} strokeWidth={2} strokeDasharray="4 6" fill="none"/></Svg>
    </View>
    <Animated.View pointerEvents="none" style={{ position: 'absolute', top: SCENE_H / 2 - 44, left: '50%', marginLeft: -11, opacity: travel.interpolate({ inputRange: [0, 0.1, 0.9, 1], outputRange: [0, 1, 1, 0] }),
      transform: [{ translateX: travel.interpolate({ inputRange: [0, 1], outputRange: [-56, 56] }) }, { translateY: travel.interpolate({ inputRange: [0, 0.5, 1], outputRange: [14, -4, 14] }) }] }}>
      <View style={{ width: 22, height: 26, borderRadius: 3, backgroundColor: LIME, borderWidth: 1.5, borderColor: INK }}/>
    </Animated.View>
    <Animated.View style={[{ width: 150, borderRadius: 10, backgroundColor: CREAM, overflow: 'hidden' }, rise(page, 20)]}>
      <View style={{ flexDirection: 'row', gap: 4, padding: 6, backgroundColor: '#e4ebe0' }}>
        {[0, 1, 2].map(i => <View key={i} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: '#b9c7b5' }}/>)}
      </View>
      <View style={{ padding: 8, gap: 5 }}>
        <Txt size="tiny" weight="bold" color={INK}>{t('Sales', 'बिक्री')}</Txt>
        {rows.map(([n, a]) => <View key={n} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Txt size="tiny" numeric color="#38503f">#{n}</Txt><Txt size="tiny" numeric color="#38503f">{a}</Txt>
        </View>)}
        <Animated.View style={{ flexDirection: 'row', justifyContent: 'space-between', backgroundColor: '#e5f0de', marginHorizontal: -4, paddingHorizontal: 4, borderRadius: 4, opacity: row,
          transform: [{ scaleY: row.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }] }}>
          <Txt size="tiny" numeric weight="bold" color={INK}>#0142</Txt><Txt size="tiny" numeric weight="bold" color={INK}>1,840</Txt>
        </Animated.View>
      </View>
    </Animated.View>
  </View>;
}

/* Page 3: three bills wait on a phone with no signal; the signal comes back and they go, leaving a tick. */
export function OfflineScene({ active }: { active: boolean }) {
  const { t } = useSession();
  const stack = useBeat(active, 60, 460);
  const online = useBeat(active, 1100, 300);
  const send = [useBeat(active, 1350, 420), useBeat(active, 1470, 420), useBeat(active, 1590, 420)];
  const done = useBeat(active, 1950, 360, Easing.out(Easing.back(2)));
  return <View style={{ height: SCENE_H, alignItems: 'center', justifyContent: 'center' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <Animated.View style={[{ width: 124, height: 204, borderRadius: 22, borderWidth: 3, borderColor: CREAM, padding: 12, alignItems: 'center' }, rise(stack, 20)]}>
      <View style={{ alignSelf: 'stretch', flexDirection: 'row', justifyContent: 'flex-end', height: 22 }}>
        <Animated.View style={{ position: 'absolute', right: 0, opacity: online.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }}><WifiOff size={18} color={CREAM}/></Animated.View>
        <Animated.View style={{ position: 'absolute', right: 0, opacity: online }}><Wifi size={18} color={LIME}/></Animated.View>
      </View>
      <View style={{ flex: 1, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' }}>
        {[2, 1, 0].map(i => <Animated.View key={i} style={{ position: 'absolute', width: 96, height: 58, borderRadius: 6, backgroundColor: CREAM, padding: 8, gap: 4,
          opacity: send[i].interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
          transform: [{ translateY: i * -9 }, { rotate: `${(i - 1) * 4}deg` }, { translateY: send[i].interpolate({ inputRange: [0, 1], outputRange: [0, -90] }) }] }}>
          <View style={{ height: 5, width: '70%', borderRadius: 3, backgroundColor: '#b9c7b5' }}/>
          <View style={{ height: 5, width: '45%', borderRadius: 3, backgroundColor: '#d2ddce' }}/>
          <View style={{ height: 5, width: '55%', borderRadius: 3, backgroundColor: '#d2ddce' }}/>
        </Animated.View>)}
        <Animated.View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: LIME, alignItems: 'center', justifyContent: 'center', opacity: done,
          transform: [{ scale: done.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }) }] }}>
          <Check size={30} color={INK} strokeWidth={3}/>
        </Animated.View>
      </View>
      <Animated.View style={{ opacity: online.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }}>
        <Txt size="tiny" weight="semibold" color={CREAM}>{t('3 bills waiting', '३ बिल पर्खिरहेका')}</Txt>
      </Animated.View>
    </Animated.View>
  </View>;
}
