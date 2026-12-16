import { NativeTabs } from 'expo-router/native-tabs';
import { useApp } from '../../../lib/session';

/*
 * The system tab bar: UITabBar on iPhone (Liquid Glass on iOS 26) and the Material 3 navigation bar on Android,
 * so it looks, moves and reads out like every other app on the phone. Four places, each with its own stack so
 * a tab keeps where you were. Apple's guidance is that a tab bar navigates and never acts, so "new entry" is the
 * + in the Home and Bills toolbars and the New sale button on Home, not a tab.
 */
export default function TabsLayout() {
  const { colors, t } = useApp();
  return <NativeTabs
    tintColor={colors.link}
    iconColor={{ default: colors.muted, selected: colors.link }}
    labelStyle={{ default: { color: colors.muted }, selected: { color: colors.ink } }}
    backgroundColor={colors.paper2}
    indicatorColor={colors.mint}
    rippleColor={colors.paper3}
    badgeBackgroundColor={colors.error}
    // Android shows only the selected tab's label by default; Apple and Material both say labels help, so show all four.
    labelVisibilityMode="labeled">
    <NativeTabs.Trigger name="(home)">
      <NativeTabs.Trigger.Label>{t('Home', 'गृह')}</NativeTabs.Trigger.Label>
      <NativeTabs.Trigger.Icon sf={{ default: 'house', selected: 'house.fill' }} md="home"/>
    </NativeTabs.Trigger>
    <NativeTabs.Trigger name="bills">
      <NativeTabs.Trigger.Label>{t('Bills', 'बिल')}</NativeTabs.Trigger.Label>
      <NativeTabs.Trigger.Icon sf={{ default: 'doc.text', selected: 'doc.text.fill' }} md="receipt_long"/>
    </NativeTabs.Trigger>
    <NativeTabs.Trigger name="stock">
      <NativeTabs.Trigger.Label>{t('Stock', 'मौज्दात')}</NativeTabs.Trigger.Label>
      <NativeTabs.Trigger.Icon sf={{ default: 'shippingbox', selected: 'shippingbox.fill' }} md="inventory_2"/>
    </NativeTabs.Trigger>
    <NativeTabs.Trigger name="more">
      <NativeTabs.Trigger.Label>{t('More', 'थप')}</NativeTabs.Trigger.Label>
      <NativeTabs.Trigger.Icon sf={{ default: 'ellipsis.circle', selected: 'ellipsis.circle.fill' }} md="more_horiz"/>
    </NativeTabs.Trigger>
  </NativeTabs>;
}
