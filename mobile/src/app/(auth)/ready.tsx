import { useEffect } from 'react';
import { Animated, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Check } from 'lucide-react-native';
import { useSession } from '../../lib/session';
import { Button, Txt } from '../../ui/kit';
import { space } from '../../ui/theme';
import { useReduceMotion, useReveal, useStagger } from '../../features/auth/motion';

/*
 * Shown once, right after a company is created on this phone: the new books get their first stamp. One success
 * haptic as the stamp lands. Continuing clears the flag, and the root gate moves on to Home.
 */
export default function Ready() {
  const { me, t, colors, clearFresh } = useSession();
  const insets = useSafeAreaInsets();
  const reduce = useReduceMotion();
  const badge = useReveal(150, 560);
  const stamp = useReveal(650, 300);
  const items = useStagger(3, { delay: 900, step: 90 });
  useEffect(() => {
    const id = setTimeout(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined), reduce ? 0 : 850);
    return () => clearTimeout(id);
  }, [reduce]);
  const company = me?.company.name ?? '';
  return <View style={{ flex: 1, backgroundColor: colors.paper, paddingTop: insets.top + space.xxl, paddingBottom: insets.bottom + space.xl, paddingHorizontal: space.xl }}>
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.xl }}>
      <Animated.View style={{ width: 112, height: 112, borderRadius: 56, backgroundColor: colors.forest, alignItems: 'center', justifyContent: 'center', opacity: badge,
        transform: [{ scale: badge.interpolate({ inputRange: [0, 0.7, 1], outputRange: [0.4, 1.08, 1] }) }] }}>
        <Check color={colors.stamp} size={56} strokeWidth={3}/>
      </Animated.View>
      <Animated.View style={{ opacity: stamp, transform: [{ rotate: '-8deg' }, { scale: stamp.interpolate({ inputRange: [0, 1], outputRange: [1.8, 1] }) }],
        borderWidth: 2.5, borderColor: colors.success, borderRadius: 6, paddingHorizontal: space.md, paddingVertical: 2 }}>
        <Txt weight="heavy" color={colors.success} style={{ letterSpacing: 2 }}>{t('BOOKS OPEN', 'खाता खुल्यो')}</Txt>
      </Animated.View>
      <Animated.View style={[{ gap: space.sm, alignItems: 'center' }, items[0]]}>
        <Txt size="display" weight="heavy" center accessibilityRole="header">{t(`${company} is ready`, `${company} तयार छ`)}</Txt>
        <Txt color={colors.muted} center>{t('You are the Owner. Make your first bill now, and add billing and accounts staff from Settings → Team when you need them.', 'तपाईं मालिक हुनुहुन्छ। अहिले पहिलो बिल बनाउनुहोस्, र चाहिँदा सेटिङ → टिमबाट बिलिङ र लेखा कर्मचारी थप्नुहोस्।')}</Txt>
      </Animated.View>
    </View>
    <Animated.View style={items[2]}>
      <Button title={t('Open my books', 'मेरो खाता खोल्नुहोस्')} onPress={clearFresh}/>
    </Animated.View>
  </View>;
}
