import { useMemo, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import type { UseQueryResult } from '@tanstack/react-query';
import type { Contact, Doc, Product } from '../../lib/api';
import { npr } from '../../lib/format';
import { useApp, useData } from '../../lib/session';
import { DocRow } from '../../ui/docs';
import { Button, Card, Empty, ErrorNotice, Header, Row, Screen, SearchBox, SectionTitle, Skeleton, Txt, useDebounced } from '../../ui/kit';
import { space } from '../../ui/theme';
import { ContactRow } from '../../features/contacts/ContactRow';

const FIRST = 5;

/* One search over people, goods and transactions, done on the phone like the website's search page. */
export default function Search() {
  const params = useLocalSearchParams<{ q?: string }>();
  const { t } = useApp();
  const [text, setText] = useState(params.q ?? '');
  const q = useDebounced(text.trim().toLowerCase(), 250);
  const contacts = useData<Contact[]>('/contacts');
  const products = useData<Product[]>('/products');
  const documents = useData<Doc[]>('/documents');

  const found = useMemo(() => q ? {
    contacts: contacts.data?.filter(c => `${c.name} ${c.phone ?? ''} ${c.pan ?? ''} ${c.address ?? ''}`.toLowerCase().includes(q)),
    products: products.data?.filter(p => `${p.name} ${p.sku ?? ''} ${p.category ?? ''}`.toLowerCase().includes(q)),
    documents: documents.data?.filter(d => `${d.number ?? ''} ${d.contact_name ?? ''} ${String((d.payload as { notes?: unknown } | null)?.notes ?? '')}`.toLowerCase().includes(q)),
  } : null, [q, contacts.data, products.data, documents.data]);

  const allLoaded = !!found?.contacts && !!found.products && !!found.documents;
  const nothing = allLoaded && !found!.contacts!.length && !found!.products!.length && !found!.documents!.length;

  return <>
    <Header title={t('Search', 'खोज्नुहोस्')}/>
    <Screen refreshing={contacts.isRefetching || products.isRefetching || documents.isRefetching}
      onRefresh={() => { contacts.refetch(); products.refetch(); documents.refetch(); }}>
      <SearchBox value={text} onChange={setText} autoFocus={!params.q} placeholder={t('Name, phone, PAN, SKU or bill number', 'नाम, फोन, PAN, SKU वा बीजक नम्बर')}/>
      {!q ? <Empty title={t('Find anything in your books', 'हिसाबमा जे पनि खोज्नुहोस्')}
        description={t('Search customers and suppliers, products, and recent transactions by number, name or note.', 'ग्राहक, आपूर्तिकर्ता, वस्तु र हालका कारोबार नम्बर, नाम वा टिप्पणीबाट खोज्नुहोस्।')}/>
      : nothing ? <Empty title={t(`Nothing matches “${text.trim()}”`, `“${text.trim()}” सँग केही मिलेन`)}
          description={t('Check the spelling, or try a phone number, PAN, SKU or bill number.', 'हिज्जे जाँच्नुहोस्, वा फोन, PAN, SKU वा बीजक नम्बरले खोज्नुहोस्।')}/>
      : <>
        <Group title={t('Contacts', 'सम्पर्क')} query={contacts} rows={found!.contacts}
          render={(c, last) => <ContactRow key={c.id} contact={c} last={last}/>}/>
        <Group title={t('Products', 'वस्तुहरू')} query={products} rows={found!.products}
          render={(p, last) => <Row key={p.id} title={p.name} detail={[p.sku, p.category].filter(Boolean).join(', ')} right={npr(p.sale_price)} last={last}
            onPress={() => router.push(`/products/${p.id}`)}/>}/>
        <Group title={t('Transactions', 'कारोबार')} query={documents} rows={found!.documents}
          note={t('Searches your latest 200 transactions.', 'हालका २०० कारोबारमा खोजिन्छ।')}
          render={(d, last) => <DocRow key={d.id} doc={d} last={last}/>}/>
      </>}
    </Screen>
  </>;
}

function Group<T>({ title, query, rows, render, note }: { title: string; query: UseQueryResult<T[]>; rows: T[] | undefined; render: (row: T, last: boolean) => ReactNode; note?: string }) {
  const { t, colors } = useApp();
  const [all, setAll] = useState(false);
  if (query.isError && !query.data) return <View style={{ gap: space.sm }}>
    <SectionTitle title={title}/>
    <ErrorNotice error={query.error}/>
    <Button variant="quiet" title={t('Try again', 'फेरि प्रयास गर्नुहोस्')} onPress={() => query.refetch()}/>
  </View>;
  if (!rows) return <View style={{ gap: space.sm }}><SectionTitle title={title}/><Skeleton rows={2}/></View>;
  if (!rows.length) return null;
  const shown = all ? rows : rows.slice(0, FIRST);
  return <View style={{ gap: space.sm }}>
    <SectionTitle title={`${title} (${rows.length})`} action={rows.length > FIRST ? (all ? t('Show fewer', 'कम देखाउनुहोस्') : t(`Show all ${rows.length}`, `सबै ${rows.length} देखाउनुहोस्`)) : undefined}
      onAction={() => setAll(!all)}/>
    <Card style={{ paddingVertical: space.xs }}>{shown.map((r, i) => render(r, i === shown.length - 1))}</Card>
    {note ? <Txt size="tiny" color={colors.muted}>{note}</Txt> : null}
  </View>;
}
