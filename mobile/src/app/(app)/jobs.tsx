import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react-native';
import { api, type Doc } from '../../lib/api';
import { downloadAndShare, MIME } from '../../lib/files';
import { can } from '../../lib/kinds';
import { refreshCompany, useApp, useData } from '../../lib/session';
import { Button, Chip, ChipRow, Empty, ErrorNotice, Header, IconButton, QueryView, Screen, SectionTitle, SwitchRow, Txt } from '../../ui/kit';
import { space } from '../../ui/theme';
import { JobCard } from '../../features/jobs/JobCard';
import { DeliveryDateSheet } from '../../features/jobs/DeliveryDateSheet';
import { STAGES, stageLabel, type Stage } from '../../features/jobs/stages';

type Line = { name?: string; product_id?: string };
const ACTIVE: Stage[] = ['received', 'designing', 'printing', 'ready'];

/* Orders in progress by stage, so the counter can see what is due and move work along. */
export default function Jobs() {
  const { t, me, colors } = useApp();
  const cache = useQueryClient();
  const query = useData<Doc[]>('/documents?kind=sale,quotation&limit=1000');
  const products = useData<{ id: string; name: string }[]>('/products');
  const [showDone, setShowDone] = useState(false);
  const [only, setOnly] = useState<Stage | ''>('');
  const [dating, setDating] = useState<Doc | null>(null);
  const [sharing, setSharing] = useState('');
  const [shareError, setShareError] = useState<unknown>(null);
  const canMove = me.role !== 'Viewer';

  const save = useMutation({
    mutationFn: ({ doc, status, delivery_date }: { doc: Doc; status: Stage; delivery_date: string | null }) =>
      api<Doc>(`/documents/${doc.id}/job`, { method: 'PUT', body: JSON.stringify({ status, delivery_date }) }),
    onSuccess: () => refreshCompany(cache, me.tenant_id),
  });

  const nameOf = (l: Line) => l.name || products.data?.find(p => p.id === l.product_id)?.name || t('Item', 'वस्तु');

  async function ticket(doc: Doc) {
    setSharing(doc.id); setShareError(null);
    try { await downloadAndShare(`/documents/${doc.id}/ticket`, `Job ticket ${doc.number || 'draft'}.pdf`, MIME.pdf, t('Share the job ticket', 'काम टिकट पठाउनुहोस्')); }
    catch (e) { setShareError(e); } finally { setSharing(''); }
  }

  return <>
    <Header title={t('Jobs', 'कामहरू')} subtitle={t('Orders from received to handed over', 'प्राप्त भएदेखि हस्तान्तरणसम्मका अर्डर')}
      actions={canMove && can(me, 'sale') ? <IconButton label={t('New job invoice', 'नयाँ काम बीजक')} onPress={() => router.push('/new/sale')}><Plus size={24} color={colors.ink}/></IconButton> : undefined}/>
    <Screen refreshing={query.isRefetching} onRefresh={() => query.refetch()}>
      <ErrorNotice error={dating || save.isPending ? null : save.error}/>
      <ErrorNotice error={shareError}/>
      <QueryView query={query}>{docs => {
        const jobs = docs.filter(d => d.job_status && d.status !== 'void');
        if (!jobs.length) return <Empty title={t('No jobs yet', 'अहिलेसम्म काम छैन')}
          description={t('Open a sales invoice or quotation and choose “Start tracking as a job”. It will show up here by stage.', 'कुनै बीजक वा मूल्य प्रस्ताव खोलेर “कामको रूपमा ट्र्याक गर्नुहोस्” छान्नुहोस्। यहाँ चरणअनुसार देखिन्छ।')}
          action={<Button variant="quiet" title={t('Go to sales', 'बिक्रीमा जानुहोस्')} onPress={() => router.push('/bills')}/>}/>;
        const stages: Stage[] = showDone ? [...STAGES, 'cancelled'] : ACTIVE;
        const count = (s: Stage) => jobs.filter(j => j.job_status === s).length;
        const shown = only && stages.includes(only) ? [only] : stages;
        const late = jobs.filter(j => ACTIVE.includes(j.job_status as Stage) && j.delivery_date && j.delivery_date < me.today).length;
        return <>
          <ChipRow>
            <Chip label={t('All', 'सबै')} selected={!only} onPress={() => setOnly('')}/>
            {stages.map(s => <Chip key={s} label={t(...stageLabel[s])} count={count(s)} selected={only === s} onPress={() => setOnly(only === s ? '' : s)}/>)}
          </ChipRow>
          {late > 0 && <Txt weight="semibold" color={colors.error}>{t(`${late} job${late === 1 ? ' is' : 's are'} past the promised date.`, `${late} काम दिने मिति नाघेका छन्।`)}</Txt>}
          {shown.map(stage => {
            const list = jobs.filter(j => j.job_status === stage).sort((a, b) => (a.delivery_date || '9999').localeCompare(b.delivery_date || '9999'));
            return <View key={stage} style={{ gap: space.sm }}>
              <SectionTitle title={`${t(...stageLabel[stage])} (${list.length})`}/>
              {list.length === 0
                ? <Txt size="small" color={colors.muted}>{t('Nothing here.', 'यहाँ केही छैन।')}</Txt>
                : list.map(j => <JobCard key={j.id} doc={j} nameOf={nameOf} canMove={canMove}
                    moving={save.isPending && save.variables?.doc.id === j.id && save.variables.status !== j.job_status}
                    sharing={sharing === j.id}
                    onMove={to => save.mutate({ doc: j, status: to, delivery_date: j.delivery_date ?? null })}
                    onDate={() => { save.reset(); setDating(j); }}
                    onTicket={() => ticket(j)}/>)}
            </View>;
          })}
          <SwitchRow label={t('Show delivered and cancelled jobs', 'हस्तान्तरण र रद्द भएका पनि देखाउनुहोस्')} value={showDone} onChange={v => { setShowDone(v); if (!v && (only === 'delivered' || only === 'cancelled')) setOnly(''); }}/>
        </>;
      }}</QueryView>
    </Screen>
    <DeliveryDateSheet visible={!!dating} onClose={() => setDating(null)} initial={dating?.delivery_date} earliest={dating?.date ?? me.today}
      busy={save.isPending} error={dating ? save.error : null}
      onSave={date => dating && save.mutate({ doc: dating, status: (dating.job_status ?? 'received') as Stage, delivery_date: date }, { onSuccess: () => setDating(null) })}/>
  </>;
}
