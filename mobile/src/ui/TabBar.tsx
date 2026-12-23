import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { Animated, Keyboard, Platform, Pressable, View } from 'react-native';
import type { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Boxes, Ellipsis, FileText, House, Plus, type LucideIcon } from 'lucide-react-native';
import { useSession } from '../lib/session';
import { useReduceMotion, easeOut } from '../features/auth/motion';
import { NewSheet } from './NewSheet';
import { Txt } from './kit';
import { radius, space } from './theme';

type BarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

const BAR = 64;
const GAP = space.sm;

export { TabInsetProvider, useTabInset } from './tabInset';

export function useTabBarSpace() {
  const insets = useSafeAreaInsets();
  return BAR + GAP + Math.max(insets.bottom, space.md) + space.sm;
}

const icons: Record<string, LucideIcon> = { '(home)': House, bills: FileText, stock: Boxes, more: Ellipsis };

/*
 * The tab bar floats on the page as a paper slip with the sale button beside it, instead of a full-width strip.
 * Why it floats (the brief asked for it, and it suits the counter): the page runs to the bottom edge, the four
 * places sit in one thumb-reach band, and "New sale", the thing done fifty times a day, is a separate round
 * button so the bar itself only navigates. The current tab is marked by a mint chip that slides to it.
 * Hidden while the keyboard is up so it never sits over a field.
 */
export function FloatingTabBar({ state, descriptors, emitter, navigateToTab }: BarProps) {
  const { colors, t, me, scheme } = useSession();
  const insets = useSafeAreaInsets();
  const reduce = useReduceMotion();
  const [width, setWidth] = useState(0);
  const [keyboard, setKeyboard] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  const [x] = useState(() => new Animated.Value(0));
  const count = state.routes.length;
  const slot = width / Math.max(count, 1);

  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setKeyboard(true));
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setKeyboard(false));
    return () => { show.remove(); hide.remove(); };
  }, []);

  const placed = useRef(false);
  useEffect(() => {
    if (!slot) return;
    const to = state.index * slot;
    // The first time the bar is measured the chip jumps into place; after that it slides.
    if (reduce || !placed.current) { placed.current = true; x.stopAnimation(); x.setValue(to); return; }
    Animated.spring(x, { toValue: to, useNativeDriver: Platform.OS !== 'web', damping: 18, stiffness: 220, mass: 0.8 }).start();
  }, [state.index, slot, reduce, x]);

  if (keyboard) return null;
  const canCreate = !!me && me.role !== 'Viewer' && me.document_kinds.length > 0;
  const dark = scheme === 'dark';
  // In dark mode a shadow doesn't read, so the bar sits on a lighter surface with an edge instead.
  const shadow = dark
    ? { borderWidth: 1, borderColor: '#3a4a40', shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 10 }
    : { shadowColor: '#0b1a12', shadowOpacity: 0.12, shadowRadius: 18, shadowOffset: { width: 0, height: 6 }, elevation: 8 };

  return <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: space.lg, paddingBottom: Math.max(insets.bottom, space.md), flexDirection: 'row', alignItems: 'center', gap: GAP }}>
    <View accessibilityRole="tablist" onLayout={e => setWidth(e.nativeEvent.layout.width - space.xs * 2)}
      style={[{ flex: 1, height: BAR, borderRadius: BAR / 2, borderCurve: 'continuous', backgroundColor: dark ? '#22302a' : colors.card, flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.xs }, shadow]}>
      {slot > 0 && <Animated.View pointerEvents="none" style={{ position: 'absolute', left: space.xs, top: space.xs + 2, bottom: space.xs + 2, width: slot, borderRadius: radius.pill, backgroundColor: dark ? '#355043' : colors.mint, transform: [{ translateX: x }] }}/>}
      {state.routes.map((route, i) => {
        const focused = state.index === i;
        const { options } = descriptors[route.key];
        const label = typeof options.title === 'string' ? options.title : route.name;
        const Icon = icons[route.name] ?? Ellipsis;
        // The stack inside a tab listens for tabPress, so tapping the current tab again goes back to its top.
        const press = () => {
          const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!focused && !event.defaultPrevented) {
            Haptics.selectionAsync().catch(() => undefined);
            navigateToTab(route.key);
          }
        };
        return <Pressable key={route.key} accessibilityRole="tab" accessibilityState={{ selected: focused }} accessibilityLabel={label} testID={`tab-${route.name}`} onPress={press}
          style={{ flex: 1, height: BAR - space.sm, alignItems: 'center', justifyContent: 'center', gap: 2 }}>
          <Icon size={22} color={focused ? colors.link : colors.muted} strokeWidth={focused ? 2.4 : 2}/>
          <Txt size="tiny" weight={focused ? 'bold' : 'medium'} color={focused ? colors.ink : colors.muted} numberOfLines={1}>{label}</Txt>
        </Pressable>;
      })}
    </View>
    {canCreate && <NewButton onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined); setNewOpen(true); }} label={t('New entry: sale, payment, purchase or expense', 'नयाँ: बिक्री, भुक्तानी, खरिद वा खर्च')} shadow={shadow}/>}
    {canCreate && <NewSheet visible={newOpen} onClose={() => setNewOpen(false)}/>}
  </View>;
}

/* The round forest button. It presses down a little, the way a rubber stamp gives under the hand. */
function NewButton({ onPress, label, shadow }: { onPress: () => void; label: string; shadow: object }) {
  const { colors } = useSession();
  const reduce = useReduceMotion();
  const [s] = useState(() => new Animated.Value(1));
  const to = (v: number) => { if (!reduce) Animated.timing(s, { toValue: v, duration: 140, easing: easeOut, useNativeDriver: Platform.OS !== 'web' }).start(); };
  return <Animated.View style={[{ width: BAR, height: BAR, borderRadius: BAR / 2, transform: [{ scale: s }] }, shadow]}>
    <Pressable accessibilityRole="button" accessibilityLabel={label} testID="tab-new" onPress={onPress} onPressIn={() => to(0.92)} onPressOut={() => to(1)}
      android_ripple={{ color: 'rgba(255,255,255,0.25)', borderless: false, radius: BAR / 2 }}
      style={({ pressed }) => ({ flex: 1, borderRadius: BAR / 2, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? colors.forestPressed : colors.forest })}>
      <Plus size={28} color={colors.onForest} strokeWidth={2.4}/>
    </Pressable>
  </Animated.View>;
}
