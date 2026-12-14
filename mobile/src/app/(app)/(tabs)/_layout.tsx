import { useState } from 'react';
import { Pressable, View, type ColorValue } from 'react-native';
import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Boxes, Home, Menu, Plus, ReceiptText, type LucideIcon } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { useApp } from '../../../lib/session';
import { NewSheet } from '../../../ui/NewSheet';
import { fonts } from '../../../ui/theme';

/* The active tab gets a soft pill behind its icon, so where you are reads at a glance without colour alone. */
function TabIcon({ Icon, color, focused, pill }: { Icon: LucideIcon; color: ColorValue; focused: boolean; pill: string }) {
  return <View style={{ width: 56, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: focused ? pill : 'transparent' }}>
    <Icon size={22} color={color as string} strokeWidth={focused ? 2.4 : 1.9}/>
  </View>;
}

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
      tabBarActiveTintColor: colors.ink,
      tabBarInactiveTintColor: colors.muted,
      tabBarStyle: { backgroundColor: colors.paper2, borderTopColor: colors.rule, borderTopWidth: 1, height: 74 + insets.bottom, paddingTop: 6, paddingBottom: insets.bottom + 10, elevation: 0 },
      tabBarLabelStyle: { fontFamily: fonts[language].semibold, fontSize: 12, marginTop: 2 },
    }}>
      <Tabs.Screen name="index" options={{ title: t('Home', 'गृह'), tabBarIcon: ({ color, focused }) => <TabIcon Icon={Home} color={color} focused={focused} pill={colors.mint}/> }}/>
      <Tabs.Screen name="bills" options={{ title: t('Bills', 'बिल'), tabBarIcon: ({ color, focused }) => <TabIcon Icon={ReceiptText} color={color} focused={focused} pill={colors.mint}/> }}/>
      <Tabs.Screen name="new" options={{
        title: t('New', 'नयाँ'),
        href: canCreate ? undefined : null,
        tabBarButton: () => <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Pressable accessibilityRole="button" accessibilityLabel={t('New entry: sale, payment, purchase or expense', 'नयाँ: बिक्री, भुक्तानी, खरिद वा खर्च')}
            onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined); setNewOpen(true); }}
            style={({ pressed }) => ({ width: 52, height: 52, borderRadius: 16, backgroundColor: pressed ? colors.forestPressed : colors.forest, alignItems: 'center', justifyContent: 'center' })}>
            <Plus size={28} color={colors.onForest} strokeWidth={2.6}/>
          </Pressable>
        </View>,
      }}/>
      <Tabs.Screen name="stock" options={{ title: t('Stock', 'मौज्दात'), tabBarIcon: ({ color, focused }) => <TabIcon Icon={Boxes} color={color} focused={focused} pill={colors.mint}/> }}/>
      <Tabs.Screen name="more" options={{ title: t('More', 'थप'), tabBarIcon: ({ color, focused }) => <TabIcon Icon={Menu} color={color} focused={focused} pill={colors.mint}/> }}/>
    </Tabs>
    <NewSheet visible={newOpen} onClose={() => setNewOpen(false)}/>
  </>;
}
