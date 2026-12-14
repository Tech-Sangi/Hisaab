import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { refreshCompany, useAdvanced, useApp } from '../../lib/session';
import { Button, Empty, Header, Screen, Segmented } from '../../ui/kit';
import { Balances, BankReconciliation, Journals, MoneyInOut, MoneyMoves, PeriodLock } from '../../features/reports/accounting';

type Section = 'journals' | 'money' | 'moves' | 'bank' | 'lock';

/* Advanced accounting shows journals and bank reconciliation, as the website does; simple mode shows the
   shop's money in and out instead (the website's Money flow screen). */
export default function Accounting() {
  const { t, me } = useApp();
  const advanced = useAdvanced();
  const cache = useQueryClient();
  const params = useLocalSearchParams<{ tab?: string }>();
  const sections: { value: Section; label: string }[] = advanced
    ? [{ value: 'journals', label: t('Journals', 'जर्नल') }, { value: 'moves', label: t('Money moves', 'रकम सार') }, { value: 'bank', label: t('Bank', 'बैंक') }, { value: 'lock', label: t('Period lock', 'अवधि बन्द') }]
    : [{ value: 'money', label: t('Money in and out', 'आएको र गएको') }, { value: 'moves', label: t('Money moves', 'रकम सार') }, { value: 'lock', label: t('Period lock', 'अवधि बन्द') }];
  const initial = sections.find(s => s.value === params.tab)?.value ?? sections[0].value;
  const [section, setSection] = useState<Section>(initial);
  const current = sections.some(s => s.value === section) ? section : sections[0].value;
  const [refreshing, setRefreshing] = useState(false);

  if (!['Owner', 'Accountant', 'Viewer'].includes(me.role)) return <>
    <Header title={t('Accounting', 'लेखा')}/>
    <Screen><Empty title={t('Accounting is for the accounts team', 'लेखा लेखा टोलीका लागि हो')} description={t('Ask the owner if you need to see cash, bank or journals.', 'नगद, बैंक वा जर्नल हेर्नुपरे मालिकलाई सोध्नुहोस्।')}
      action={<Button variant="quiet" title={t('Back to home', 'गृहपृष्ठमा फर्कनुहोस्')} onPress={() => router.replace('/')}/>}/></Screen>
  </>;

  const refresh = async () => { setRefreshing(true); try { await refreshCompany(cache, me.tenant_id); } finally { setRefreshing(false); } };
  return <>
    <Header title={t('Accounting', 'लेखा')} subtitle={advanced ? t('Every entry, and the bank', 'हरेक प्रविष्टि र बैंक') : t('Money in and out of your shop', 'तपाईंको पसलमा आएको र गएको पैसा')}/>
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <Segmented value={current} options={sections} onChange={v => { setSection(v); router.setParams({ tab: v }); }}/>
      {(current === 'money' || current === 'journals') && <Balances/>}
      {current === 'journals' && <Journals/>}
      {current === 'money' && <MoneyInOut/>}
      {current === 'moves' && <MoneyMoves/>}
      {current === 'bank' && <BankReconciliation/>}
      {current === 'lock' && <PeriodLock/>}
    </Screen>
  </>;
}
