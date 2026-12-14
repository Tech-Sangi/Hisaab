import { View } from 'react-native';
import { useApp } from '../../lib/session';
import { npr } from '../../lib/format';
import { Txt } from '../../ui/kit';
import { radius, space } from '../../ui/theme';

/*
 * The one lime element on Home: today's takings, stamped like the total at the foot of a bill.
 * colors.stamp is kept for money that has landed, so nothing else on this screen uses it.
 */
export function TakingsStrip({ label, value, detail }: { label: string; value: number; detail?: string }) {
  const { colors } = useApp();
  return <View accessible accessibilityLabel={`${label}: ${npr(value)}${detail ? `. ${detail}` : ''}`}
    style={{ backgroundColor: colors.stamp, borderRadius: radius.lg, paddingHorizontal: space.lg, paddingVertical: space.md, gap: 2 }}>
    <Txt size="small" weight="semibold" color={colors.onStamp}>{label}</Txt>
    <Txt size="display" weight="heavy" numeric color={colors.onStamp}>{npr(value)}</Txt>
    {detail ? <Txt size="small" color={colors.onStamp}>{detail}</Txt> : null}
  </View>;
}

/* A label and its figure on one line inside a card. */
export function Line({ label, value, tone, hint }: { label: string; value: string; tone?: 'error' | 'warning'; hint?: string }) {
  const { colors } = useApp();
  const color = tone === 'error' ? colors.error : tone === 'warning' ? colors.warning : colors.ink;
  return <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.md, paddingVertical: 4 }}>
    <View style={{ flex: 1 }}>
      <Txt color={colors.ink2}>{label}</Txt>
      {hint ? <Txt size="tiny" color={colors.muted}>{hint}</Txt> : null}
    </View>
    <Txt weight="bold" numeric color={color}>{value}</Txt>
  </View>;
}
