import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';
import { useSession } from '../lib/session';

/*
 * The bill-book tear line: a row of paper-coloured holes along the bottom of a forest panel, like the edge
 * where the customer's copy comes off a carbon bill book. It is the app's one signature shape, used where the
 * forest "cover" of a screen meets its paper page (sign-in, Home) and on the bill strip.
 */
export function Perforation({ hole = 10, color }: { hole?: number; color?: string }) {
  const { colors } = useSession();
  const [width, setWidth] = useState(0);
  const count = width ? Math.max(8, Math.floor(width / (hole * 1.9))) : 0;
  return <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" onLayout={e => setWidth(e.nativeEvent.layout.width)}
    style={{ height: hole / 2, flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: hole * 0.4, overflow: 'hidden' }}>
    {Array.from({ length: count }).map((_, i) => <View key={i} style={{ width: hole, height: hole, borderRadius: hole / 2, backgroundColor: color ?? colors.paper }}/>)}
  </View>;
}

/* Screens whose top is the forest cover need light status-bar icons while they are in front. */
export function useLightStatusBar() {
  const { scheme } = useSession();
  useFocusEffect(useCallback(() => {
    setStatusBarStyle('light');
    return () => setStatusBarStyle(scheme === 'dark' ? 'light' : 'dark');
  }, [scheme]));
}
