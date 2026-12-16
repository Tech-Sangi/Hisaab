import { useState } from 'react';
import { Platform, Pressable } from 'react-native';
import { Plus } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { useSession } from '../lib/session';
import { NewSheet } from './NewSheet';
import { fonts, weights } from './theme';

/*
 * One set of options for every native stack: the platform's own navigation bar (UINavigationBar on iPhone,
 * the Material top app bar on Android) with its back button, swipe-back and push animation. The bar matches
 * the page colour and has no rule under it, so a large title reads as part of the page the way Settings does.
 */
export function useStackOptions() {
  const { colors, language } = useSession();
  const family = fonts[language].semibold;
  const weight = language === 'en' ? weights.semibold : undefined;
  return {
    headerShown: true,
    headerStyle: { backgroundColor: colors.paper },
    headerShadowVisible: false,
    headerLargeTitleShadowVisible: false,
    headerTintColor: colors.link,
    headerTitleStyle: { color: colors.ink, fontFamily: family, fontWeight: weight },
    headerLargeTitleStyle: { color: colors.ink, fontFamily: fonts[language].bold, fontWeight: language === 'en' ? weights.bold : undefined },
    headerBackTitleStyle: { fontFamily: fonts[language].regular },
    contentStyle: { backgroundColor: colors.paper },
  } as const;
}

/* The + toolbar button that opens the New entry sheet (sale, payment, purchase, expense). */
export function NewEntryButton() {
  const { colors, t, me } = useSession();
  const [open, setOpen] = useState(false);
  if (!me || me.role === 'Viewer' || !me.document_kinds.length) return null;
  return <>
    <Pressable accessibilityRole="button" accessibilityLabel={t('New entry: sale, payment, purchase or expense', 'नयाँ: बिक्री, भुक्तानी, खरिद वा खर्च')} hitSlop={8}
      onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined); setOpen(true); }}
      android_ripple={{ color: colors.paper3, borderless: true, radius: 22 }}
      style={({ pressed }) => ({ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: pressed && Platform.OS === 'ios' ? 0.4 : 1 })}>
      <Plus size={26} color={colors.link} strokeWidth={2.2}/>
    </Pressable>
    <NewSheet visible={open} onClose={() => setOpen(false)}/>
  </>;
}
