import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ActivityIndicator, Alert, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Download } from 'lucide-react-native';
import { useApp } from '../../../lib/session';
import { downloadAndShare, MIME } from '../../../lib/files';
import { Button, Empty, Header, IconButton, Notice, Screen, Skeleton, Txt, errorMessage } from '../../../ui/kit';
import { space } from '../../../ui/theme';
import { RangeLabel, RangePicker, rangeFromParams, useResolvedRange, type RangeValue } from '../../../features/reports/range';
import { allowedReports } from '../../../features/reports/statement';
import { AgingReport, BalanceSheet, CashFlow, Inventory, Margins, ProfitLoss, TrialBalance } from '../../../features/reports/views';

export default function ReportScreen() {
  const { t, me, colors, warehouse } = useApp();
  const params = useLocalSearchParams<{ kind: string; range?: string; start?: string; end?: string }>();
  const [range, setRangeState] = useState<RangeValue>(() => rangeFromParams(params));
  const setRange = (v: RangeValue) => { setRangeState(v); router.setParams({ range: v.preset, start: v.start || undefined, end: v.end || undefined }); };
  const resolved = useResolvedRange(range);
  const [exporting, setExporting] = useState(false);
  const cache = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => {
    setRefreshing(true);
    await cache.invalidateQueries({ predicate: q => q.queryKey[0] === me.tenant_id && String(q.queryKey[1]).startsWith('/reports/') }).finally(() => setRefreshing(false));
  };
  const report = allowedReports(me).find(r => r.kind === params.kind);
  const finance = ['Owner', 'Accountant', 'Viewer'].includes(me.role);
  const warehouseName = me.warehouses.find(w => w.id === warehouse)?.name;

  if (!report) return <>
    <Header title={t('Report', 'प्रतिवेदन')}/>
    <Screen><Empty title={t('This report isn’t available to you', 'यो प्रतिवेदन तपाईंका लागि उपलब्ध छैन')}
      description={me.role === 'Sales' ? t('Your role can see who owes the shop. Ask the owner for other reports.', 'तपाईंको भूमिकाले उठाउन बाँकी मात्र हेर्न सक्छ। अरू प्रतिवेदनका लागि मालिकलाई सोध्नुहोस्।')
        : t('Balance sheet and trial balance need Advanced accounting, which the owner turns on in Settings.', 'वासलात र सन्तुलन परीक्षणका लागि विस्तृत लेखा चाहिन्छ, जुन मालिकले सेटिङमा खोल्छन्।')}
      action={<Button variant="quiet" title={t('All reports', 'सबै प्रतिवेदन')} onPress={() => router.replace('/reports')}/>}/></Screen>
  </>;

  const title = t(...report.title);
  const exportFile = async () => {
    if (!resolved) return;
    setExporting(true);
    try {
      const file = `${report.exportKind} ${resolved.start} to ${resolved.end}${warehouseName ? ` ${warehouseName}` : ''}.csv`;
      await downloadAndShare(`/reports/export?kind=${report.exportKind}&start=${resolved.start}&end=${resolved.end}`, file, MIME.csv, title);
    } catch (e) {
      Alert.alert(t('Export didn’t finish', 'निर्यात पूरा भएन'), errorMessage(e));
    } finally { setExporting(false); }
  };

  const qs = resolved ? `start=${resolved.start}&end=${resolved.end}` : '';
  const body = !resolved ? (range.preset === 'custom' ? <Notice>{t('Enter both dates to run the report.', 'प्रतिवेदन हेर्न दुवै मिति लेख्नुहोस्।')}</Notice> : <Skeleton rows={3}/>)
    : report.kind === 'profit' ? <ProfitLoss range={qs}/>
    : report.kind === 'balance' ? <BalanceSheet range={qs}/>
    : report.kind === 'cashflow' ? <CashFlow range={qs}/>
    : report.kind === 'trial' ? <TrialBalance end={resolved.end}/>
    : report.kind === 'receivables' ? <AgingReport kind="sale" end={resolved.end}/>
    : report.kind === 'payables' ? <AgingReport kind="purchase_bill" end={resolved.end}/>
    : report.kind === 'inventory' ? <Inventory end={resolved.end}/>
    : <Margins range={qs}/>;

  return <>
    <Header title={title} subtitle={warehouseName ? `${me.company.name}, ${warehouseName}` : me.company.name}
      actions={finance ? <IconButton label={t('Export CSV', 'CSV निर्यात')} onPress={() => { if (!exporting) exportFile(); }}>
        {exporting ? <ActivityIndicator color={colors.forest}/> : <Download size={22} color={colors.ink}/>}
      </IconButton> : undefined}/>
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <View style={{ gap: space.sm }}>
        <RangePicker value={range} onChange={setRange}/>
        {resolved ? <RangeLabel start={resolved.start} end={resolved.end} asOf={report.asOf}/> : null}
      </View>
      {body}
      <Txt size="small" color={colors.muted}>{t('Amounts in Nepalese rupees, from posted transactions. Drafts are left out. Tax returns need your accountant’s review.', 'रकम नेपाली रुपैयाँमा, प्रविष्ट कारोबारबाट। मस्यौदा समावेश छैन। कर विवरणमा लेखापालको समीक्षा चाहिन्छ।')}</Txt>
    </Screen>
  </>;
}

