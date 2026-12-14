import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import { npr } from '../../lib/format';
import type { Me } from '../../lib/api';
import { useApp } from '../../lib/session';
import { Txt } from '../../ui/kit';
import { space } from '../../ui/theme';

/* A report read like a ledger page: name on the left, rupees on the right, a rule above subtotals and a
   double rule under the final figure, the way an accountant closes a column by hand. */

export function Line({ name, code, amount, detail, onPress, muted }: { name: string; code?: string; amount: string | number | null | undefined; detail?: string; onPress?: () => void; muted?: boolean }) {
  const { colors } = useApp();
  const inner = <>
    <View style={{ flex: 1, gap: 1 }}>
      <Txt color={muted ? colors.muted : colors.ink} numberOfLines={2}>{name}</Txt>
      {code || detail ? <Txt size="tiny" color={colors.muted} numberOfLines={2}>{[code, detail].filter(Boolean).join('  ')}</Txt> : null}
    </View>
    <Txt numeric weight="medium" style={{ textAlign: 'right' }}>{npr(amount)}</Txt>
    {onPress && <ChevronRight size={16} color={colors.muted}/>}
  </>;
  const style = { flexDirection: 'row' as const, alignItems: 'center' as const, gap: space.md, minHeight: 44, paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.rule };
  if (!onPress) return <View style={style}>{inner}</View>;
  return <Pressable accessibilityRole="button" accessibilityLabel={`${name}, ${npr(amount)}`} onPress={onPress} style={({ pressed }) => [style, pressed && { opacity: 0.6 }]}>{inner}</Pressable>;
}

export function GroupTitle({ title }: { title: string }) {
  const { colors } = useApp();
  return <View style={{ paddingTop: space.md, paddingBottom: space.xs, borderBottomWidth: 1, borderBottomColor: colors.ink }}>
    <Txt weight="bold" accessibilityRole="header">{title}</Txt>
  </View>;
}

export function Subtotal({ label, amount }: { label: string; amount: string | number }) {
  const { colors } = useApp();
  return <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'center', minHeight: 44, borderTopWidth: 1, borderTopColor: colors.ink2 }}>
    <Txt weight="semibold" style={{ flex: 1 }}>{label}</Txt>
    <Txt numeric weight="bold">{npr(amount)}</Txt>
  </View>;
}

/* The figure the report exists for, closed with a double rule. */
export function Total({ label, amount, tone }: { label: string; amount: string | number; tone?: 'loss' }) {
  const { colors } = useApp();
  return <View style={{ marginTop: space.sm }}>
    <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'center', minHeight: 48, borderTopWidth: 1, borderTopColor: colors.ink }}>
      <Txt weight="bold" style={{ flex: 1 }}>{label}</Txt>
      <Txt numeric size="heading" weight="heavy" color={tone === 'loss' ? colors.error : colors.ink}>{npr(amount)}</Txt>
    </View>
    <View style={{ height: 1, backgroundColor: colors.ink }}/>
    <View style={{ height: 2 }}/>
    <View style={{ height: 1, backgroundColor: colors.ink }}/>
  </View>;
}

export function Block({ children }: { children: ReactNode }) {
  const { colors } = useApp();
  return <View style={{ backgroundColor: colors.card, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.rule2, paddingHorizontal: space.lg, paddingVertical: space.md }}>{children}</View>;
}

/* Every report, with the plain sentence a shopkeeper would use for it. */
export type ReportKind = 'profit' | 'balance' | 'cashflow' | 'trial' | 'receivables' | 'payables' | 'inventory' | 'margins';
export const REPORTS: { kind: ReportKind; title: [string, string]; description: [string, string]; asOf: boolean; advanced?: boolean; exportKind: string }[] = [
  { kind: 'profit', title: ['Profit and loss', 'नाफा नोक्सान'], description: ['What you earned after costs', 'खर्च घटाएपछि कति कमाउनुभयो'], asOf: false, exportKind: 'profit' },
  { kind: 'cashflow', title: ['Cash flow', 'नगद प्रवाह'], description: ['Cash and bank money that came in and went out', 'नगद र बैंकमा आएको र गएको पैसा'], asOf: false, exportKind: 'cashflow' },
  { kind: 'receivables', title: ['Receivables aging', 'उठाउन बाँकी'], description: ['Who owes you, and for how long', 'कसले तिर्न बाँकी छ, र कति दिनदेखि'], asOf: true, exportKind: 'receivables' },
  { kind: 'payables', title: ['Payables aging', 'तिर्न बाँकी'], description: ['What you owe suppliers, and how late it is', 'आपूर्तिकर्तालाई कति तिर्न बाँकी, र कति ढिलो'], asOf: true, exportKind: 'payables' },
  { kind: 'margins', title: ['Product margins', 'वस्तुको नाफा'], description: ['Which goods make you money', 'कुन सामानले नाफा दिन्छ'], asOf: false, exportKind: 'margins' },
  { kind: 'inventory', title: ['Inventory valuation', 'मौज्दात मूल्याङ्कन'], description: ['What the stock on your shelves is worth at cost', 'तपाईंको मौज्दात लागत मूल्यमा कति पर्छ'], asOf: true, exportKind: 'inventory' },
  { kind: 'balance', title: ['Balance sheet', 'वासलात'], description: ['What the business owns and owes', 'व्यवसायको सम्पत्ति र दायित्व'], asOf: true, advanced: true, exportKind: 'balance' },
  { kind: 'trial', title: ['Trial balance', 'सन्तुलन परीक्षण'], description: ['Every account’s debit and credit, to check the books agree', 'हरेक खाताको डेबिट र क्रेडिट, लेखा मिलेको जाँच्न'], asOf: true, advanced: true, exportKind: 'trial-balance' },
];

/* Finance roles see every report (balance sheet and trial balance only with Advanced accounting);
   Sales sees who owes the shop, nothing else. */
export function allowedReports(me: Me) {
  const finance = ['Owner', 'Accountant', 'Viewer'].includes(me.role);
  const advanced = me.company.advanced_accounting === true;
  if (finance) return REPORTS.filter(r => advanced || !r.advanced);
  if (me.role === 'Sales') return REPORTS.filter(r => r.kind === 'receivables');
  return [];
}
