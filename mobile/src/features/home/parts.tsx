import { View } from 'react-native';
import { useApp } from '../../lib/session';
import { npr } from '../../lib/format';
import { Txt } from '../../ui/kit';
import { radius, space } from '../../ui/theme';

/*
 * Today's money in, the first thing on Home. Forest green, not the lime stamp: lime stays on the bill total,
 * so the two most important figures in the app never look alike.
 */
export function TakingsStrip({ label, value, detail }: { label: string; value: number; detail?: string }) {
  const { colors } = useApp();
  return <View accessible accessibilityLabel={`${label}: ${npr(value)}${detail ? `. ${detail}` : ''}`}
    style={{ backgroundColor: colors.forest, borderRadius: radius.lg, paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: space.lg, gap: space.xs }}>
    <Txt size="small" weight="semibold" color={colors.onForestMuted}>{label}</Txt>
    <Txt size="hero" weight="heavy" numeric color={colors.onForest}>{npr(value)}</Txt>
    {detail ? <Txt size="small" color={colors.onForestMuted}>{detail}</Txt> : null}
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
