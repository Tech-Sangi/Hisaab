import { Tabs } from 'expo-router';
import { Boxes, Ellipsis, FileText, House, type LucideIcon } from 'lucide-react-native';
import { useApp } from '../../../lib/session';

/*
 * Web only (the browser preview used for checks and store shots). Phones use the system tab bar in _layout.tsx;
 * the browser has none, so this draws the same four tabs at the bottom.
 */
export default function WebTabs() {
  const { colors, t } = useApp();
  const icon = (Icon: LucideIcon) => function TabIcon({ color }: { color: unknown }) { return <Icon size={24} color={String(color)}/>; };
  return <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: colors.link, tabBarInactiveTintColor: colors.muted,
    tabBarStyle: { backgroundColor: colors.paper2, borderTopColor: colors.rule } }}>
    <Tabs.Screen name="(home)" options={{ title: t('Home', 'गृह'), tabBarIcon: icon(House) }}/>
    <Tabs.Screen name="bills" options={{ title: t('Bills', 'बिल'), tabBarIcon: icon(FileText) }}/>
    <Tabs.Screen name="stock" options={{ title: t('Stock', 'मौज्दात'), tabBarIcon: icon(Boxes) }}/>
    <Tabs.Screen name="more" options={{ title: t('More', 'थप'), tabBarIcon: icon(Ellipsis) }}/>
  </Tabs>;
}
