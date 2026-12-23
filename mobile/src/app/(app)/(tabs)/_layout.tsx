import { Tabs } from 'expo-router';
import { useApp } from '../../../lib/session';
import { FloatingTabBar, TabInsetProvider, useTabBarSpace } from '../../../ui/TabBar';

/*
 * Four places, each with its own stack so a tab keeps where you were. The bar is drawn by FloatingTabBar
 * (same on Android, iPhone and the web preview); each tab screen leaves room for it through TabInsetProvider.
 */
export default function TabsLayout() {
  const { t, colors } = useApp();
  const room = useTabBarSpace();
  return <TabInsetProvider value={room}>
    <Tabs tabBar={props => <FloatingTabBar {...props}/>}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.paper }, animation: 'shift' }}>
      <Tabs.Screen name="(home)" options={{ title: t('Home', 'गृह') }}/>
      <Tabs.Screen name="bills" options={{ title: t('Bills', 'बिल') }}/>
      <Tabs.Screen name="stock" options={{ title: t('Stock', 'मौज्दात') }}/>
      <Tabs.Screen name="more" options={{ title: t('More', 'थप') }}/>
    </Tabs>
  </TabInsetProvider>;
}
