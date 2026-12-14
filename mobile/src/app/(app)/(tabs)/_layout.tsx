import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Boxes, Home, Menu, Plus, ReceiptText } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { useApp } from '../../../lib/session';
import { NewSheet } from '../../../ui/NewSheet';
import { fonts } from '../../../ui/theme';

/* Five places: Home, Bills, the + button for a new entry, Stock, More. The + sits in the middle where the
   thumb rests, because recording a sale or a payment is what the phone is used for most. */
export default function TabsLayout() {
  const { colors, t, language, me } = useApp();
  const insets = useSafeAreaInsets();
  const [newOpen, setNewOpen] = useState(false);
  const canCreate = me.role !== 'Viewer' && me.document_kinds.length > 0;
  return <>
    <Tabs screenOptions={{
      headerShown: false,
      tabBarActiveTintColor: colors.forest,
      tabBarInactiveTintColor: colors.muted,
      tabBarStyle: { backgroundColor: colors.card, borderTopColor: colors.rule2, height: 62 + insets.bottom, paddingTop: 6, paddingBottom: insets.bottom + 6 },
      tabBarLabelStyle: { fontFamily: fonts[language].semibold, fontSize: 11.5 },
    }}>
      <Tabs.Screen name="index" options={{ title: t('Home', 'गृह'), tabBarIcon: ({ color }) => <Home size={23} color={color}/> }}/>
      <Tabs.Screen name="bills" options={{ title: t('Bills', 'बिल'), tabBarIcon: ({ color }) => <ReceiptText size={23} color={color}/> }}/>
      <Tabs.Screen name="new" options={{
        title: t('New', 'नयाँ'),
        href: canCreate ? undefined : null,
        tabBarButton: () => <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Pressable accessibilityRole="button" accessibilityLabel={t('New entry: sale, payment, purchase or expense', 'नयाँ: बिक्री, भुक्तानी, खरिद वा खर्च')}
            onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined); setNewOpen(true); }}
            style={({ pressed }) => ({ width: 56, height: 56, borderRadius: 18, marginTop: -6, backgroundColor: pressed ? colors.forestPressed : colors.forest, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: colors.stamp })}>
            <Plus size={28} color={colors.onForest} strokeWidth={2.5}/>
          </Pressable>
        </View>,
      }}/>
      <Tabs.Screen name="stock" options={{ title: t('Stock', 'मौज्दात'), tabBarIcon: ({ color }) => <Boxes size={23} color={color}/> }}/>
      <Tabs.Screen name="more" options={{ title: t('More', 'थप'), tabBarIcon: ({ color }) => <Menu size={23} color={color}/> }}/>
    </Tabs>
    <NewSheet visible={newOpen} onClose={() => setNewOpen(false)}/>
  </>;
}
