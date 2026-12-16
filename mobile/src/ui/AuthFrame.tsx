import { useEffect, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSession } from '../lib/session';
import { Logo } from './Logo';
import { Txt } from './kit';
import { Perforation, useLightStatusBar } from './Perforation';
import { space } from './theme';

/*
 * The signed-out screens open like a bill book: a forest-green cover at the top with the Hisaab mark, torn along
 * the perforated edge into the paper page that holds the form. On sign-in the cover carries a sample counter
 * bill that gets stamped PAID, which says what the app does before anyone reads a word. Sign-up and the password
 * screens keep the cover short so the form stays above the keyboard.
 */
export function AuthFrame({ title, lede, children, bill }: { title: string; lede?: string; children: ReactNode; bill?: boolean }) {
  const { colors, language, setLanguage } = useSession();
  const insets = useSafeAreaInsets();
  useLightStatusBar();
  return <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.paper }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, paddingBottom: insets.bottom + space.xl }}>
      <View style={{ backgroundColor: colors.forest, paddingTop: insets.top + space.md }}>
        <View style={{ paddingHorizontal: space.xl, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <Logo size={36}/>
            <Txt size="title" weight="heavy" color={colors.onForest}>Hisaab</Txt>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={language === 'en' ? 'नेपालीमा हेर्नुहोस्' : 'View in English'} onPress={() => setLanguage(language === 'en' ? 'ne' : 'en')} hitSlop={8}
            style={({ pressed }) => ({ minHeight: 44, paddingHorizontal: space.md, justifyContent: 'center', borderRadius: 22, borderWidth: 1, borderColor: 'rgba(255,255,255,0.45)', backgroundColor: pressed ? 'rgba(255,255,255,0.14)' : 'transparent' })}>
            <Txt size="small" weight="semibold" color={colors.onForest}>{language === 'en' ? 'नेपाली' : 'English'}</Txt>
          </Pressable>
        </View>
        {bill ? <SampleBill/> : <View style={{ height: space.xl }}/>}
        <Perforation/>
      </View>
      <View style={{ paddingHorizontal: space.xl, paddingTop: space.xl, gap: space.xl }}>
        <View style={{ gap: space.sm }}>
          <Txt size="display" weight="heavy" accessibilityRole="header">{title}</Txt>
          {lede ? <Txt color={colors.muted}>{lede}</Txt> : null}
        </View>
        <View style={{ gap: space.lg }}>{children}</View>
      </View>
    </ScrollView>
  </KeyboardAvoidingView>;
}

/*
 * A small paper bill from a kirana counter, slightly askew as if just torn off. The items and amounts are an
 * illustration (labelled as such for screen readers), so they are fixed text and never real data.
 */
function SampleBill() {
  const { t } = useSession();
  const ink = '#0f2a1e', faint = '#5b6e61', rule = '#d9e2d4';
  const rows: [string, string][] = [
    [t('Basmati rice 5 kg × 2', 'बासमती चामल ५ केजी × २'), '2,400'],
    [t('Mustard oil 1 L × 3', 'तोरीको तेल १ लि × ३'), '870'],
    [t('Masoor dal 1 kg', 'मसुरो दाल १ केजी'), '185'],
  ];
  const [stamp] = useState(() => new Animated.Value(0));
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled().then(reduce => {
      if (!live) return;
      if (reduce) { stamp.setValue(1); return; }
      Animated.timing(stamp, { toValue: 1, duration: 280, delay: 450, easing: Easing.bezier(0.23, 1, 0.32, 1), useNativeDriver: true }).start();
    }).catch(() => stamp.setValue(1));
    return () => { live = false; };
  }, [stamp]);
  const scale = stamp.interpolate({ inputRange: [0, 1], outputRange: [1.5, 1] });
  return <View accessible accessibilityLabel={t('Example of a bill marked paid', 'भुक्तानी भएको बिलको उदाहरण')}
    style={{ alignItems: 'center', paddingTop: space.xl, paddingBottom: space.xxl, paddingHorizontal: space.xl }}>
    <View style={{ width: '100%', maxWidth: 320, backgroundColor: '#fbfcf8', borderRadius: 6, padding: space.lg, gap: space.sm, transform: [{ rotate: '-2.5deg' }],
      shadowColor: '#06140d', shadowOpacity: 0.28, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 8 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <Txt weight="bold" color={ink}>{t('Sharma Kirana Pasal', 'शर्मा किराना पसल')}</Txt>
        <Txt size="tiny" numeric color={faint}>INV-0142</Txt>
      </View>
      <View style={{ height: 1, backgroundColor: rule }}/>
      {rows.map(([item, amount]) => <View key={item} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md }}>
        <Txt size="small" color={faint} numberOfLines={1} style={{ flex: 1 }}>{item}</Txt>
        <Txt size="small" numeric weight="semibold" color={ink}>{amount}</Txt>
      </View>)}
      <View style={{ height: 1, backgroundColor: rule, marginTop: space.xs }}/>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Txt size="small" weight="semibold" color={ink}>{t('Total', 'जम्मा')}</Txt>
        <View style={{ backgroundColor: '#c3ef4d', borderRadius: 5, paddingHorizontal: space.sm, paddingVertical: 1, transform: [{ rotate: '-1.5deg' }] }}>
          <Txt weight="heavy" numeric color={ink}>Rs. 3,455</Txt>
        </View>
      </View>
      <Animated.View style={{ position: 'absolute', left: '36%', bottom: space.md, opacity: stamp, transform: [{ rotate: '-12deg' }, { scale }],
        borderWidth: 2.5, borderColor: '#1e7a47', borderRadius: 6, paddingHorizontal: space.sm, paddingVertical: 1, backgroundColor: 'rgba(251,252,248,0.6)' }}>
        <Txt weight="heavy" color="#1e7a47" style={{ letterSpacing: 2 }}>{t('PAID', 'भुक्तानी भयो')}</Txt>
      </Animated.View>
    </View>
  </View>;
}
