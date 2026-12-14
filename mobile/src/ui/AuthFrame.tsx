import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSession } from '../lib/session';
import { Logo } from './Logo';
import { Txt } from './kit';
import { space } from './theme';

/* The signed-out screens: the Hisaab mark and a language switch at the top, one form below. */
export function AuthFrame({ title, lede, children }: { title: string; lede?: string; children: ReactNode }) {
  const { colors, language, setLanguage } = useSession();
  const insets = useSafeAreaInsets();
  return <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.paper }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + space.lg, paddingBottom: insets.bottom + space.xl, paddingHorizontal: space.xl, gap: space.xl }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <Logo size={40}/>
          <Txt size="title" weight="heavy" numeric>Hisaab</Txt>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={language === 'en' ? 'नेपालीमा हेर्नुहोस्' : 'View in English'} onPress={() => setLanguage(language === 'en' ? 'ne' : 'en')} hitSlop={8}
          style={{ minHeight: 44, paddingHorizontal: space.md, justifyContent: 'center', borderRadius: 22, borderWidth: 1, borderColor: colors.rule2 }}>
          <Txt size="small" weight="semibold">{language === 'en' ? 'नेपाली' : 'English'}</Txt>
        </Pressable>
      </View>
      <View style={{ gap: space.sm, marginTop: space.lg }}>
        <Txt size="display" weight="heavy" accessibilityRole="header">{title}</Txt>
        {lede ? <Txt color={colors.muted}>{lede}</Txt> : null}
      </View>
      <View style={{ gap: space.lg }}>{children}</View>
    </ScrollView>
  </KeyboardAvoidingView>;
}
