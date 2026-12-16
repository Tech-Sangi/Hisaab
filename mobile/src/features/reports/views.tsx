import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import type { Aging, Stock } from '../../lib/api';
import { num, npr } from '../../lib/format';
import { useApp, useData } from '../../lib/session';
import { Button, Empty, Notice, QueryView, Txt, useDateLabel } from '../../ui/kit';
import { space } from '../../ui/theme';
import { RankBars, StackBar, Waterfall, useChartColors, type Step } from './charts';
import { Block, GroupTitle, Line, Subtotal, Total } from './statement';

type AccountRow = { account: string; name: string; amount: string };
export type Financial = {
  period: { start: string; end: string };
  profit_loss: { income: AccountRow[]; expenses: AccountRow[]; net_profit: string };
  balance_sheet: { assets: AccountRow[]; liabilities: AccountRow[]; equity: AccountRow[]; retained_earnings: string; total_assets: string; total_liabilities_equity: string; balanced: boolean };
  cash_flow: { opening: string; inflows: string; outflows: string; net_change: string; closing: string };
};
type Trial = { account: string; name: string; type: string; debit: string; credit: string };
type Margin = { id: string; name: string; quantity: string; revenue: string; cost: string; profit: string; margin: string | null };

const sum = (rows: { amount: string }[]) => rows.reduce((s, x) => s + Number(x.amount), 0);
const PAGE = 60;

function ChartBlock({ title, children }: { title: string; children: React.ReactNode }) {
  return <Block><View style={{ gap: space.md, paddingVertical: space.xs }}><Txt weight="bold" accessibilityRole="header">{title}</Txt>{children}</View></Block>;
}

function More({ shown, total, onMore }: { shown: number; total: number; onMore: () => void }) {
  const { t } = useApp();
  if (shown >= total) return null;
  return <Button variant="quiet" title={t(`Show more (${total - shown} left)`, `थप देखाउनुहोस् (${total - shown} बाँकी)`)} onPress={onMore}/>;
}

/* Profit and loss */
export function ProfitLoss({ range }: { range: string }) {
  const { t } = useApp();
  const query = useData<Financial>(`/reports/financial-statements?${range}`);
  return <QueryView query={query}>{d => {
    const pl = d.profit_loss;
    const steps: Step[] = [
      { key: 'income', label: t('Sales', 'बिक्री'), value: sum(pl.income), kind: 'total' },
      ...pl.expenses.filter(x => Number(x.amount) > 0).slice(0, 4).map(x => ({ key: x.account, label: x.name, value: Number(x.amount), kind: 'down' as const })),
      ...(pl.expenses.filter(x => Number(x.amount) > 0).length > 4 ? [{ key: 'other', label: t('Other costs', 'अन्य खर्च'), value: pl.expenses.filter(x => Number(x.amount) > 0).slice(4).reduce((s, x) => s + Number(x.amount), 0), kind: 'down' as const }] : []),
      { key: 'net', label: Number(pl.net_profit) < 0 ? t('Net loss', 'खुद नोक्सान') : t('Net profit', 'खुद नाफा'), value: Number(pl.net_profit), kind: 'total' },
    ];
    const empty = !pl.income.length && !pl.expenses.length;
    if (empty) return <Empty title={t('Nothing posted in this period', 'यस अवधिमा केही प्रविष्ट छैन')} description={t('Choose a longer period, or post a sale or an expense.', 'लामो अवधि छान्नुहोस्, वा बिक्री वा खर्च प्रविष्ट गर्नुहोस्।')}/>;
    return <View style={{ gap: space.lg }}>
      <ChartBlock title={t('How sales became profit', 'बिक्रीबाट नाफासम्म')}><Waterfall steps={steps} label={t('How sales became profit', 'बिक्रीबाट नाफासम्म')}/></ChartBlock>
      <Block>
        <GroupTitle title={t('Income', 'आम्दानी')}/>
        {pl.income.map(x => <Line key={x.account} name={x.name} code={x.account} amount={x.amount}/>)}
        <Subtotal label={t('Total income', 'जम्मा आम्दानी')} amount={sum(pl.income)}/>
        <GroupTitle title={t('Expenses', 'खर्च')}/>
        {pl.expenses.map(x => <Line key={x.account} name={x.name} code={x.account} amount={x.amount}/>)}
        <Subtotal label={t('Total expenses', 'जम्मा खर्च')} amount={sum(pl.expenses)}/>
        <Total label={Number(pl.net_profit) < 0 ? t('Net loss before tax', 'करअघिको खुद नोक्सान') : t('Net profit before tax', 'करअघिको खुद नाफा')} amount={pl.net_profit} tone={Number(pl.net_profit) < 0 ? 'loss' : undefined}/>
      </Block>
    </View>;
  }}</QueryView>;
}

/* Balance sheet (Advanced accounting) */
export function BalanceSheet({ range }: { range: string }) {
  const { t } = useApp();
  const c = useChartColors();
  const query = useData<Financial>(`/reports/financial-statements?${range}`);
  return <QueryView query={query}>{d => {
    const b = d.balance_sheet;
    const parts = (rows: AccountRow[]) => rows.filter(x => Number(x.amount) > 0).map((x, i) => ({ key: x.account, label: x.name, value: Number(x.amount), color: c.parts[i % 6] }));
    const claims = [...b.liabilities, ...b.equity, { account: 're', name: t('Accumulated earnings', 'सञ्चित नाफा'), amount: b.retained_earnings }];
    return <View style={{ gap: space.lg }}>
      {!b.balanced && <Notice tone="warning">{t('Assets do not equal liabilities and equity. Review the ledger before relying on this report.', 'सम्पत्ति र दायित्व + पुँजी मिलेन। यो प्रतिवेदनमा भर पर्नुअघि खाता जाँच गर्नुहोस्।')}</Notice>}
      <ChartBlock title={t('What the business owns', 'व्यवसायको सम्पत्ति')}><StackBar label={t('Assets', 'सम्पत्ति')} parts={parts(b.assets)}/></ChartBlock>
      <Block>
        <GroupTitle title={t('Assets', 'सम्पत्ति')}/>
        {b.assets.map(x => <Line key={x.account} name={x.name} code={x.account} amount={x.amount}/>)}
        <Total label={t('Total assets', 'जम्मा सम्पत्ति')} amount={b.total_assets}/>
      </Block>
      <Block>
        <GroupTitle title={t('Liabilities', 'दायित्व')}/>
        {b.liabilities.map(x => <Line key={x.account} name={x.name} code={x.account} amount={x.amount}/>)}
        <Subtotal label={t('Total liabilities', 'जम्मा दायित्व')} amount={sum(b.liabilities)}/>
        <GroupTitle title={t('Equity', 'पुँजी')}/>
        {b.equity.map(x => <Line key={x.account} name={x.name} code={x.account} amount={x.amount}/>)}
        <Line name={t('Accumulated earnings', 'सञ्चित नाफा')} amount={b.retained_earnings}/>
        <Subtotal label={t('Total equity', 'जम्मा पुँजी')} amount={sum(b.equity) + Number(b.retained_earnings)}/>
        <Total label={t('Liabilities and equity', 'दायित्व र पुँजी')} amount={b.total_liabilities_equity}/>
      </Block>
      <ChartBlock title={t('Who has a claim on it', 'कसको दाबी')}><StackBar label={t('Liabilities and equity', 'दायित्व र पुँजी')} parts={parts(claims)}/></ChartBlock>
      {b.balanced && <Notice tone="success">{t('Assets equal liabilities and equity.', 'सम्पत्ति = दायित्व + पुँजी मिलेको छ।')}</Notice>}
    </View>;
  }}</QueryView>;
}

/* Cash flow */
export function CashFlow({ range }: { range: string }) {
  const { t } = useApp();
  const query = useData<Financial>(`/reports/financial-statements?${range}`);
  return <QueryView query={query}>{d => {
    const c = d.cash_flow;
    const moved = Number(c.inflows) || Number(c.outflows);
    const steps: Step[] = [
      { key: 'open', label: t('Opening', 'सुरु'), value: Number(c.opening), kind: 'total' },
      { key: 'in', label: t('Money in', 'आएको'), value: Number(c.inflows), kind: 'up' },
      { key: 'out', label: t('Money out', 'गएको'), value: Number(c.outflows), kind: 'down' },
      { key: 'close', label: t('Closing', 'अन्तिम'), value: Number(c.closing), kind: 'total' },
    ];
    return <View style={{ gap: space.lg }}>
      <ChartBlock title={t('How cash moved', 'नगद कसरी चल्यो')}>
        {moved ? <Waterfall steps={steps} zoom label={t('How cash moved', 'नगद कसरी चल्यो')}/>
          : <Txt size="small">{t('No cash came in or went out in this period, so the balance stayed the same. Choose a longer period to see movement.', 'यस अवधिमा नगद आएन र गएन, त्यसैले मौज्दात उस्तै रह्यो। चलन हेर्न लामो अवधि छान्नुहोस्।')}</Txt>}
      </ChartBlock>
      <Block>
        <Line name={t('Opening cash and bank', 'सुरुको नगद र बैंक')} amount={c.opening}/>
        <Line name={t('Money in', 'नगद प्राप्ति')} amount={c.inflows}/>
        <Line name={t('Money out', 'नगद भुक्तानी')} amount={-Number(c.outflows)}/>
        <Subtotal label={t('Net change', 'खुद परिवर्तन')} amount={c.net_change}/>
        <Total label={t('Closing cash and bank', 'अन्तिम नगद र बैंक')} amount={c.closing}/>
      </Block>
      <Txt size="small">{t('Posted cash (1000) and bank (1010) entries only.', 'प्रविष्ट नगद (1000) र बैंक (1010) प्रविष्टि मात्र।')}</Txt>
    </View>;
  }}</QueryView>;
}

/* Trial balance (Advanced accounting) */
export function TrialBalance({ end }: { end: string }) {
  const { t, colors } = useApp();
  const query = useData<Trial[]>(`/reports/trial-balance?end=${end}`);
  return <QueryView query={query}>{rows => {
    if (!rows.length) return <Empty title={t('No balances yet', 'कुनै मौज्दात छैन')} description={t('Post a transaction and its accounts appear here.', 'कारोबार प्रविष्ट गरेपछि यहाँ खाता देखिन्छ।')}/>;
    const dr = rows.reduce((s, x) => s + Number(x.debit), 0), cr = rows.reduce((s, x) => s + Number(x.credit), 0);
    const agree = Math.abs(dr - cr) < 0.005;
    return <View style={{ gap: space.lg }}>
      <Notice tone={agree ? 'success' : 'warning'}>{agree ? t('Debits equal credits. The books agree.', 'डेबिट र क्रेडिट बराबर छ। लेखा मिलेको छ।') : t(`Debits and credits differ by ${npr(Math.abs(dr - cr))}. Review the journals.`, `डेबिट र क्रेडिटमा ${npr(Math.abs(dr - cr))} फरक छ। जर्नल जाँच गर्नुहोस्।`)}</Notice>
      <Block>
        {rows.map(x => <Line key={x.account} name={x.name} code={x.account} detail={Number(x.debit) ? t('Debit', 'डेबिट') : Number(x.credit) ? t('Credit', 'क्रेडिट') : undefined} amount={Number(x.debit) || Number(x.credit)} muted={!Number(x.debit) && !Number(x.credit)}/>)}
        <Subtotal label={t('Total debits', 'जम्मा डेबिट')} amount={dr}/>
        <Total label={t('Total credits', 'जम्मा क्रेडिट')} amount={cr}/>
      </Block>
      <Txt size="small" color={colors.muted}>{t('Each account shows its balance on the side it sits: debit or credit.', 'हरेक खाताको मौज्दात यसको पक्षमा देखाइएको छ: डेबिट वा क्रेडिट।')}</Txt>
    </View>;
  }}</QueryView>;
}

const BUCKETS = ['current', '1–30', '31–60', '61–90', '90+'];

/* Receivables or payables aging: buckets, each opening to its invoices. */
export function AgingReport({ kind, end }: { kind: 'sale' | 'purchase_bill'; end: string }) {
  const { t } = useApp();
  const c = useChartColors();
  const query = useData<Aging[]>(`/reports/aging?kind=${kind}&end=${end}`);
  const [open, setOpen] = useState<string | null>(null);
  const bucketLabel = (b: string) => b === 'current' ? t('Not due yet', 'भाका बाँकी') : t(`${b} days late`, `${b} दिन ढिलो`);
  return <QueryView query={query}>{rows => {
    if (!rows.length) return kind === 'sale'
      ? <Empty title={t('Nobody owes you', 'कसैले तिर्न बाँकी छैन')} description={t('Every sales invoice up to this date is paid.', 'यो मितिसम्मका सबै बिक्री बीजक भुक्तानी भइसके।')}/>
      : <Empty title={t('You owe no supplier', 'कुनै आपूर्तिकर्तालाई तिर्न बाँकी छैन')} description={t('Every supplier bill up to this date is paid.', 'यो मितिसम्मका सबै आपूर्तिकर्ता बीजक भुक्तानी भइसके।')}/>;
    const groups = BUCKETS.map((b, i) => ({ bucket: b, color: c.buckets[i], rows: rows.filter(x => x.bucket === b).sort((a, z) => z.days_overdue - a.days_overdue) })).filter(g => g.rows.length);
    return <View style={{ gap: space.lg }}>
      <ChartBlock title={t('Outstanding by age', 'उमेर अनुसार बाँकी')}>
        <StackBar label={t('Outstanding by age', 'उमेर अनुसार बाँकी')} parts={groups.map(g => ({ key: g.bucket, label: bucketLabel(g.bucket), value: sum(g.rows), color: g.color }))}/>
      </ChartBlock>
      <Block>
        {groups.map(g => {
          const expanded = open === g.bucket || groups.length === 1;
          return <View key={g.bucket}>
            <Line name={bucketLabel(g.bucket)} detail={t(`${g.rows.length} ${g.rows.length === 1 ? 'invoice' : 'invoices'}`, `${g.rows.length} बीजक`)} amount={sum(g.rows)} onPress={groups.length > 1 ? () => setOpen(expanded ? null : g.bucket) : undefined}/>
            {expanded && <View style={{ paddingLeft: space.md }}>{g.rows.map(x => <AgingLine key={x.id} row={x}/>)}</View>}
          </View>;
        })}
        <Total label={kind === 'sale' ? t('Total to collect', 'जम्मा उठाउन बाँकी') : t('Total to pay', 'जम्मा तिर्न बाँकी')} amount={sum(rows)}/>
      </Block>
    </View>;
  }}</QueryView>;
}

function AgingLine({ row }: { row: Aging }) {
  const { t } = useApp();
  const due = useDateLabel(row.due_date);
  const late = row.days_overdue > 0 ? t(`${row.days_overdue} days late`, `${row.days_overdue} दिन ढिलो`) : t(`due ${due}`, `भाका ${due}`);
  return <Line name={row.contact_name || t('No contact', 'सम्पर्क छैन')} detail={`${row.number}  ${late}`} amount={row.amount} onPress={() => router.push(`/documents/${row.id}`)}/>;
}

/* Inventory valuation */
export function Inventory({ end }: { end: string }) {
  const { t } = useApp();
  const query = useData<Stock[]>(`/reports/inventory?end=${end}`);
  const [shown, setShown] = useState(PAGE);
  return <QueryView query={query}>{rows => {
    if (!rows.length) return <Empty title={t('No stock recorded', 'मौज्दात छैन')} description={t('Post a goods receipt or opening stock to see what it is worth.', 'मूल्य हेर्न सामान प्राप्ति वा सुरु मौज्दात प्रविष्ट गर्नुहोस्।')}/>;
    const byProduct = Object.values(rows.reduce((m, x) => { const p = m[x.product_id] ?? (m[x.product_id] = { key: x.product_id, label: x.name, value: 0 }); p.value += Number(x.value || 0); return m; }, {} as Record<string, { key: string; label: string; value: number }>)).sort((a, b) => b.value - a.value);
    const sorted = [...rows].sort((a, b) => Number(b.value) - Number(a.value));
    const many = new Set(rows.map(x => x.warehouse_id)).size > 1;
    return <View style={{ gap: space.lg }}>
      <ChartBlock title={t('Stock value by product', 'वस्तु अनुसार मौज्दात मूल्य')}><RankBars label={t('Stock value by product', 'वस्तु अनुसार मौज्दात मूल्य')} rows={byProduct.slice(0, 6)}/></ChartBlock>
      <Block>
        {sorted.slice(0, shown).map(x => <Line key={x.id} name={x.name} amount={x.value}
          detail={[t(`${num(x.quantity)} at ${npr(x.average_cost)}`, `${num(x.quantity)} × ${npr(x.average_cost)}`), many ? x.warehouse : ''].filter(Boolean).join('  ')}
          onPress={() => router.push(`/products/${x.product_id}`)}/>)}
        <Total label={t('Total stock value', 'जम्मा मौज्दात मूल्य')} amount={sum(rows.map(x => ({ amount: x.value ?? '0' })))}/>
      </Block>
      <More shown={shown} total={sorted.length} onMore={() => setShown(n => n + PAGE)}/>
    </View>;
  }}</QueryView>;
}

/* Product margins */
export function Margins({ range }: { range: string }) {
  const { t } = useApp();
  const query = useData<Margin[]>(`/reports/margins?${range}`);
  const [shown, setShown] = useState(PAGE);
  return <QueryView query={query}>{rows => {
    if (!rows.length) return <Empty title={t('No sales in this period', 'यस अवधिमा बिक्री छैन')} description={t('Choose a different period or post a sales invoice.', 'अर्को अवधि छान्नुहोस् वा बिक्री प्रविष्ट गर्नुहोस्।')}/>;
    const sorted = [...rows].sort((a, b) => Number(b.profit) - Number(a.profit));
    const rate = (x: Margin) => x.margin === null ? '' : t(`${num(x.margin)}% margin`, `${num(x.margin)}% नाफा दर`);
    return <View style={{ gap: space.lg }}>
      <ChartBlock title={t('Profit by product', 'वस्तु अनुसार नाफा')}>
        <RankBars label={t('Profit by product', 'वस्तु अनुसार नाफा')} rows={sorted.slice(0, 6).map(x => ({ key: x.id, label: x.name, value: Number(x.profit), sub: rate(x) || undefined, warn: Number(x.profit) <= 0 }))}/>
      </ChartBlock>
      <Block>
        {sorted.slice(0, shown).map(x => <Line key={x.id} name={x.name} amount={x.profit}
          detail={[t(`Sold ${num(x.quantity)} for ${npr(x.revenue)}, cost ${npr(x.cost)}`, `${num(x.quantity)} बिक्री ${npr(x.revenue)}, लागत ${npr(x.cost)}`), rate(x)].filter(Boolean).join('  ')}
          onPress={() => router.push(`/products/${x.id}`)}/>)}
        <Subtotal label={t('Sales', 'बिक्री')} amount={sum(rows.map(x => ({ amount: x.revenue })))}/>
        <Line name={t('Cost of goods sold', 'बेचेको सामानको लागत')} amount={sum(rows.map(x => ({ amount: x.cost })))}/>
        <Total label={t('Gross profit', 'कुल नाफा')} amount={sum(rows.map(x => ({ amount: x.profit })))}/>
      </Block>
      <More shown={shown} total={sorted.length} onMore={() => setShown(n => n + PAGE)}/>
    </View>;
  }}</QueryView>;
}
