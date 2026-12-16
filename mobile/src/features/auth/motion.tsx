import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Pressable, Platform } from 'react-native';
import { useSession } from '../../lib/session';
import { Txt } from '../../ui/kit';
import { space } from '../../ui/theme';

/*
 * Motion for the signed-out screens. Everything runs on the native driver (transform and opacity only), uses one
 * ease-out curve so the screens feel like one hand made them, and is skipped when the phone asks for reduced motion.
 */
export const easeOut = Easing.bezier(0.23, 1, 0.32, 1);
const native = Platform.OS !== 'web';

export function useReduceMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled().then(v => { if (live) setReduce(v); }).catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => { live = false; sub.remove(); };
  }, []);
  return reduce;
}

/* Items that rise into place one after another. Change `run` to play it again (a new step, say). */
export function useStagger(count: number, { delay = 0, step = 70, distance = 16, run = 0 }: { delay?: number; step?: number; distance?: number; run?: number | string } = {}) {
  const reduce = useReduceMotion();
  const [values] = useState(() => Array.from({ length: count }, () => new Animated.Value(0)));
  useEffect(() => {
    if (reduce) { values.forEach(v => v.setValue(1)); return; }
    values.forEach(v => v.setValue(0));
    const anim = Animated.sequence([Animated.delay(delay), Animated.stagger(step, values.map(v => Animated.timing(v, { toValue: 1, duration: 460, easing: easeOut, useNativeDriver: native })))]);
    anim.start();
    return () => anim.stop();
  }, [values, reduce, delay, step, run]);
  return values.map(v => ({ opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [distance, 0] }) }] }));
}

/* A short sideways shake, the way a till drawer refuses: played each time `trigger` goes up. */
export function useShake(trigger: number) {
  const reduce = useReduceMotion();
  const [x] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!trigger || reduce) return;
    const to = (v: number, d = 50) => Animated.timing(x, { toValue: v, duration: d, easing: Easing.linear, useNativeDriver: native });
    Animated.sequence([to(-10), to(9), to(-6), to(4), to(0, 70)]).start();
  }, [trigger, reduce, x]);
  return { transform: [{ translateX: x }] };
}

/* One value that runs 0 → 1 after `delay`, again whenever `run` changes. */
export function useReveal(delay = 0, duration = 520, run: number | string = 0) {
  const reduce = useReduceMotion();
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduce) { v.setValue(1); return; }
    v.setValue(0);
    const anim = Animated.timing(v, { toValue: 1, duration, delay, easing: easeOut, useNativeDriver: native });
    anim.start();
    return () => anim.stop();
  }, [v, reduce, delay, duration, run]);
  return v;
}

/* English / नेपाली switch, shown on every signed-out screen. */
export function LanguagePill({ onForest }: { onForest?: boolean }) {
  const { colors, language, setLanguage } = useSession();
  const fg = onForest ? colors.onForest : colors.link;
  const line = onForest ? 'rgba(255,255,255,0.45)' : colors.rule2;
  return <Pressable accessibilityRole="button" accessibilityLabel={language === 'en' ? 'नेपालीमा हेर्नुहोस्' : 'View in English'} onPress={() => setLanguage(language === 'en' ? 'ne' : 'en')} hitSlop={8}
    style={({ pressed }) => ({ minHeight: 44, paddingHorizontal: space.md, justifyContent: 'center', borderRadius: 22, borderWidth: 1, borderColor: line, backgroundColor: pressed ? (onForest ? 'rgba(255,255,255,0.14)' : colors.paper3) : 'transparent' })}>
    <Txt size="small" weight="semibold" color={fg}>{language === 'en' ? 'नेपाली' : 'English'}</Txt>
  </Pressable>;
}
