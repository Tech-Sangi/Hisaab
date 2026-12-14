import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useApp } from '../../lib/session';
import { npr } from '../../lib/format';
import { Txt } from '../../ui/kit';
import { space } from '../../ui/theme';

/*
 * The app's one signature element: the bill-book tear line. A carbon-copy bill book has a perforated
 * edge where the customer's copy comes off; the running total sits under that edge in the lime stamp
 * colour, and the buttons that finish the bill sit beside it. It is used only where a bill is being written.
 */
export function BillStrip({ label, total, detail, children }: { label: string; total: number | string; detail?: string; children: ReactNode }) {
  const { colors } = useApp();
  return <View style={{ backgroundColor: colors.forest }}>
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 6, marginTop: -5 }}>
      {Array.from({ length: 28 }).map((_, i) => <View key={i} style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: colors.paper }}/>)}
    </View>
    <View style={{ paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.md, gap: space.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }} accessible accessibilityLabel={`${label}: ${npr(total)}${detail ? `, ${detail}` : ''}`}>
        <View>
          <Txt size="small" weight="semibold" color={colors.onForestMuted}>{label}</Txt>
          {detail ? <Txt size="tiny" color={colors.onForestMuted}>{detail}</Txt> : null}
        </View>
        <View style={{ backgroundColor: colors.stamp, borderRadius: 6, paddingHorizontal: space.sm, paddingVertical: 2, transform: [{ rotate: '-1.5deg' }] }}>
          <Txt numeric size="title" weight="heavy" color={colors.onStamp}>{npr(total)}</Txt>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: space.sm }}>{children}</View>
    </View>
  </View>;
}
