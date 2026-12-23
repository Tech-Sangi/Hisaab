import { useRef, useState } from 'react';
import { Animated, Platform, Pressable, useWindowDimensions, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { setPref } from '../../lib/storage';
import { useSession } from '../../lib/session';
import { Button, Txt } from '../../ui/kit';
import { Perforation } from '../../ui/Perforation';
import { space } from '../../ui/theme';
import { LanguagePill } from '../auth/motion';
import { BillScene, OfflineScene, SCENE_H, SyncScene } from './scenes';

/* Set once the welcome pages have been seen or skipped on this phone; read by the root gate. */
export const ONBOARDED = 'onboarded';
const seen = new Set<() => void>();
export function onOnboarded(f: () => void) { seen.add(f); return () => { seen.delete(f); }; }

/*
 * First open on a phone: three pages that say what Hisaab does at the counter, swiped or stepped with Next.
 * Each page is a forest "cover" holding its picture, torn along the perforation onto the paper page with the
 * words, the same tear the bill strip and Home use. Skip is always there; the last page leads to sign-in.
 */
export function Welcome() {
  const { colors, t } = useSession();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [page, setPage] = useState(0);
  const [x] = useState(() => new Animated.Value(0));
  const scroller = useRef<{ scrollTo: (o: { x: number; animated: boolean }) => void } | null>(null);

  const pages = [
    { scene: BillScene, title: t('Make a bill at the counter', 'काउन्टरमै बिल बनाउनुहोस्'),
      body: t('Pick the items, take cash or QR, then print it or send it on WhatsApp. Stock and the books update by themselves.', 'सामान छान्नुहोस्, नगद वा QR लिनुहोस्, अनि प्रिन्ट गर्नुहोस् वा WhatsApp मा पठाउनुहोस्। मौज्दात र खाता आफैँ मिल्छ।') },
    { scene: SyncScene, title: t('The same books on the website', 'वेबसाइटमा पनि उही खाता'),
      body: t('A bill made on this phone shows on the Hisaab website straight away, for the owner, the accountant and the counter.', 'यो फोनमा बनेको बिल तुरुन्तै Hisaab वेबसाइटमा देखिन्छ, मालिक, लेखापाल र काउन्टर सबैलाई।') },
    { scene: OfflineScene, title: t('Keeps going when the internet drops', 'इन्टरनेट गए पनि काम रोकिँदैन'),
      body: t('Bills wait safely on the phone and send themselves when the signal comes back. Nothing is typed twice.', 'बिल फोनमै सुरक्षित पर्खन्छन् र नेटवर्क फर्केपछि आफैँ पठाइन्छन्। केही दोहोर्‍याएर लेख्नु पर्दैन।') },
  ];
  const last = page === pages.length - 1;
  // Short phones (640 dp and less) get a smaller drawing so the words and the buttons never overlap.
  const k = height < 720 ? 0.78 : 1;

  const finish = () => {
    setPref(ONBOARDED, '1').catch(() => undefined);
    seen.forEach(f => f());
    router.replace('/sign-in');
  };
  const go = (i: number) => {
    scroller.current?.scrollTo({ x: i * width, animated: true });
    setPage(i);
  };
  const onEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => setPage(Math.round(e.nativeEvent.contentOffset.x / width));

  return <View style={{ flex: 1, backgroundColor: colors.paper }}>
    <Animated.ScrollView ref={scroller as never} horizontal pagingEnabled showsHorizontalScrollIndicator={false} bounces={false}
      onMomentumScrollEnd={onEnd} scrollEventThrottle={16}
      onScroll={Animated.event([{ nativeEvent: { contentOffset: { x } } }], { useNativeDriver: Platform.OS !== 'web' })}>
      {pages.map((p, i) => {
        const Scene = p.scene;
        return <View key={i} style={{ width, flex: 1 }} accessibilityElementsHidden={i !== page} importantForAccessibility={i === page ? 'auto' : 'no-hide-descendants'}>
          <View style={{ backgroundColor: colors.forest, paddingTop: insets.top + (k < 1 ? 48 : 56), paddingBottom: k < 1 ? space.sm : space.xl, minHeight: k < 1 ? undefined : Math.min(height * 0.56, 520), justifyContent: 'center' }}>
            <View style={{ height: SCENE_H * k, justifyContent: 'center' }}><View style={{ transform: [{ scale: k }] }}><Scene active={i === page}/></View></View>
          </View>
          <View style={{ backgroundColor: colors.forest }}><Perforation hole={10}/></View>
          <View style={{ paddingHorizontal: space.xl, paddingTop: k < 1 ? space.lg : space.xl, gap: k < 1 ? space.sm : space.md, maxWidth: 560 }}>
            <Txt size={k < 1 ? 'title' : 'display'} weight="heavy" accessibilityRole="header">{p.title}</Txt>
            <Txt size={k < 1 ? 'small' : 'body'} color={colors.ink2}>{p.body}</Txt>
          </View>
        </View>;
      })}
    </Animated.ScrollView>

    <View pointerEvents="box-none" style={{ position: 'absolute', top: insets.top + space.sm, left: space.lg, right: space.lg, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
      <LanguagePill onForest/>
      {!last && <Pressable accessibilityRole="button" onPress={finish} hitSlop={8} testID="onboarding-skip"
        style={({ pressed }) => ({ minHeight: 44, paddingHorizontal: space.md, justifyContent: 'center', borderRadius: 22, backgroundColor: pressed ? 'rgba(255,255,255,0.14)' : 'transparent' })}>
        <Txt size="small" weight="semibold" color={colors.onForest}>{t('Skip', 'छोड्नुहोस्')}</Txt>
      </Pressable>}
    </View>

    <View style={{ paddingHorizontal: space.xl, paddingBottom: insets.bottom + space.lg, paddingTop: space.sm, gap: k < 1 ? space.md : space.lg }}>
      <Dots count={pages.length} x={x} width={width} page={page}/>
      <Button testID={last ? 'onboarding-sign-in' : 'onboarding-next'} title={last ? t('Get started', 'सुरु गर्नुहोस्') : t('Next', 'अर्को')} onPress={() => (last ? finish() : go(page + 1))}/>
    </View>
  </View>;
}

/* Where you are: the current dot stretches into a bar, following the finger while swiping. */
function Dots({ count, x, width, page }: { count: number; x: Animated.Value; width: number; page: number }) {
  const { colors, t } = useSession();
  return <View accessible accessibilityLabel={t(`Page ${page + 1} of ${count}`, `पृष्ठ ${page + 1}/${count}`)} style={{ flexDirection: 'row', justifyContent: 'center', gap: space.lg, height: 8 }}>
    {Array.from({ length: count }, (_, i) => {
      const range = [(i - 1) * width, i * width, (i + 1) * width];
      return <Animated.View key={i} style={{ height: 8, width: 8, borderRadius: 4, backgroundColor: colors.forest,
        opacity: width ? x.interpolate({ inputRange: range, outputRange: [0.25, 1, 0.25], extrapolate: 'clamp' }) : (i === page ? 1 : 0.25),
        transform: [{ scaleX: width ? x.interpolate({ inputRange: range, outputRange: [1, 3, 1], extrapolate: 'clamp' }) : 1 }] }}/>;
    })}
  </View>;
}
