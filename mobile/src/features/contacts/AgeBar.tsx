import { View } from 'react-native';
import type { Aging } from '../../lib/api';
import { npr } from '../../lib/format';
import { useApp } from '../../lib/session';
import { Card, Txt } from '../../ui/kit';
import { space } from '../../ui/theme';

/*
 * What is unpaid, split by how late it is, as one bar: the website's "outstanding by age" for a person.
 * Read left to right from not yet due to over 60 days late; the darker and redder, the older.
 */
export function ageBuckets(rows: Aging[]) {
  const b = [0, 0, 0, 0];
  for (const r of rows) b[r.days_overdue <= 0 ? 0 : r.days_overdue <= 30 ? 1 : r.days_overdue <= 60 ? 2 : 3] += Number(r.amount);
  return b;
}

export function AgeBar({ rows }: { rows: Aging[] }) {
  const { t, colors } = useApp();
  const b = ageBuckets(rows);
  const total = b.reduce((s, x) => s + x, 0);
  if (total <= 0) return null;
  const parts = [
    { label: t('Not due', 'भाका बाँकी'), color: colors.chartSales, value: b[0] },
    { label: t('1–30 days late', '१–३० दिन ढिलो'), color: colors.warning, value: b[1] },
    { label: t('31–60 days late', '३१–६० दिन ढिलो'), color: colors.error, value: b[2] },
    { label: t('Over 60 days late', '६० दिनभन्दा ढिलो'), color: colors.ink, value: b[3] },
  ];
  const shown = parts.filter(p => p.value > 0);
  return <Card accessibilityLabel={shown.map(p => `${p.label}: ${npr(p.value)}`).join('. ')}>
    <Txt size="small" weight="semibold" color={colors.muted}>{t('Unpaid, by how late', 'बाँकी, कति ढिलो')}</Txt>
    <View style={{ flexDirection: 'row', height: 12, borderRadius: 6, overflow: 'hidden', gap: 2, backgroundColor: colors.paper3 }}>
      {shown.map(p => <View key={p.label} style={{ flex: p.value / total, backgroundColor: p.color }}/>)}
    </View>
    <View style={{ gap: space.xs }}>
      {shown.map(p => <View key={p.label} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: p.color }}/>
        <Txt size="small" style={{ flex: 1 }}>{p.label}</Txt>
        <Txt size="small" weight="bold" numeric>{npr(p.value)}</Txt>
      </View>)}
    </View>
  </Card>;
}
