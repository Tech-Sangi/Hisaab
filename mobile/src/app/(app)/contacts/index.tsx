import { useMemo, useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { router } from 'expo-router';
import { Plus } from 'lucide-react-native';
import type { Contact } from '../../../lib/api';
import { useApp, useData } from '../../../lib/session';
import { Button, Chip, ChipRow, Empty, Header, IconButton, QueryView, Screen, SearchBox, Segmented, StatTile, useDebounced } from '../../../ui/kit';
import { npr } from '../../../lib/format';
import { space } from '../../../ui/theme';
import { ContactRow } from '../../../features/contacts/ContactRow';
import { canAddContact, direction } from '../../../features/contacts/model';

type Filter = 'customer' | 'supplier' | 'all';
type Sort = 'name' | 'owed';

export default function Contacts() {
  const { t, me, colors } = useApp();
  const query = useData<Contact[]>('/contacts');
  const salesOnly = me.role === 'Sales';
  const [filter, setFilter] = useState<Filter>('customer');
  const [sort, setSort] = useState<Sort>('name');
  const [text, setText] = useState('');
  const search = useDebounced(text.trim().toLowerCase());
  const showBalances = me.role !== 'Warehouse';
  const kind: Filter = salesOnly ? 'customer' : filter;

  const shown = useMemo(() => {
    const rows = (query.data ?? []).filter(c => (kind === 'all' || c.kind === kind || c.kind === 'both')
      && (!search || `${c.name} ${c.phone ?? ''} ${c.pan ?? ''} ${c.address ?? ''} ${c.email ?? ''}`.toLowerCase().includes(search)));
    if (sort === 'owed') return [...rows].sort((a, b) => Math.abs(Number(b.balance ?? 0)) - Math.abs(Number(a.balance ?? 0)) || a.name.localeCompare(b.name));
    return rows; // the server already sends them by name
  }, [query.data, kind, search, sort]);

  const add = canAddContact(me)
    ? <IconButton label={t('Add a customer or supplier', 'ग्राहक वा आपूर्तिकर्ता थप्नुहोस्')}
        onPress={() => router.push(salesOnly || kind !== 'supplier' ? '/contacts/edit' : '/contacts/edit?kind=supplier')}><Plus size={24} color={colors.forest}/></IconButton>
    : undefined;

  return <>
    <Header title={salesOnly ? t('Customers', 'ग्राहक') : t('Customers & suppliers', 'ग्राहक र आपूर्तिकर्ता')} actions={add}/>
    <Screen scroll={false} padded={false}>
      <View style={{ paddingHorizontal: space.lg, paddingTop: space.md, gap: space.sm }}>
        {!salesOnly && <Segmented<Filter> value={filter} onChange={setFilter} options={[
          { value: 'customer', label: t('Customers', 'ग्राहक') },
          { value: 'supplier', label: t('Suppliers', 'आपूर्तिकर्ता') },
          { value: 'all', label: t('All', 'सबै') },
        ]}/>}
        <SearchBox value={text} onChange={setText} placeholder={t('Search name, phone or PAN', 'नाम, फोन वा PAN खोज्नुहोस्')}/>
        {showBalances && query.data && (() => {
          // The two numbers a khata book is kept for: what you will get, and what you have to give.
          const get = query.data.filter(c => direction(c.kind, c.balance) === 'they-owe').reduce((s, c) => s + Number(c.balance), 0);
          const give = query.data.filter(c => direction(c.kind, c.balance) === 'you-owe').reduce((s, c) => s + Number(c.balance), 0);
          if (!get && !give) return null;
          return <View style={{ flexDirection: 'row', gap: space.sm }}>
            <StatTile label={t("You'll get", 'पाउनुपर्ने')} value={npr(get)} tone={get ? 'success' : undefined} selected={sort === 'owed' && kind === 'customer'}
              onPress={salesOnly ? undefined : () => { setFilter('customer'); setSort('owed'); }}/>
            {!salesOnly && <StatTile label={t('You owe', 'तिर्नुपर्ने')} value={npr(give)} tone={give ? 'warning' : undefined} selected={sort === 'owed' && kind === 'supplier'}
              onPress={() => { setFilter('supplier'); setSort('owed'); }}/>}
          </View>;
        })()}
        {showBalances && <ChipRow>
          <Chip label={t('A to Z', 'नाम अनुसार')} selected={sort === 'name'} onPress={() => setSort('name')}/>
          <Chip label={t('Largest balance first', 'ठूलो बाँकी पहिले')} selected={sort === 'owed'} onPress={() => setSort('owed')}/>
        </ChipRow>}
      </View>
      <View style={{ flex: 1, paddingHorizontal: space.lg }}>
        <QueryView query={query} loading={<View style={{ paddingTop: space.lg }}><SkeletonList/></View>}>
          {data => <FlatList data={shown} keyExtractor={c => c.id} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
            contentContainerStyle={{ paddingBottom: space.xxl, flexGrow: 1 }}
            refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => { query.refetch(); }} tintColor={colors.forest} colors={[colors.forest]}/>}
            renderItem={({ item, index }) => <ContactRow contact={item} last={index === shown.length - 1}/>}
            ListEmptyComponent={data.length && (search || kind !== 'all')
              ? <Empty title={t('No matching contacts', 'मिल्दो सम्पर्क छैन')}
                  description={search ? t(`Nobody matches “${text.trim()}”. Check the spelling or search by phone number.`, `“${text.trim()}” सँग कोही मिलेन। हिज्जे जाँच्नुहोस् वा फोन नम्बरले खोज्नुहोस्।`)
                    : kind === 'supplier' ? t('You have no suppliers yet.', 'अहिलेसम्म कुनै आपूर्तिकर्ता छैन।') : t('You have no customers yet.', 'अहिलेसम्म कुनै ग्राहक छैन।')}
                  action={search ? <Button variant="quiet" title={t('Clear search', 'खोज हटाउनुहोस्')} onPress={() => setText('')}/>
                    : canAddContact(me) ? <Button variant="quiet" title={kind === 'supplier' ? t('Add supplier', 'आपूर्तिकर्ता थप्नुहोस्') : t('Add customer', 'ग्राहक थप्नुहोस्')}
                        onPress={() => router.push(kind === 'supplier' ? '/contacts/edit?kind=supplier' : '/contacts/edit')}/> : undefined}/>
              : <Empty title={t('Add your first customer', 'पहिलो ग्राहक थप्नुहोस्')}
                  description={t('Save the people you sell to and buy from, and Hisaab keeps track of who owes what.', 'तपाईंले बेच्ने र किन्ने मानिसहरू राख्नुहोस्, कसले कति तिर्नुपर्छ हिसाबले राख्छ।')}
                  action={canAddContact(me) ? <Button title={t('Add contact', 'सम्पर्क थप्नुहोस्')} onPress={() => router.push('/contacts/edit')}/> : undefined}/>}/>}
        </QueryView>
      </View>
    </Screen>
  </>;
}

function SkeletonList() {
  const { colors } = useApp();
  return <View style={{ gap: space.md }}>{[0, 1, 2, 3, 4].map(i => <View key={i} style={{ height: 52, borderRadius: 12, backgroundColor: colors.paper3, opacity: 1 - i * 0.15 }}/>)}</View>;
}
