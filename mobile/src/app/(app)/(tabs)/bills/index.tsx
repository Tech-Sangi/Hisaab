import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react-native';
import { api, withWarehouse, type Doc } from '../../../../lib/api';
import { useApp, useSession } from '../../../../lib/session';
import { docState, isFinance, kindLabel, purchaseKinds, salesKinds } from '../../../../lib/kinds';
import { daysBetween, npr } from '../../../../lib/format';
import { Button, Chip, ChipRow, Empty, ErrorNotice, Header, IconButton, Screen, SearchBox, Segmented, Skeleton, StatTile, Txt, useDebounced } from '../../../../ui/kit';
import { DayBook } from '../../../../ui/docs';
import { space } from '../../../../ui/theme';
import { OutboxBanner } from '../../../../features/outbox/OutboxBanner';

type Side = 'sales' | 'purchases';
type Filter = 'all' | 'due' | 'overdue' | 'draft' | string;
const PAGE = 100;
const LATE = { late1: ['1–30 days late', '१–३० दिन ढिलो'], late30: ['31–60 days late', '३१–६० दिन ढिलो'], late60: ['Over 60 days late', '६० दिनभन्दा ढिलो'] } as const;

/* Every bill in one day book: sales on one side, purchases on the other, with the money still owed on top. */
export default function Bills() {
  const { me, t, colors } = useApp();
  const { warehouse } = useSession();
  const showPurchases = isFinance(me) || me.role === 'Warehouse';
  const showSales = me.role !== 'Warehouse' || (me.document_kinds as string[]).some(k => salesKinds.includes(k));
  const [side, setSide] = useState<Side>(showSales ? 'sales' : 'purchases');
  const params = useLocalSearchParams<{ filter?: string }>();
  const [filter, setFilter] = useState<Filter>(params.filter || 'all');
  // Home's "Owed to you" and "Overdue" figures open this tab already filtered.
  // Adjusted during render (not in an effect) so the list never draws once with the old filter.
  const [seenFilter, setSeenFilter] = useState(params.filter);
  if (params.filter !== seenFilter) {
    setSeenFilter(params.filter);
    if (params.filter) { setSide(showSales ? 'sales' : 'purchases'); setFilter(params.filter); }
  }
  const [search, setSearch] = useState('');
  const term = useDebounced(search.trim().toLowerCase(), 200);
  const kinds = side === 'sales' ? salesKinds : purchaseKinds;
  const invoiceKind = side === 'sales' ? 'sale' : 'purchase_bill';

  const query = useInfiniteQuery({
    queryKey: [me.tenant_id, 'bills', side, warehouse],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => api<Doc[]>(withWarehouse(`/documents?kind=${kinds.join(',')}&limit=${PAGE}&offset=${pageParam}`)),
    getNextPageParam: (last, pages) => last.length === PAGE ? pages.length * PAGE : undefined,
  });
  const all = useMemo(() => query.data?.pages.flat() ?? [], [query.data]);

  // How late an overdue bill is, in the website's age groups.
  const bucketOf = (d: Doc) => { const days = d.due_date ? daysBetween(d.due_date, me.today) : 0; return days > 60 ? 'late60' : days > 30 ? 'late30' : 'late1'; };
  const shown = useMemo(() => all.filter(d => {
    const state = docState(d, me.today);
    if (filter === 'due' && !(d.kind === invoiceKind && (state === 'open' || state === 'overdue'))) return false;
    if (filter === 'overdue' && state !== 'overdue') return false;
    if (filter === 'draft' && d.status !== 'draft') return false;
    if (filter in LATE && (state !== 'overdue' || bucketOf(d) !== filter)) return false;
    if (!['all', 'due', 'overdue', 'draft'].includes(filter) && !(filter in LATE) && d.kind !== filter) return false;
    if (term && !`${d.number ?? ''} ${d.contact_name ?? ''} ${d.payload.vat_bill_number ?? ''}`.toLowerCase().includes(term)) return false;
    return true;
  }), [all, filter, term, me.today, invoiceKind]); // eslint-disable-line react-hooks/exhaustive-deps

  const owed = all.filter(d => d.kind === invoiceKind && d.status === 'posted').reduce((s, d) => s + Number(d.outstanding || 0), 0);
  const late = all.filter(d => docState(d, me.today) === 'overdue');
  const lateAmount = late.reduce((s, d) => s + Number(d.outstanding || 0), 0);
  const drafts = all.filter(d => d.status === 'draft').length;
  const presentKinds = kinds.filter(k => all.some(d => d.kind === k));
  const canSeeMoney = me.role !== 'Warehouse';

  return <>
    <Header title={t('Bills', 'बिल')} back={false} large
      actions={<><IconButton label={t('Search everything', 'सबै खोज्नुहोस्')} onPress={() => router.push('/search')}><Search size={22} color={colors.link}/></IconButton></>}/>
    <Screen refreshing={query.isRefetching} onRefresh={() => query.refetch()}>
      <OutboxBanner/>
      {showSales && showPurchases && <Segmented<Side> value={side} onChange={v => { setSide(v); setFilter('all'); }}
        options={[{ value: 'sales', label: t('Sales', 'बिक्री') }, { value: 'purchases', label: t('Purchases', 'खरिद') }]}/>}

      {canSeeMoney && query.data && (owed > 0 || filter === 'due' || filter === 'overdue') && <View style={{ gap: space.xs }}>
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <StatTile label={side === 'sales' ? t('Owed to you', 'पाउनुपर्ने') : t('You owe', 'तिर्नुपर्ने')} value={npr(owed)} selected={filter === 'due'}
            onPress={() => setFilter(filter === 'due' ? 'all' : 'due')}/>
          <StatTile label={t('Overdue', 'भाका नाघेको')} value={npr(lateAmount)} tone={lateAmount > 0 ? 'error' : undefined} selected={filter === 'overdue'}
            onPress={() => setFilter(filter === 'overdue' ? 'all' : 'overdue')}/>
        </View>
        {query.hasNextPage && <Txt size="tiny" color={colors.muted}>{t('Counted from the bills loaded so far.', 'अहिलेसम्म लोड भएका बिलबाट गनिएको।')}</Txt>}
      </View>}

      <SearchBox value={search} onChange={setSearch} placeholder={t('Bill number or name', 'बिल नम्बर वा नाम')}/>
      <ChipRow>
        <Chip label={t('All', 'सबै')} selected={filter === 'all'} onPress={() => setFilter('all')}/>
        {canSeeMoney && owed <= 0 && <Chip label={side === 'sales' ? t('Unpaid', 'नतिरेको') : t('To pay', 'तिर्न बाँकी')} selected={filter === 'due'} onPress={() => setFilter('due')}/>}
        {canSeeMoney && owed <= 0 && late.length > 0 && <Chip label={t('Overdue', 'म्याद नाघेको')} count={late.length} selected={filter === 'overdue'} onPress={() => setFilter('overdue')}/>}
        {canSeeMoney && late.length > 0 && (Object.keys(LATE) as (keyof typeof LATE)[]).map(b => {
          const n = late.filter(d => bucketOf(d) === b).length;
          return n > 0 ? <Chip key={b} label={t(LATE[b][0], LATE[b][1])} count={n} selected={filter === b} onPress={() => setFilter(filter === b ? 'all' : b)}/> : null;
        })}
        {drafts > 0 && <Chip label={t('Drafts', 'मस्यौदा')} count={drafts} selected={filter === 'draft'} onPress={() => setFilter('draft')}/>}
        {presentKinds.length > 1 && presentKinds.map(k => <Chip key={k} label={t(...(kindLabel[k] ?? [k, k]))} selected={filter === k} onPress={() => setFilter(k)}/>)}
      </ChipRow>

      <ErrorNotice error={query.error}/>
      {query.isPending ? <Skeleton rows={4}/>
        : shown.length === 0 ? <Empty
            title={all.length === 0 ? (side === 'sales' ? t('No sales yet', 'अहिलेसम्म बिक्री छैन') : t('No purchases yet', 'अहिलेसम्म खरिद छैन')) : t('Nothing matches', 'केही मिलेन')}
            description={all.length === 0 ? t('Bills you make here or on the website show up in this list.', 'यहाँ वा वेबसाइटमा बनाएका बिल यहाँ देखिन्छन्।') : t('Try another name, or clear the filter.', 'अर्को नाम खोज्नुहोस्, वा फिल्टर हटाउनुहोस्।')}
            action={all.length === 0 && (me.document_kinds as string[]).includes(side === 'sales' ? 'sale' : 'goods_receipt')
              ? <Button title={side === 'sales' ? t('Make a sale', 'बिक्री गर्नुहोस्') : t('Receive goods', 'सामान प्राप्त गर्नुहोस्')} onPress={() => router.push({ pathname: '/new/[kind]', params: { kind: side === 'sales' ? 'sale' : 'goods_receipt' } })}/>
              : filter !== 'all' || search ? <Button variant="quiet" title={t('Clear filter', 'फिल्टर हटाउनुहोस्')} onPress={() => { setFilter('all'); setSearch(''); }}/> : undefined}/>
        : <DayBook docs={shown}/>}

      {query.hasNextPage && <Button variant="quiet" title={t('Show older bills', 'पुराना बिल देखाउनुहोस्')} busy={query.isFetchingNextPage} onPress={() => query.fetchNextPage()}/>}
    </Screen>
  </>;
}
